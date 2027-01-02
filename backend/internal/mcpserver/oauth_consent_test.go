package mcpserver

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestOAuthConsentHTML_DesignSystemV6(t *testing.T) {
	srv, r, _ := setupTestMCPServer(t)
	client, err := srv.OAuth().RegisterClient("Cursor MCP", []string{"http://127.0.0.1:4321/callback"}, nil)
	if err != nil {
		t.Fatalf("register client: %v", err)
	}

	// 1. Parâmetros inválidos devem retornar página HTML estilizada (400)
	recErr := httptest.NewRecorder()
	r.ServeHTTP(recErr, httptest.NewRequest(http.MethodGet, "/oauth/authorize?client_id=missing", nil))
	if recErr.Code != http.StatusBadRequest {
		t.Fatalf("esperava 400 para parâmetros inválidos, obteve %d", recErr.Code)
	}
	errBody := recErr.Body.String()
	if !strings.Contains(recErr.Header().Get("Content-Type"), "text/html") {
		t.Fatalf("esperava text/html em erro de /oauth/authorize, obteve %q", recErr.Header().Get("Content-Type"))
	}
	for _, want := range []string{"prefers-color-scheme:dark", "Geist", `viewBox="0 0 500 500"`, "M 88 354", "Solicitação inválida"} {
		if !strings.Contains(errBody, want) {
			t.Errorf("página de erro deveria conter %q", want)
		}
	}

	// 2. Tela de consentimento válida
	q := url.Values{
		"client_id":             {client.ClientID},
		"redirect_uri":          {"http://127.0.0.1:4321/callback"},
		"state":                 {"st-123"},
		"code_challenge":        {pkceChallenge("verifier-1234567890-abcdef")},
		"code_challenge_method": {"S256"},
	}
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/oauth/authorize?"+q.Encode(), nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("esperava 200 em /oauth/authorize, obteve %d", rec.Code)
	}
	body := rec.Body.String()
	for _, want := range []string{
		"Autorizar Cursor MCP",
		"prefers-color-scheme:dark",
		"--page:#0A0A0A",
		"--page:#FFFFFF",
		"Geist Mono",
		"tabular-nums",
		`viewBox="0 0 500 500"`,
		"M 88 354",
		"translate(332 92) rotate(27.5)",
		"min-height:48px",
		"Revogue quando quiser em Você › Conexões",
		"Autorizar conexão",
		"Cancelar",
		"error=access_denied",
		"state=st-123",
	} {
		if !strings.Contains(body, want) {
			t.Errorf("tela de consentimento deveria conter %q", want)
		}
	}
	if strings.Contains(body, "background:#22c55e") {
		t.Error("não deveria conter o botão verde antigo (#22c55e)")
	}
	for _, legacy := range []string{"#FF2A85", "#00F5D4", `viewBox="0 0 48 48"`} {
		if strings.Contains(body, legacy) {
			t.Errorf("não deveria conter o mascote robô legado (%q)", legacy)
		}
	}
}
