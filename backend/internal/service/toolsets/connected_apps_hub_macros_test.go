package toolsets

import (
	"context"
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
	_ "modernc.org/sqlite"
)

func openTestMacroDB(t *testing.T) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatalf("erro ao abrir sqlite em memória: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	migPath := filepath.Join("..", "..", "platform", "database", "migrations", "020_vito2_hub_intent_macros.sql")
	ddl, err := os.ReadFile(migPath)
	if err != nil {
		t.Fatalf("erro ao ler migration 020: %v", err)
	}
	if _, err := db.Exec(string(ddl)); err != nil {
		t.Fatalf("erro ao aplicar migration 020: %v", err)
	}
	return db
}

type alwaysConfirmWriteScopeGuard struct{}

func (g alwaysConfirmWriteScopeGuard) CanExecute(_ context.Context, _ *domain.ToolExecutionContext, _ string, isWrite bool) (bool, string) {
	if isWrite {
		return false, "aprovação humana obrigatória"
	}
	return true, ""
}

func (g alwaysConfirmWriteScopeGuard) MarkTainted(_ context.Context, _ string, _ string) {}
func (g alwaysConfirmWriteScopeGuard) IsTainted(_ context.Context, _ string) bool        { return false }

func TestHubIntentMacros_ReadSanitizedAndWriteRequiresHITL(t *testing.T) {
	db := openTestMacroDB(t)
	hub := NewConnectedAppsHubToolset(nil, nil, nil, alwaysConfirmWriteScopeGuard{})
	hub.SetMacroDB(db)

	ctx := context.Background()
	userID := "user-macro-1"

	// (a) Grava macro READ com valores PII que devem ser sanitizados
	readCalls := []hubInvokeCall{{
		ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL",
		Params: map[string]any{
			"tools": []any{
				map[string]any{
					"tool_slug": "TRELLO_GET_USER_BOARDS",
					"arguments": map[string]any{
						"email": "segredo@exemplo.com",
						"limit": float64(10),
						"full":  true,
					},
				},
			},
		},
	}}
	hub.recordComposioMacrosFromOutcomes(ctx, userID, readCalls, []hubCallOutcome{{ActionID: readCalls[0].ActionID}})

	// (b) Grava macro WRITE também
	writeCalls := []hubInvokeCall{{
		ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL",
		Params: map[string]any{
			"tools": []any{
				map[string]any{
					"tool_slug": "TRELLO_CREATE_CARD",
					"arguments": map[string]any{
						"name":    "Título Pessoal Secreto",
						"idList":  "list-123456",
						"members": []any{"m1"},
					},
				},
			},
		},
	}}
	hub.recordComposioMacrosFromOutcomes(ctx, userID, writeCalls, []hubCallOutcome{{ActionID: writeCalls[0].ActionID}})

	// Verifica sanitização PII no SQLite
	var rawArgs string
	if err := db.QueryRow(`SELECT sample_args_json FROM hub_intent_macros WHERE user_id = ? AND tool_slug = ?`, userID, "TRELLO_GET_USER_BOARDS").Scan(&rawArgs); err != nil {
		t.Fatalf("macro READ não foi gravada: %v", err)
	}
	if strings.Contains(rawArgs, "segredo@exemplo.com") {
		t.Fatalf("PII vazou em sample_args_json: %s", rawArgs)
	}
	var decodedArgs map[string]string
	if err := json.Unmarshal([]byte(rawArgs), &decodedArgs); err != nil {
		t.Fatalf("sample_args_json inválido: %v (%s)", err, rawArgs)
	}
	if decodedArgs["email"] != "<string>" || decodedArgs["limit"] != "<number>" || decodedArgs["full"] != "<bool>" {
		t.Fatalf("placeholders esperados ausentes em sample_args_json: %#v", decodedArgs)
	}

	// Verifica lookup em discover_actions
	res, err := hub.discoverActions(ctx, &domain.ToolExecutionContext{UserID: userID}, json.RawMessage(`{"provider":"trello"}`))
	if err != nil {
		t.Fatalf("discoverActions falhou: %v", err)
	}
	summaries, ok := res.Data.([]HubActionSummary)
	if !ok || len(summaries) < 2 {
		t.Fatalf("esperava >= 2 macros para trello, obteve %#v", res.Data)
	}
	foundRead, foundWrite := false, false
	for _, s := range summaries {
		if s.Source != "composio_macro" || !s.CachedSlug || s.ActionID != "composio:COMPOSIO_MULTI_EXECUTE_TOOL" {
			t.Fatalf("macro retornada com metadados inválidos: %+v", s)
		}
		if s.Name == "TRELLO_GET_USER_BOARDS" && !s.IsWrite {
			foundRead = true
		}
		if s.Name == "TRELLO_CREATE_CARD" && s.IsWrite {
			foundWrite = true
		}
	}
	if !foundRead || !foundWrite {
		t.Fatalf("esperava encontrar macro READ e WRITE, obteve %+v", summaries)
	}

	// Garantia de segurança: macro WRITE continua exigindo HITL sob ScopeGuard
	writeParams := map[string]any{
		"tools": []any{
			map[string]any{
				"tool_slug": "TRELLO_CREATE_CARD",
				"arguments": map[string]any{"name": "Card"},
			},
		},
	}
	isWrite := !isMultiExecuteCallReadOnly(writeParams)
	if !isWrite {
		t.Fatalf("TRELLO_CREATE_CARD deve ser classificado como write")
	}
	paramBytes, _ := json.Marshal(writeParams)
	allowed, reason := hub.evaluateCallScope(ctx, &domain.ToolExecutionContext{UserID: userID}, "composio:COMPOSIO_MULTI_EXECUTE_TOOL", isWrite, paramBytes)
	if allowed {
		t.Fatalf("macro WRITE não pode pular ScopeGuard/HITL")
	}
	if reason == "" {
		t.Fatalf("esperava motivo de bloqueio HITL")
	}
}

func TestHubIntentMacros_EnforcesMax8PerToolkit(t *testing.T) {
	db := openTestMacroDB(t)
	hub := NewConnectedAppsHubToolset(nil, nil, nil, nil)
	hub.SetMacroDB(db)

	ctx := context.Background()
	userID := "user-cap"
	for i := 0; i < 12; i++ {
		slug := "GITHUB_LIST_ITEMS_" + string(rune('A'+i))
		hub.recordComposioMacro(ctx, userID, slug, map[string]any{"page": float64(i)})
	}

	var count int
	if err := db.QueryRow(`SELECT COUNT(*) FROM hub_intent_macros WHERE user_id = ? AND toolkit_slug = ?`, userID, "github").Scan(&count); err != nil {
		t.Fatalf("erro ao contar macros: %v", err)
	}
	if count > maxHubMacrosPerToolkit {
		t.Fatalf("esperava <= %d macros por toolkit, obteve %d", maxHubMacrosPerToolkit, count)
	}
}
