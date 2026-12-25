package linear

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/mcp"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestLinearToolset_MCPAndTeamIDElicitation(t *testing.T) {
	var lastMethod, lastTool string
	var lastArgs map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer lin_api_test_123" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		var rpc struct {
			Method string `json:"method"`
			Params struct {
				Name      string         `json:"name"`
				Arguments map[string]any `json:"arguments"`
			} `json:"params"`
		}
		_ = json.NewDecoder(r.Body).Decode(&rpc)
		lastMethod = rpc.Method
		lastTool = rpc.Params.Name
		lastArgs = rpc.Params.Arguments
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":1,"result":{"issue":{"id":"LIN-42","title":"Corrigir webhook"}}}`))
	}))
	defer srv.Close()

	db, err := database.Open(filepath.Join(t.TempDir(), "linear.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-l', 'L', 'l@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)

	vaultSvc := vault.NewVaultService(vault.NewVaultRepository(db), vault.NewProviderRegistry(), "test-secret-key-at-least-32-bytes-long")
	_, err = vaultSvc.SaveSecretAccount(context.Background(), "u-l", vault.SaveSecretAccountInput{
		ProviderKey: "linear",
		Secrets:     map[string]string{"api_key": "lin_api_test_123"},
	})
	if err != nil {
		t.Fatal(err)
	}

	adapter := mcp.NewGenericRemoteMCPAdapterWithValidator(func(raw string) (*url.URL, error) {
		return url.Parse(raw)
	})
	ts := NewLinearToolset(vaultSvc, adapter)
	ts.SetPresetURL(srv.URL)

	// 1. list_my_issues é leitura e executa via MCP
	isW, _, _ := ts.IsWriteOperation("list_my_issues", nil)
	if isW {
		t.Fatal("list_my_issues deveria ser read")
	}
	res, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u-l"}, "list_my_issues", json.RawMessage(`{}`))
	if err != nil {
		t.Fatalf("list_my_issues falhou: %v", err)
	}
	if res.Status != "COMPLETED" || lastMethod != "tools/call" || lastTool != "list_my_issues" {
		t.Fatalf("chamada MCP inesperada: method=%s tool=%s res=%#v", lastMethod, lastTool, res)
	}

	// 2. create_issue sem team_id retorna elicitação mid-tool com InputSchemaJSON
	elicitRes, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u-l"}, "create_issue", json.RawMessage(`{"title":"Corrigir webhook"}`))
	if err != nil {
		t.Fatal(err)
	}
	if elicitRes.Status != "AWAITING_USER_CONFIRMATION" || elicitRes.InputSchemaJSON == "" {
		t.Fatalf("esperava elicitação mid-tool para team_id ausente, veio %#v", elicitRes)
	}

	// 3. create_issue com team_id executa via MCP
	okRes, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u-l"}, "create_issue", json.RawMessage(`{"title":"Corrigir webhook","team_id":"ENG"}`))
	if err != nil {
		t.Fatal(err)
	}
	if okRes.Status != "COMPLETED" || lastArgs["team_id"] != "ENG" {
		t.Fatalf("create_issue falhou: args=%#v res=%#v", lastArgs, okRes)
	}
}
