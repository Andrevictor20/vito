package vault

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestVaultOAuth2_CodeExchangeAndAutoRefresh(t *testing.T) {
	var lastGrant string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		lastGrant = r.Form.Get("grant_type")
		w.Header().Set("Content-Type", "application/json")
		if lastGrant == "authorization_code" {
			_, _ = w.Write([]byte(`{"access_token":"acc-1","refresh_token":"ref-1","expires_in":3600}`))
			return
		}
		if lastGrant == "refresh_token" {
			_, _ = w.Write([]byte(`{"access_token":"acc-refreshed","refresh_token":"ref-2","expires_in":3600}`))
			return
		}
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer srv.Close()

	db, err := database.Open(filepath.Join(t.TempDir(), "oauth.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-oa', 'OA', 'oa@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)

	reg := NewProviderRegistry()
	reg.Register(ProviderSpec{
		ProviderKey:   "microsoft_test",
		DisplayName:   "Microsoft Test",
		AuthMethod:    AuthMethodOAuth2,
		Available:     true,
		OAuthAuthURL:  srv.URL + "/authorize",
		OAuthTokenURL: srv.URL + "/token",
		OAuthScopes:   []string{"Calendars.ReadWrite"},
	})
	svc := NewVaultService(NewVaultRepository(db), reg, "test-secret-key-at-least-32-bytes-long")
	svc.httpClient = srv.Client()
	svc.SetOAuthClient("microsoft_test", "cid-1", "csec-1")

	ctx := context.Background()
	authURL, err := svc.StartOAuth(ctx, "u-oa", "microsoft_test", "https://vito.local/cb")
	if err != nil || !strings.Contains(authURL, "client_id=cid-1") {
		t.Fatalf("StartOAuth inesperado: %q err=%v", authURL, err)
	}
	parsed, _ := url.Parse(authURL)
	state := parsed.Query().Get("state")

	acc, err := svc.CompleteOAuth(ctx, state, "code-xyz")
	if err != nil || lastGrant != "authorization_code" || acc.ExpiresAt == nil {
		t.Fatalf("CompleteOAuth falhou: grant=%s acc=%#v err=%v", lastGrant, acc, err)
	}

	creds, err := svc.GetDecryptedCredentials(ctx, "u-oa", "microsoft_test")
	if err != nil || creds["access_token"] != "acc-1" {
		t.Fatalf("esperava acc-1, veio %#v err=%v", creds, err)
	}

	// Simula token prestes a expirar -> GetDecryptedCredentials renova automaticamente
	expired := time.Now().UTC().Add(-1 * time.Minute)
	_, err = svc.SaveSecretAccount(ctx, "u-oa", SaveSecretAccountInput{
		ProviderKey: "microsoft_test",
		AuthMethod:  AuthMethodOAuth2,
		Label:       "OAuth Padrão",
		Secrets:     creds,
		ExpiresAt:   &expired,
	})
	if err != nil {
		t.Fatal(err)
	}

	refreshed, err := svc.GetDecryptedCredentials(ctx, "u-oa", "microsoft_test")
	if err != nil || lastGrant != "refresh_token" || refreshed["access_token"] != "acc-refreshed" || refreshed["refresh_token"] != "ref-2" {
		t.Fatalf("refresh automático falhou: grant=%s creds=%#v err=%v", lastGrant, refreshed, err)
	}
}
