package mcpserver

import (
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"github.com/andrevmp/vito/backend/internal/service"
)

// RegisterPublicRoutes registra discovery OAuth 2.1, DCR, authorize, token, revoke e /mcp.
func (s *Server) RegisterPublicRoutes(r chi.Router) {
	r.Get("/.well-known/oauth-protected-resource", s.handleProtectedResourceMetadata)
	r.Get("/.well-known/oauth-authorization-server", s.handleAuthServerMetadata)
	r.Post("/oauth/register", s.handleOAuthRegister)
	r.Get("/oauth/authorize", s.handleOAuthAuthorizeGET)
	r.Post("/oauth/authorize", s.handleOAuthAuthorizePOST)
	r.Post("/oauth/token", s.handleOAuthToken)
	r.Post("/oauth/revoke", s.handleOAuthRevoke)

	r.Post("/mcp", s.handleMCPPost)
	r.Get("/mcp", s.handleMCPGet)
	r.Delete("/mcp", s.handleMCPDelete)
}

// RegisterProtectedRoutes registra gestão de conexões OAuth (protegida por JWT do usuário).
func (s *Server) RegisterProtectedRoutes(r chi.Router) {
	r.Get("/mcp/connections", s.handleListConnections)
	r.Delete("/mcp/connections/{id}", s.handleRevokeConnection)
}

func (s *Server) baseURL(r *http.Request) string {
	scheme := "https"
	if proto := r.Header.Get("X-Forwarded-Proto"); proto != "" {
		scheme = proto
	} else if r.TLS == nil && (strings.HasPrefix(r.Host, "localhost") || strings.HasPrefix(r.Host, "127.0.0.1")) {
		scheme = "http"
	}
	return scheme + "://" + r.Host
}

func (s *Server) handleProtectedResourceMetadata(w http.ResponseWriter, r *http.Request) {
	base := s.baseURL(r)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"resource":                 base + "/mcp",
		"authorization_servers":    []string{base},
		"scopes_supported":         AllScopes,
		"bearer_methods_supported": []string{"header"},
	})
}

func (s *Server) handleAuthServerMetadata(w http.ResponseWriter, r *http.Request) {
	base := s.baseURL(r)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"issuer":                                base,
		"authorization_endpoint":                base + "/oauth/authorize",
		"token_endpoint":                        base + "/oauth/token",
		"registration_endpoint":                 base + "/oauth/register",
		"revocation_endpoint":                   base + "/oauth/revoke",
		"scopes_supported":                      AllScopes,
		"response_types_supported":              []string{"code"},
		"grant_types_supported":                 []string{"authorization_code", "refresh_token"},
		"code_challenge_methods_supported":      []string{"S256"},
		"token_endpoint_auth_methods_supported": []string{"none"},
	})
}

func (s *OAuthStore) checkClientRedirect(client *OAuthClient, redirectURI string) bool {
	for _, u := range client.RedirectURIs {
		if u == redirectURI {
			return true
		}
	}
	return false
}

