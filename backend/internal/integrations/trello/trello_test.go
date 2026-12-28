package trello

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/catalog/connectors"
	"github.com/andrevmp/vito/backend/internal/integrations/restengine"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestTrelloToolset_DeclarativeOpsAndListElicitation(t *testing.T) {
	manifests, err := restengine.LoadManifests(connectors.ConnectorFS)
	if err != nil {
		t.Fatal(err)
	}
	var trelloManifest *restengine.ConnectorManifest
	for _, m := range manifests {
		if m.ProviderKey == "trello" {
			trelloManifest = m
			break
		}
	}
	if trelloManifest == nil {
		t.Fatal("manifesto trello.json não encontrado")
	}

	var lastMethod, lastPath, lastQuery string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lastMethod = r.Method
		lastPath = r.URL.Path
		lastQuery = r.URL.RawQuery
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/1/boards/b1/lists":
			_, _ = w.Write([]byte(`[{"id":"list-todo","name":"A Fazer"},{"id":"list-doing","name":"Fazendo"}]`))
		case "/1/boards/b1/cards":
			_, _ = w.Write([]byte(`[{"id":"c1","name":"Comprar café"}]`))
		case "/1/cards":
			_, _ = w.Write([]byte(`{"id":"c2","name":"Revisar contrato"}`))
		case "/1/cards/c1":
			_, _ = w.Write([]byte(`{"id":"c1","idList":"list-doing"}`))
		}
	}))
	defer srv.Close()
	trelloManifest.BaseURL = srv.URL

	db, err := database.Open(filepath.Join(t.TempDir(), "trello.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-tr', 'TR', 'tr@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)

	vaultSvc := vault.NewVaultService(vault.NewVaultRepository(db), vault.NewProviderRegistry(), "test-secret-key-at-least-32-bytes-long")
	_, err = vaultSvc.SaveSecretAccount(context.Background(), "u-tr", vault.SaveSecretAccountInput{
		ProviderKey: "trello",
		Secrets:     map[string]string{"api_key": "k-123", "api_token": "t-456"},
	})
	if err != nil {
		t.Fatal(err)
	}

	ts := NewTrelloToolset(trelloManifest, vaultSvc, srv.Client())
	ctx := context.Background()
	execCtx := &domain.ToolExecutionContext{UserID: "u-tr"}

	// 1. list_cards_by_board (read)
	isW, _, _ := ts.IsWriteOperation("list_cards_by_board", nil)
	if isW {
		t.Fatal("list_cards_by_board deveria ser read")
	}
	resCards, err := ts.Execute(ctx, execCtx, "list_cards_by_board", json.RawMessage(`{"board_id":"b1"}`))
	if err != nil || resCards.Status != "COMPLETED" {
		t.Fatalf("list_cards_by_board falhou: res=%#v err=%v", resCards, err)
	}

	// 2. create_card sem list_id retorna elicitação com enum das listas do board
	elicitRes, err := ts.Execute(ctx, execCtx, "create_card", json.RawMessage(`{"board_id":"b1","name":"Revisar contrato"}`))
	if err != nil {
		t.Fatal(err)
	}
	if elicitRes.Status != "AWAITING_USER_CONFIRMATION" || !strings.Contains(elicitRes.InputSchemaJSON, "list-todo") {
		t.Fatalf("esperava elicitação mid-tool com enum das listas, veio %#v", elicitRes)
	}

	// 3. move_card (write)
	isWMove, _, _ := ts.IsWriteOperation("move_card", nil)
	if !isWMove {
		t.Fatal("move_card deveria ser write")
	}
	moveRes, err := ts.Execute(ctx, execCtx, "move_card", json.RawMessage(`{"card_id":"c1","list_id":"list-doing"}`))
	if err != nil || moveRes.Status != "COMPLETED" || lastMethod != http.MethodPut || lastPath != "/1/cards/c1" || !strings.Contains(lastQuery, "idList=list-doing") {
		t.Fatalf("move_card falhou: method=%s path=%s q=%s res=%#v err=%v", lastMethod, lastPath, lastQuery, moveRes, err)
	}

	// 4. Usuário sem conta no Vault local recebe orientação explícita para Composio Hub
	_, err = ts.Execute(ctx, &domain.ToolExecutionContext{UserID: "u-no-vault"}, "list_cards_by_board", json.RawMessage(`{"board_id":"b1"}`))
	if err == nil || !strings.Contains(err.Error(), "conta trello não conectada ou inacessível") || !strings.Contains(err.Error(), "connected_apps_hub") {
		t.Fatalf("esperava orientação para connected_apps_hub no erro de conta trello ausente, veio: %v", err)
	}
}
