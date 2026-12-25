package restengine

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/catalog/connectors"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// TestAC00_4_DeclarativeKindsAndExecution (AC-00.4) valida overrides de kinds, interpolação e credenciais do cofre.
func TestAC00_4_DeclarativeKindsAndExecution(t *testing.T) {
	manifests, err := LoadManifests(connectors.ConnectorFS)
	if err != nil {
		t.Fatalf("LoadManifests falhou: %v", err)
	}
	if len(manifests) == 0 {
		t.Fatal("esperava ao menos 1 manifesto embarcado em catalog/connectors")
	}

	var gotAuth, gotMethod, gotPath, gotQuery, gotBody string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotMethod = r.Method
		gotPath = r.URL.Path
		gotQuery = r.URL.RawQuery
		b, _ := io.ReadAll(r.Body)
		gotBody = string(b)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"data":{"items":[{"id":"pg-1","title":"Ata Semanal"}]}}`))
	}))
	defer srv.Close()

	db, err := database.Open(filepath.Join(t.TempDir(), "restengine.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u1', 'U1', 'u1@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)

	reg := vault.NewProviderRegistry()
	repo := vault.NewVaultRepository(db)
	vaultSvc := vault.NewVaultService(repo, reg, "test-secret-key-at-least-32-bytes-long")
	_, err = vaultSvc.SaveSecretAccount(context.Background(), "u1", vault.SaveSecretAccountInput{
		ProviderKey: "notion_test",
		Label:       "Test",
		Secrets:     map[string]string{"api_token": "tok-abc-123"},
	})
	if err != nil {
		t.Fatal(err)
	}

	manifest := &ConnectorManifest{
		ProviderKey: "notion_test",
		ToolsetName: "notion_test_toolset",
		DisplayName: "Notion Test",
		BaseURL:     srv.URL,
		Auth: CredentialBinding{
			Type:      "bearer",
			SecretKey: "api_token",
		},
		Operations: []OperationSpec{
			{
				Name:                "search_pages",
				Description:         "POST de busca marcado explicitamente como read",
				Method:              http.MethodPost,
				Path:                "/v1/search",
				Kind:                KindRead,
				BodyTemplate:        `{"query":"{{query}}"}`,
				ResponseExtractPath: "data.items",
			},
			{
				Name:        "export_sensitive",
				Description: "GET marcado explicitamente como always_ask",
				Method:      http.MethodGet,
				Path:        "/v1/pages/{{page_id}}",
				Kind:        KindAlwaysAsk,
				QueryParams: map[string]string{"format": "{{format}}"},
			},
		},
	}

	ts := NewDeclarativeToolset(manifest, vaultSvc, srv.Client())

	// 1. POST com kind=read deve ser isWrite=false
	isWrite, isDestr, _ := ts.IsWriteOperation("search_pages", json.RawMessage(`{"query":"ata"}`))
	if isWrite || isDestr {
		t.Fatalf("POST com kind=read deveria ser read (got write=%v destr=%v)", isWrite, isDestr)
	}

	// 2. GET com kind=always_ask deve ser isWrite=true e preview["always_ask"]=true
	isWrite2, _, preview2 := ts.IsWriteOperation("export_sensitive", json.RawMessage(`{"page_id":"123"}`))
	if !isWrite2 || preview2["always_ask"] != true {
		t.Fatalf("GET com kind=always_ask deveria exigir confirmação sempre (got write=%v preview=%v)", isWrite2, preview2)
	}

	// 3. Execução injeta Bearer token do Vault e extrai data.items
	res, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "search_pages", json.RawMessage(`{"query":"ata semanal"}`))
	if err != nil {
		t.Fatalf("Execute falhou: %v", err)
	}
	if gotAuth != "Bearer tok-abc-123" || gotMethod != http.MethodPost || gotPath != "/v1/search" {
		t.Fatalf("request inesperado: auth=%q method=%q path=%q", gotAuth, gotMethod, gotPath)
	}
	if gotBody != `{"query":"ata semanal"}` {
		t.Fatalf("body interpolado inesperado: %s", gotBody)
	}
	items, ok := res.Data.([]any)
	if !ok || len(items) != 1 {
		t.Fatalf("esperava 1 item extraído via data.items, veio %#v", res.Data)
	}
	_ = gotQuery
}
