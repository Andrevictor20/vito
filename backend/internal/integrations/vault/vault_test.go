package vault

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/go-chi/chi/v5"
)

func setupVaultTestEnv(t *testing.T) (*VaultService, *IntegrationsVaultHandler, func()) {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), "vault.db"))
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES
		('user-a', 'User A', 'a@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
		('user-b', 'User B', 'b@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)
	if err != nil {
		t.Fatal(err)
	}

	reg := NewProviderRegistry()
	repo := NewVaultRepository(db)
	svc := NewVaultService(repo, reg, "test-secret-key-at-least-32-bytes-long")
	h := NewIntegrationsVaultHandler(svc)
	return svc, h, func() { _ = db.Close() }
}

// TestAC00_1_CredentialsEncryptedAndNeverLeaked (AC-00.1) valida criptografia AES-256-GCM+HKDF e isolamento multi-tenant.
func TestAC00_1_CredentialsEncryptedAndNeverLeaked(t *testing.T) {
	svc, h, cleanup := setupVaultTestEnv(t)
	defer cleanup()

	ctx := context.Background()
	secretToken := "secret_notion_super_sensitive_999"
	acc, err := svc.SaveSecretAccount(ctx, "user-a", SaveSecretAccountInput{
		ProviderKey: "notion",
		Label:       "Workspace A",
		Secrets: map[string]string{
			"api_token": secretToken,
		},
	})
	if err != nil {
		t.Fatalf("SaveSecretAccount falhou: %v", err)
	}
	if acc.ID == "" {
		t.Fatal("esperava ID preenchido")
	}

	// 1. Verifica no SQLite bruto que o plaintext não existe
	var rawEnc string
	if err := svc.repo.db.QueryRow(`SELECT credentials_enc FROM integration_accounts WHERE id = ?`, acc.ID).Scan(&rawEnc); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(rawEnc, secretToken) || rawEnc == "" {
		t.Fatalf("credentials_enc não deveria conter o segredo em texto plano")
	}

	// 2. Roundtrip em memória funciona
	creds, err := svc.GetDecryptedCredentials(ctx, "user-a", "notion")
	if err != nil {
		t.Fatalf("GetDecryptedCredentials falhou: %v", err)
	}
	if creds["api_token"] != secretToken {
		t.Fatalf("esperava token decifrado %q, veio %q", secretToken, creds["api_token"])
	}

	// 3. Serialização REST nunca vaza segredo
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			uid := req.Header.Get("X-Test-User")
			next.ServeHTTP(w, req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, uid)))
		})
	})
	h.RegisterRoutes(r)

	req := httptest.NewRequest(http.MethodGet, "/integrations/accounts", nil)
	req.Header.Set("X-Test-User", "user-a")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("esperava 200 em /integrations/accounts, veio %d: %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), secretToken) || strings.Contains(rec.Body.String(), rawEnc) {
		t.Fatalf("resposta REST vazou segredo ou ciphertext: %s", rec.Body.String())
	}

	// 4. Isolamento multi-tenant: user-b não acessa nem deleta conta de user-a
	if _, err := svc.GetDecryptedCredentials(ctx, "user-b", "notion"); err == nil {
		t.Fatal("user-b não deveria conseguir ler credencial de user-a")
	}

	delReq := httptest.NewRequest(http.MethodDelete, "/integrations/accounts/"+acc.ID, nil)
	delReq.Header.Set("X-Test-User", "user-b")
	delRec := httptest.NewRecorder()
	r.ServeHTTP(delRec, delReq)
	if delRec.Code == http.StatusOK || delRec.Code == http.StatusNoContent {
		t.Fatalf("user-b não deveria deletar conta de user-a (status %d)", delRec.Code)
	}

	// 5. Cadastro via HTTP POST /integrations/accounts
	body, _ := json.Marshal(map[string]any{
		"provider_key": "trello",
		"label":        "Trello Pessoal",
		"secrets": map[string]string{
			"api_key":   "key-123",
			"api_token": "tok-456",
		},
	})
	postReq := httptest.NewRequest(http.MethodPost, "/integrations/accounts", bytes.NewReader(body))
	postReq.Header.Set("X-Test-User", "user-a")
	postRec := httptest.NewRecorder()
	r.ServeHTTP(postRec, postReq)
	if postRec.Code != http.StatusCreated && postRec.Code != http.StatusOK {
		t.Fatalf("POST /integrations/accounts falhou (%d): %s", postRec.Code, postRec.Body.String())
	}
	if strings.Contains(postRec.Body.String(), "tok-456") {
		t.Fatalf("POST /integrations/accounts vazou segredo na resposta: %s", postRec.Body.String())
	}
}