func (s *Server) handleOAuthRegister(w http.ResponseWriter, r *http.Request) {
	if !s.oauth.AllowRateLimit("reg:"+r.RemoteAddr, 20) {
		httpx.WriteJSONError(w, http.StatusTooManyRequests, "muitas tentativas de registro")
		return
	}
	var req struct {
		ClientName   string   `json:"client_name"`
		RedirectURIs []string `json:"redirect_uris"`
		GrantTypes   []string `json:"grant_types"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "JSON inválido")
		return
	}
	client, err := s.oauth.RegisterClient(req.ClientName, req.RedirectURIs, req.GrantTypes)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"client_id":                  client.ClientID,
		"client_name":                client.ClientName,
		"redirect_uris":              client.RedirectURIs,
		"grant_types":                client.GrantTypes,
		"token_endpoint_auth_method": "none",
	})
}

func (s *Server) handleOAuthAuthorizeGET(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	clientID := q.Get("client_id")
	redirectURI := q.Get("redirect_uri")
	state := q.Get("state")
	challenge := q.Get("code_challenge")
	method := q.Get("code_challenge_method")
	if method == "" {
		method = "S256"
	}
	client, err := s.oauth.GetClient(clientID)
	if err != nil || !s.oauth.checkClientRedirect(client, redirectURI) || method != "S256" || challenge == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "parâmetros OAuth/PKCE inválidos")
		return
	}
	renderConsentHTML(w, client.ClientName, clientID, redirectURI, state, challenge, method, "")
}

func (s *Server) handleOAuthAuthorizePOST(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "formulário inválido")
		return
	}
	clientID := r.FormValue("client_id")
	redirectURI := r.FormValue("redirect_uri")
	state := r.FormValue("state")
	challenge := r.FormValue("code_challenge")
	method := r.FormValue("code_challenge_method")
	email := strings.TrimSpace(r.FormValue("email"))
	password := r.FormValue("password")
	scopes := r.Form["scope"]

	client, err := s.oauth.GetClient(clientID)
	if err != nil || !s.oauth.checkClientRedirect(client, redirectURI) || method != "S256" || challenge == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "cliente ou redirect_uri inválido")
		return
	}
	if s.cfg.AuthSvc == nil {
		httpx.WriteJSONError(w, http.StatusServiceUnavailable, "serviço de autenticação indisponível")
		return
	}
	loginUser, _, loginErr := s.cfg.AuthSvc.Login(email, password)
	if loginErr != nil || loginUser == nil {
		renderConsentHTML(w, client.ClientName, clientID, redirectURI, state, challenge, method, "E-mail ou senha inválidos.")
		return
	}
	code, err := s.oauth.CreateAuthCode(clientID, loginUser.ID, redirectURI, scopes, challenge, method)
	if err != nil {
		renderConsentHTML(w, client.ClientName, clientID, redirectURI, state, challenge, method, "Falha ao gerar código de autorização.")
		return
	}
	sep := "?"
	if strings.Contains(redirectURI, "?") {
		sep = "&"
	}
	target := redirectURI + sep + "code=" + url.QueryEscape(code)
	if state != "" {
		target += "&state=" + url.QueryEscape(state)
	}
	http.Redirect(w, r, target, http.StatusFound)
}

func (s *Server) handleOAuthToken(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "requisição inválida")
		return
	}
	grantType := r.FormValue("grant_type")
	clientID := r.FormValue("client_id")
	var pair *TokenPair
	var err error
	switch grantType {
	case "authorization_code":
		pair, err = s.oauth.ExchangeAuthCode(
			r.FormValue("code"), clientID, r.FormValue("redirect_uri"), r.FormValue("code_verifier"),
		)
	case "refresh_token":
		pair, err = s.oauth.RotateRefreshToken(r.FormValue("refresh_token"), clientID)
	default:
		httpx.WriteJSONError(w, http.StatusBadRequest, "unsupported_grant_type")
		return
	}
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, ErrTokenReuse) {
			status = http.StatusUnauthorized
		}
		httpx.WriteJSONError(w, status, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, pair)
}

func (s *Server) handleOAuthRevoke(w http.ResponseWriter, r *http.Request) {
	_ = r.ParseForm()
	tok := strings.TrimSpace(r.FormValue("token"))
	if tok != "" {
		_ = s.oauth.RevokeRawToken(tok)
	}
	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleListConnections(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	items, err := s.oauth.ListConnections(userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao listar conexões MCP")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"connections": items})
}

func (s *Server) handleRevokeConnection(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	id := chi.URLParam(r, "id")
	revoked, err := s.oauth.RevokeConnection(userID, id)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao revogar conexão MCP")
		return
	}
	if !revoked {
		httpx.WriteJSONError(w, http.StatusNotFound, "conexão não encontrada")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"revoked": true, "id": id})
}

func renderConsentHTML(w http.ResponseWriter, clientName, clientID, redirectURI, state, challenge, method, errMsg string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	errBlock := ""
	if errMsg != "" {
		errBlock = fmt.Sprintf(`<p style="color:#ef4444;font-size:14px;margin:0 0 12px">%s</p>`, html.EscapeString(errMsg))
	}
	htmlBody := fmt.Sprintf(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Autorizar %s — Vito MCP</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#0a0a0a;color:#f4f4f5;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px}
.card{background:#18181b;border:1px solid #27272a;border-radius:16px;padding:24px;max-width:400px;width:100%%}
input[type=email],input[type=password]{width:100%%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid #3f3f46;background:#09090b;color:#fff;margin-bottom:10px}
label.sc{display:flex;align-items:center;gap:8px;font-size:13px;margin:6px 0;color:#d4d4d8}
button{width:100%%;padding:12px;border:0;border-radius:10px;background:#fff;color:#000;font-weight:600;cursor:pointer;margin-top:12px}</style></head>
<body><form class="card" method="POST" action="/oauth/authorize">
<h2 style="margin:0 0 6px;font-size:20px">Autorizar %s</h2>
<p style="margin:0 0 16px;font-size:13px;color:#a1a1aa">Entre com sua conta Vito e escolha as permissões do agente.</p>%s
<input type="hidden" name="client_id" value="%s"><input type="hidden" name="redirect_uri" value="%s">
<input type="hidden" name="state" value="%s"><input type="hidden" name="code_challenge" value="%s"><input type="hidden" name="code_challenge_method" value="%s">
<input type="email" name="email" placeholder="E-mail da conta Vito" required>
<input type="password" name="password" placeholder="Senha" required>
<div style="margin:10px 0"><strong style="font-size:12px;color:#a1a1aa">ESCOPOS</strong>
<label class="sc"><input type="checkbox" name="scope" value="chat" checked> Conversar (chat)</label>
<label class="sc"><input type="checkbox" name="scope" value="inspect:ai" checked> Inspecionar IA (inspect:ai)</label>
<label class="sc"><input type="checkbox" name="scope" value="read" checked> Leitura segura (read)</label>
<label class="sc"><input type="checkbox" name="scope" value="write:reversible"> Escrita reversível (write:reversible)</label>
<label class="sc"><input type="checkbox" name="scope" value="confirm:explicit"> Responder confirmações (confirm:explicit)</label>
</div><button type="submit">Autorizar conexão</button></form></body></html>`,
		html.EscapeString(clientName), html.EscapeString(clientName), errBlock,
		html.EscapeString(clientID), html.EscapeString(redirectURI), html.EscapeString(state),
		html.EscapeString(challenge), html.EscapeString(method))
	_, _ = w.Write([]byte(htmlBody))
}

// compile-time helper check for service.AuthService signature compatibility
var _ = (*service.AuthService)(nil)
