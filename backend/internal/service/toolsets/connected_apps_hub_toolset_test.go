package toolsets

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/restengine"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/mcp"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/service"
)

// TestAC00_5_ConnectedAppsHubDiscoveryAndParallelInvoke (AC-00.5) valida descoberta por usuário, describe e invoke paralelo.
func TestAC00_5_ConnectedAppsHubDiscoveryAndParallelInvoke(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "hub.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES
		('u1', 'U1', 'u1@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
		('u2', 'U2', 'u2@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)

	var concurrent int32
	var maxConcurrent int32
	bothArrived := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cur := atomic.AddInt32(&concurrent, 1)
		for {
			prev := atomic.LoadInt32(&maxConcurrent)
			if cur <= prev || atomic.CompareAndSwapInt32(&maxConcurrent, prev, cur) {
				break
			}
		}
		if cur >= 2 {
			select {
			case <-bothArrived:
			default:
				close(bothArrived)
			}
		}
		select {
		case <-bothArrived:
		case <-time.After(300 * time.Millisecond):
		}
		atomic.AddInt32(&concurrent, -1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true,"path":"` + r.URL.Path + `"}`))
	}))
	defer srv.Close()

	reg := vault.NewProviderRegistry()
	repo := vault.NewVaultRepository(db)
	vaultSvc := vault.NewVaultService(repo, reg, "test-secret-key-at-least-32-bytes-long")
	_, _ = vaultSvc.SaveSecretAccount(context.Background(), "u1", vault.SaveSecretAccountInput{
		ProviderKey: "trello",
		Label:       "Meu Trello",
		Secrets:     map[string]string{"api_key": "k", "api_token": "t"},
	})

	manifest := &restengine.ConnectorManifest{
		ProviderKey: "trello",
		ToolsetName: "trello_workspace",
		DisplayName: "Trello",
		BaseURL:     srv.URL,
		Auth:        restengine.CredentialBinding{Type: "bearer", SecretKey: "api_token"},
		Operations: []restengine.OperationSpec{
			{Name: "list_boards", Description: "Lista quadros", Method: http.MethodGet, Path: "/boards", Kind: restengine.KindRead},
			{Name: "list_lists", Description: "Lista listas", Method: http.MethodGet, Path: "/lists", Kind: restengine.KindRead},
			{Name: "create_card", Description: "Cria cartão", Method: http.MethodPost, Path: "/cards", Kind: restengine.KindWrite},
		},
	}

	mcpAdapter := mcp.NewGenericRemoteMCPAdapter()
	scopeGuard := service.NewMemoryScopeGuard()
	hub := NewConnectedAppsHubToolset(vaultSvc, mcpAdapter, []*restengine.ConnectorManifest{manifest}, scopeGuard)
	hub.SetHTTPClient(srv.Client())

	// 1. u2 não tem conta conectada -> discover_actions vazio
	resU2, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u2"}, "discover_actions", json.RawMessage(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	actionsU2, _ := resU2.Data.([]HubActionSummary)
	if len(actionsU2) != 0 {
		t.Fatalf("u2 não deveria enxergar ações de u1, veio %d", len(actionsU2))
	}

	// 2. u1 enxerga apenas ações do trello
	resU1, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "discover_actions", json.RawMessage(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	actionsU1, _ := resU1.Data.([]HubActionSummary)
	if len(actionsU1) != 3 {
		t.Fatalf("esperava 3 ações do trello para u1, veio %d", len(actionsU1))
	}

	// 3. describe_action retorna detalhes
	descRes, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "describe_action", json.RawMessage(`{"action_id":"trello:list_boards"}`))
	if err != nil {
		t.Fatal(err)
	}
	if descRes.Status != "COMPLETED" {
		t.Fatalf("describe_action falhou: %s", descRes.SummaryForLLM)
	}

	// 4. invoke_actions com 2 leituras executa em paralelo
	invRes, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "invoke_actions", json.RawMessage(`{"calls":[{"action_id":"trello:list_boards"},{"action_id":"trello:list_lists"}]}`))
	if err != nil {
		t.Fatal(err)
	}
	if invRes.Status != "COMPLETED" {
		t.Fatalf("esperava COMPLETED, veio %s (%s)", invRes.Status, invRes.SummaryForLLM)
	}
	if atomic.LoadInt32(&maxConcurrent) < 2 {
		t.Fatalf("esperava execução paralela de leituras (maxConcurrent=%d)", maxConcurrent)
	}

	// 5. invoke_actions com escrita sem confirmação retorna AWAITING_USER_CONFIRMATION
	writeRes, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "invoke_actions", json.RawMessage(`{"calls":[{"action_id":"trello:create_card","params":{"name":"Card"}}]}`))
	if err != nil {
		t.Fatal(err)
	}
	if writeRes.Status != "AWAITING_USER_CONFIRMATION" || !writeRes.RequiresConfirmation {
		t.Fatalf("esperava AWAITING_USER_CONFIRMATION para escrita no hub, veio status=%s req=%v", writeRes.Status, writeRes.RequiresConfirmation)
	}
}
