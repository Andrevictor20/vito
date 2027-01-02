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
		renderOAuthStatusHTML(w, http.StatusBadRequest, "Solicitação inválida", "Os parâmetros OAuth/PKCE enviados pelo cliente não são válidos ou expiraram. Tente conectar novamente.", true)
		return
	}
	renderConsentHTML(w, s.baseURL(r), client.ClientName, clientID, redirectURI, state, challenge, method, q.Get("token"), q.Get("access_token"), s.cfg.AuthSvc, "")
}

func (s *Server) handleOAuthAuthorizePOST(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		renderOAuthStatusHTML(w, http.StatusBadRequest, "Formulário inválido", "Não foi possível ler os dados enviados. Volte e tente novamente.", true)
		return
	}
	clientID := r.FormValue("client_id")
	redirectURI := r.FormValue("redirect_uri")
	state := r.FormValue("state")
	challenge := r.FormValue("code_challenge")
	method := r.FormValue("code_challenge_method")
	vitoToken := strings.TrimSpace(r.FormValue("vito_token"))
	email := strings.TrimSpace(r.FormValue("email"))
	password := r.FormValue("password")
	scopes := r.Form["scope"]

	client, err := s.oauth.GetClient(clientID)
	if err != nil || !s.oauth.checkClientRedirect(client, redirectURI) || method != "S256" || challenge == "" {
		renderOAuthStatusHTML(w, http.StatusBadRequest, "Cliente inválido", "O cliente ou endereço de retorno (redirect_uri) informado não é válido.", true)
		return
	}
	if s.cfg.AuthSvc == nil {
		renderOAuthStatusHTML(w, http.StatusServiceUnavailable, "Serviço indisponível", "O serviço de autenticação do Vito está temporariamente indisponível. Tente novamente em instantes.", true)
		return
	}
	var userID string
	if vitoToken != "" {
		claims, vErr := s.cfg.AuthSvc.ValidateToken(vitoToken)
		if vErr != nil || claims == nil || claims.UserID == "" {
			renderConsentHTML(w, s.baseURL(r), client.ClientName, clientID, redirectURI, state, challenge, method, "", "", s.cfg.AuthSvc, "Sessão Google expirada. Entre novamente.")
			return
		}
		userID = claims.UserID
	} else {
		loginUser, _, loginErr := s.cfg.AuthSvc.Login(email, password)
		if loginErr != nil || loginUser == nil {
			renderConsentHTML(w, s.baseURL(r), client.ClientName, clientID, redirectURI, state, challenge, method, "", "", s.cfg.AuthSvc, "E-mail ou senha inválidos.")
			return
		}
		userID = loginUser.ID
	}
	code, err := s.oauth.CreateAuthCode(clientID, userID, redirectURI, scopes, challenge, method)
	if err != nil {
		renderConsentHTML(w, s.baseURL(r), client.ClientName, clientID, redirectURI, state, challenge, method, vitoToken, "", s.cfg.AuthSvc, "Falha ao gerar código de autorização.")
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

const vitoMascotSVG = `<svg width="44" height="44" viewBox="0 0 500 500" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<path d="M 53 372 C 41 360, 35 345, 35 329 A 36 43 0 0 1 71 286 A 30 25 0 0 1 101 311 A 18 17 0 0 1 83 328 C 78 342, 78 350, 88 354 A 40 45 0 0 0 53 372 Z" fill="var(--card)"/>
<path d="M 447 372 C 459 360, 465 345, 465 329 A 36 43 0 0 0 429 286 A 30 25 0 0 0 399 311 A 18 17 0 0 0 417 328 C 422 342, 422 350, 412 354 A 40 45 0 0 1 447 372 Z" fill="var(--card)"/>
<path d="M 88 354 C 122 354, 141.8 325.8, 126 301 A 147 147 0 1 1 374 301 C 358.2 325.8, 378 354, 412 354 A 40 45 0 0 1 452 399 A 52 53 0 0 1 400 452 C 380 452, 362 447, 351 434 A 53 53 0 0 1 303 465 A 53 53 0 0 1 250 412 A 53 53 0 0 1 197 465 A 53 53 0 0 1 149 434 C 138 447, 120 452, 100 452 A 52 53 0 0 1 48 399 A 40 45 0 0 1 88 354 Z" fill="var(--card)"/>
<path d="M 53 372 C 41 360, 35 345, 35 329 A 36 43 0 0 1 71 286 A 30 25 0 0 1 101 311 A 18 17 0 0 1 83 328 A 13 14 0 0 1 70 314" stroke="var(--ink)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M 447 372 C 459 360, 465 345, 465 329 A 36 43 0 0 0 429 286 A 30 25 0 0 0 399 311 A 18 17 0 0 0 417 328 A 13 14 0 0 0 430 314" stroke="var(--ink)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M 88 354 C 122 354, 141.8 325.8, 126 301 A 147 147 0 1 1 374 301 C 358.2 325.8, 378 354, 412 354" stroke="var(--ink)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M 149 434 C 138 447, 120 452, 100 452 A 52 53 0 0 1 48 399 A 40 45 0 0 1 88 354 A 29 31 0 0 1 117 385 A 21 27 0 0 1 96 412 A 17 17 0 0 1 79 395 A 8 11 0 0 1 86 384" stroke="var(--ink)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M 351 434 C 362 447, 380 452, 400 452 A 52 53 0 0 0 452 399 A 40 45 0 0 0 412 354 A 29 31 0 0 0 383 385 A 21 27 0 0 0 404 412 A 17 17 0 0 0 421 395 A 8 11 0 0 0 414 384" stroke="var(--ink)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M 250 368 L 250 412 A 53 53 0 0 1 197 465 A 53 53 0 0 1 144 412 A 42 45 0 0 1 186 367 A 34 32 0 0 1 220 399 A 24 27 0 0 1 196 426 A 21 20 0 0 1 175 406 A 8 12 0 0 1 183 394" stroke="var(--ink)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M 250 368 L 250 412 A 53 53 0 0 0 303 465 A 53 53 0 0 0 356 412 A 42 45 0 0 0 314 367 A 34 32 0 0 0 280 399 A 24 27 0 0 0 304 426 A 21 20 0 0 0 325 406 A 8 12 0 0 0 317 394" stroke="var(--ink)" stroke-width="16.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M 211 299 C 211 295, 215 293, 219 295 L 244 307 L 244 325 L 219 337 C 215 339, 211 337, 211 333 Z" fill="var(--ink)"/>
<path d="M 289 299 C 289 295, 285 293, 281 295 L 256 307 L 256 325 L 281 337 C 285 339, 289 337, 289 333 Z" fill="var(--ink)"/>
<rect x="239" y="304" width="22" height="24" rx="7" fill="var(--ink)"/>
<rect x="195" y="176" width="28" height="71" rx="14" fill="var(--ink)"/>
<rect x="277" y="176" width="28" height="71" rx="14" fill="var(--ink)"/>
<g transform="translate(332 92) rotate(27.5)">
<rect x="-42" y="-64" width="84" height="66" rx="22" fill="var(--ink)" stroke="var(--ink)" stroke-width="8"/>
<rect x="-33" y="-18" width="66" height="14" rx="2" fill="var(--card)"/>
<path d="M -64 -2 Q 0 11 64 -2" stroke="var(--ink)" stroke-width="15" stroke-linecap="round"/>
</g>
</svg>`

const vitoOAuthCSS = `:root{--page:#FFFFFF;--card:#FFFFFF;--surf:#F4F4F5;--ink:#0A0A0A;--muted:#52525B;--line:#E4E4E7;--line-strong:#D4D4D8;--acc:#0AA55C;--acc-bg:#E3F6EC;--err:#DC2626;--err-bg:#FEF2F2;--err-line:#FECACA;--btn-ink:#FFFFFF;--shadow:0 1px 2px rgba(0,0,0,.04),0 12px 32px rgba(0,0,0,.06)}
@media(prefers-color-scheme:dark){:root{--page:#0A0A0A;--card:#171717;--surf:#202024;--ink:#F5F5F5;--muted:#A1A1AA;--line:#27272A;--line-strong:#3F3F46;--acc:#2DD17F;--acc-bg:#0F2F22;--err:#F87171;--err-bg:#2A1215;--err-line:#5C1F24;--btn-ink:#0A0A0A;--shadow:0 1px 2px rgba(0,0,0,.35),0 16px 40px rgba(0,0,0,.45)}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px 16px;background:var(--page);color:var(--ink);font-family:"Geist",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.mono{font-family:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-variant-numeric:tabular-nums}
.card{width:100%;max-width:440px;background:var(--card);border:1px solid var(--line);border-radius:24px;padding:28px 24px 24px;box-shadow:var(--shadow)}
.head{display:flex;flex-direction:column;align-items:flex-start;gap:14px;margin-bottom:20px}
.brand-row{display:flex;align-items:center;gap:12px}
.mascot{width:44px;height:44px;flex-shrink:0;display:flex;align-items:center;justify-content:center}
.brand-tag{font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
h1{margin:0;font-size:22px;font-weight:650;letter-spacing:-0.03em;line-height:1.25;color:var(--ink)}
.sub{margin:4px 0 0;font-size:14px;line-height:1.5;color:var(--muted)}
.alert{padding:11px 14px;border-radius:12px;border:1px solid var(--err-line);background:var(--err-bg);color:var(--err);font-size:13px;line-height:1.4;margin:0 0 16px}
.account{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;background:var(--surf);border:1px solid var(--line);margin-bottom:18px}
.avatar{width:34px;height:34px;border-radius:999px;background:var(--ink);color:var(--btn-ink);font-size:13px;font-weight:650;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.acct-meta{min-width:0;flex:1}
.acct-label{font-size:11px;font-weight:500;color:var(--muted);line-height:1.2}
.acct-email{font-size:13px;font-weight:600;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dot{width:8px;height:8px;border-radius:999px;background:var(--acc);flex-shrink:0}
.google-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:44px;padding:10px 16px;border-radius:999px;background:var(--ink);color:var(--btn-ink);font-weight:600;text-decoration:none;font-size:14px;margin-bottom:14px}
.divider{display:flex;align-items:center;gap:10px;font-size:11px;color:var(--muted);margin:0 0 14px}
.divider::before,.divider::after{content:"";flex:1;height:1px;background:var(--line)}
.field{display:block;width:100%;min-height:44px;padding:10px 14px;border-radius:12px;border:1px solid var(--line);background:var(--surf);color:var(--ink);font-family:inherit;font-size:14px;outline:none;margin-bottom:10px}
.field:focus{border-color:var(--line-strong)}
.section-label{font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin:18px 0 8px}
.scopes{border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.scope-row{display:flex;align-items:flex-start;gap:12px;min-height:48px;padding:12px 2px;cursor:pointer;border-top:1px solid var(--line)}
.scope-row:first-child{border-top:0}
.scope-cb{appearance:none;-webkit-appearance:none;width:20px;height:20px;margin:2px 0 0;flex-shrink:0;border-radius:6px;border:1.5px solid var(--line-strong);background:transparent;display:grid;place-content:center;cursor:pointer;transition:background .15s,border-color .15s}
.scope-cb:checked{background:var(--ink);border-color:var(--ink)}
.scope-cb:checked::after{content:"";width:5px;height:9px;border:solid var(--btn-ink);border-width:0 2px 2px 0;transform:rotate(45deg) translate(-1px,-1px)}
.scope-cb:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.scope-body{min-width:0;flex:1}
.scope-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.scope-title{font-size:14px;font-weight:600;color:var(--ink);line-height:1.3}
.scope-id{font-size:11px;color:var(--muted);background:var(--surf);border:1px solid var(--line);border-radius:6px;padding:2px 6px;flex-shrink:0}
.scope-desc{font-size:12.5px;color:var(--muted);line-height:1.35;margin-top:2px}
.revoke-note{margin:14px 0 0;font-size:12px;color:var(--muted);text-align:center;line-height:1.4}
.actions{display:flex;flex-direction:column;gap:8px;margin-top:18px}
.btn{display:inline-flex;align-items:center;justify-content:center;width:100%;min-height:44px;padding:11px 18px;border-radius:999px;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer;text-decoration:none;border:1px solid transparent}
.btn-primary{background:var(--ink);color:var(--btn-ink)}
.btn-secondary{background:var(--surf);color:var(--ink);border-color:var(--line)}
.btn:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.status-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:500;margin-bottom:4px}
.status-badge.ok{background:var(--acc-bg);color:var(--acc)}
.status-badge.err{background:var(--err-bg);color:var(--err);border:1px solid var(--err-line)}`

type scopeOption struct {
	Value   string
	Title   string
	Desc    string
	Checked bool
}

var oauthScopeOptions = []scopeOption{
	{Value: "chat", Title: "Conversar", Desc: "Enviar mensagens e continuar conversas com o Vito.", Checked: true},
	{Value: "inspect:ai", Title: "Inspecionar IA", Desc: "Ler metadados e rastros dos turnos do assistente.", Checked: true},
	{Value: "read", Title: "Leitura segura", Desc: "Consultar agenda, tarefas, finanças e memória.", Checked: true},
	{Value: "write:reversible", Title: "Escrita reversível", Desc: "Criar e atualizar itens que podem ser desfeitos.", Checked: false},
	{Value: "confirm:explicit", Title: "Responder confirmações", Desc: "Aprovar ou recusar ações que exigem sua decisão.", Checked: false},
}

func renderOAuthStatusHTML(w http.ResponseWriter, status int, title, message string, isError bool) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	badgeClass := "ok"
	badgeLabel := "Conexão concluída"
	if isError {
		badgeClass = "err"
		badgeLabel = "Não foi possível autorizar"
	}
	body := fmt.Sprintf(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s — Vito</title><style>%s</style></head><body><main class="card"><div class="head"><div class="brand-row"><div class="mascot">%s</div><div><div class="brand-tag">Vito MCP</div><span class="status-badge %s">%s</span></div></div><div><h1>%s</h1><p class="sub">%s</p></div></div><div class="actions"><a class="btn btn-primary" href="/">Voltar para o Vito</a></div></main></body></html>`,
		html.EscapeString(title), vitoOAuthCSS, vitoMascotSVG, badgeClass, badgeLabel,
		html.EscapeString(title), html.EscapeString(message))
	_, _ = w.Write([]byte(body))
}

func renderConsentHTML(w http.ResponseWriter, baseURL, clientName, clientID, redirectURI, state, challenge, method, tokenParam, accessTokenParam string, authSvc *service.AuthService, errMsg string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	vitoToken := strings.TrimSpace(tokenParam)
	if vitoToken == "" {
		vitoToken = strings.TrimSpace(accessTokenParam)
	}
	signedInEmail := ""
	if vitoToken != "" && authSvc != nil {
		if claims, err := authSvc.ValidateToken(vitoToken); err == nil && claims != nil {
			signedInEmail = strings.TrimSpace(claims.Email)
			if signedInEmail == "" {
				signedInEmail = "Conta Vito conectada"
			}
		} else {
			vitoToken = ""
		}
	}

	selfParams := url.Values{
		"client_id":             {clientID},
		"redirect_uri":          {redirectURI},
		"state":                 {state},
		"code_challenge":        {challenge},
		"code_challenge_method": {method},
	}
	returnTo := baseURL + "/oauth/authorize?" + selfParams.Encode()
	googleStartURL := baseURL + "/api/v1/auth/google/start?mode=login&device_name=Vito+MCP&redirect_scheme=" + url.QueryEscape(returnTo)

	cancelSep := "?"
	if strings.Contains(redirectURI, "?") {
		cancelSep = "&"
	}
	cancelURL := redirectURI + cancelSep + "error=access_denied"
	if state != "" {
		cancelURL += "&state=" + url.QueryEscape(state)
	}

	errBlock := ""
	if errMsg != "" {
		errBlock = fmt.Sprintf(`<p class="alert" role="alert">%s</p>`, html.EscapeString(errMsg))
	}

	authBlock := ""
	if signedInEmail != "" {
		initial := "V"
		if runes := []rune(signedInEmail); len(runes) > 0 {
			initial = strings.ToUpper(string(runes[0]))
		}
		authBlock = fmt.Sprintf(`<input type="hidden" name="vito_token" value="%s"><div class="account"><div class="avatar" aria-hidden="true">%s</div><div class="acct-meta"><div class="acct-label">Conta conectada</div><div class="acct-email">%s</div></div><span class="dot" aria-label="Ativa"></span></div>`,
			html.EscapeString(vitoToken), html.EscapeString(initial), html.EscapeString(signedInEmail))
	} else {
		authBlock = fmt.Sprintf(`<a class="google-btn" href="%s">Entrar com Google</a>
<div class="divider">ou entre com e-mail e senha</div>
<input class="field" type="email" name="email" placeholder="E-mail da conta Vito" autocomplete="email" required>
<input class="field" type="password" name="password" placeholder="Senha" autocomplete="current-password" required>`, html.EscapeString(googleStartURL))
	}

	var scopesBuilder strings.Builder
	for _, sc := range oauthScopeOptions {
		checked := ""
		if sc.Checked {
			checked = " checked"
		}
		fmt.Fprintf(&scopesBuilder,
			`<label class="scope-row"><input class="scope-cb" type="checkbox" name="scope" value="%s"%s><span class="scope-body"><span class="scope-top"><span class="scope-title">%s</span><span class="scope-id mono">%s</span></span><span class="scope-desc">%s</span></span></label>`,
			html.EscapeString(sc.Value), checked, html.EscapeString(sc.Title), html.EscapeString(sc.Value), html.EscapeString(sc.Desc))
	}

	htmlBody := fmt.Sprintf(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Autorizar %s — Vito MCP</title><style>%s</style></head>
<body><form class="card" method="POST" action="/oauth/authorize">
<div class="head"><div class="brand-row"><div class="mascot">%s</div><div class="brand-tag">Vito MCP</div></div><div><h1>Autorizar %s</h1><p class="sub">Conecte sua conta Vito e escolha exatamente o que este agente pode acessar.</p></div></div>
%s
<input type="hidden" name="client_id" value="%s"><input type="hidden" name="redirect_uri" value="%s">
<input type="hidden" name="state" value="%s"><input type="hidden" name="code_challenge" value="%s"><input type="hidden" name="code_challenge_method" value="%s">
%s
<div class="section-label">Permissões solicitadas</div>
<div class="scopes">%s</div>
<p class="revoke-note">Revogue quando quiser em Você › Conexões</p>
<div class="actions"><button class="btn btn-primary" type="submit">Autorizar conexão</button><a class="btn btn-secondary" href="%s">Cancelar</a></div>
</form></body></html>`,
		html.EscapeString(clientName), vitoOAuthCSS, vitoMascotSVG, html.EscapeString(clientName),
		errBlock,
		html.EscapeString(clientID), html.EscapeString(redirectURI), html.EscapeString(state),
		html.EscapeString(challenge), html.EscapeString(method),
		authBlock, scopesBuilder.String(), html.EscapeString(cancelURL))
	_, _ = w.Write([]byte(htmlBody))
}

// compile-time helper check for service.AuthService signature compatibility
var _ = (*service.AuthService)(nil)
