package notion

import (
	"context"
	"encoding/json"
	"io"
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

func TestNotionToolset_SearchReadAndCreateMeetingNotes(t *testing.T) {
	manifests, err := restengine.LoadManifests(connectors.ConnectorFS)
	if err != nil {
		t.Fatal(err)
	}
	var notionManifest *restengine.ConnectorManifest
	for _, m := range manifests {
		if m.ProviderKey == "notion" {
			notionManifest = m
			break
		}
	}
	if notionManifest == nil {
		t.Fatal("manifesto notion.json não encontrado no ConnectorFS")
	}

	var gotVersion, gotAuth, lastBody string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotVersion = r.Header.Get("Notion-Version")
		gotAuth = r.Header.Get("Authorization")
		b, _ := io.ReadAll(r.Body)
		lastBody = string(b)
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/v1/search":
			_, _ = w.Write([]byte(`{"results":[{"id":"pg-1","object":"page"}]}`))
		case "/v1/blocks/pg-1/children":
			_, _ = w.Write([]byte(`{"results":[{"type":"heading_1","heading_1":{"rich_text":[{"plain_text":"Ata"}]}},{"type":"to_do","to_do":{"checked":false,"rich_text":[{"plain_text":"Enviar proposta"}]}}]}`))
		case "/v1/pages":
			_, _ = w.Write([]byte(`{"id":"pg-new","url":"https://notion.so/pg-new"}`))
		}
	}))
	defer srv.Close()

	notionManifest.BaseURL = srv.URL

	db, err := database.Open(filepath.Join(t.TempDir(), "notion.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-n', 'N', 'n@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)

	vaultSvc := vault.NewVaultService(vault.NewVaultRepository(db), vault.NewProviderRegistry(), "test-secret-key-at-least-32-bytes-long")
	_, err = vaultSvc.SaveSecretAccount(context.Background(), "u-n", vault.SaveSecretAccountInput{
		ProviderKey: "notion",
		Secrets:     map[string]string{"api_token": "secret_notion_123"},
	})
	if err != nil {
		t.Fatal(err)
	}

	ts := NewNotionToolset(notionManifest, vaultSvc, srv.Client())

	// 1. search (POST) deve ser tratado como leitura (isWrite=false)
	isW, _, _ := ts.IsWriteOperation("search", json.RawMessage(`{"query":"Ata"}`))
	if isW {
		t.Fatal("notion search deveria ser read (isWrite=false)")
	}
	res, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u-n"}, "search", json.RawMessage(`{"query":"Ata"}`))
	if err != nil {
		t.Fatalf("search falhou: %v", err)
	}
	if gotVersion != "2022-06-28" || gotAuth != "Bearer secret_notion_123" {
		t.Fatalf("headers inesperados: version=%q auth=%q", gotVersion, gotAuth)
	}
	if items, ok := res.Data.([]any); !ok || len(items) != 1 {
		t.Fatalf("esperava 1 resultado de busca, veio %#v", res.Data)
	}

	// 2. read_page converte blocos em Markdown
	readRes, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u-n"}, "read_page", json.RawMessage(`{"page_id":"pg-1"}`))
	if err != nil {
		t.Fatalf("read_page falhou: %v", err)
	}
	if !strings.Contains(readRes.SummaryForLLM, "# Ata") || !strings.Contains(readRes.SummaryForLLM, "- [ ] Enviar proposta") {
		t.Fatalf("markdown inesperado: %q", readRes.SummaryForLLM)
	}

	// 3. create_meeting_notes deve ser escrita (isWrite=true)
	isWCreate, _, _ := ts.IsWriteOperation("create_meeting_notes", json.RawMessage(`{}`))
	if !isWCreate {
		t.Fatal("create_meeting_notes deveria ser escrita")
	}
	_, err = ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u-n"}, "create_meeting_notes", json.RawMessage(`{"parent_page_id":"pg-1","title":"Sync Q4","content":"Resumo","action_items":["Fechar orçamento"]}`))
	if err != nil {
		t.Fatalf("create_meeting_notes falhou: %v", err)
	}
	if !strings.Contains(lastBody, "Fechar orçamento") {
		t.Fatalf("payload não incluiu action_items: %s", lastBody)
	}
}
