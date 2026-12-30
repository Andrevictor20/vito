package composio

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
)

const stateValidity = 15 * time.Minute

// TriggerWebhookEvent representa um evento normalizado recebido via webhook do Composio.
type TriggerWebhookEvent struct {
	Type     string         `json:"type"`
	Metadata map[string]any `json:"metadata"`
	Data     map[string]any `json:"data"`
}

// ConnectedAccountSummary resume uma conta conectada individual de um toolkit (suporte multi-conta).
type ConnectedAccountSummary struct {
	ID           string `json:"id"`
	Alias        string `json:"alias,omitempty"`
	Email        string `json:"email,omitempty"`
	AccountLabel string `json:"account_label,omitempty"`
	Status       string `json:"status"`
}

// CatalogItem combina os metadados curados com o status real do usuário e o logo em cache.
type CatalogItem struct {
	CuratedToolkit
	Logo               string                    `json:"logo,omitempty"`
	Connected          bool                      `json:"connected"`
	ConnectedAccountID string                    `json:"connected_account_id,omitempty"`
	AccountCount       int                       `json:"account_count"`
	Accounts           []ConnectedAccountSummary `json:"accounts,omitempty"`
}

type oauthStatePayload struct {
	UserID string `json:"uid"`
	Slug   string `json:"slug"`
	Exp    int64  `json:"exp"`
}

// Handler expõe as rotas públicas e protegidas da integração Composio.
type Handler struct {
	client        *Client
	publicBaseURL string
	signingSecret string
	webhookSecret string
	onTrigger     func(ctx context.Context, evt TriggerWebhookEvent)
}

// NewHandler cria o handler HTTP do Composio.
func NewHandler(
	client *Client,
	publicBaseURL string,
	signingSecret string,
	webhookSecret string,
	onTrigger func(ctx context.Context, evt TriggerWebhookEvent),
) *Handler {
	return &Handler{
		client:        client,
		publicBaseURL: strings.TrimRight(strings.TrimSpace(publicBaseURL), "/"),
		signingSecret: strings.TrimSpace(signingSecret),
		webhookSecret: strings.TrimSpace(webhookSecret),
		onTrigger:     onTrigger,
	}
}

// SetOnTrigger define (ou substitui) o callback invocado ao receber eventos de webhook do Composio.
func (h *Handler) SetOnTrigger(fn func(ctx context.Context, evt TriggerWebhookEvent)) {
	if h == nil {
		return
	}
	h.onTrigger = fn
}

// RegisterPublicRoutes registra callback OAuth e webhook de triggers (sob /api/v1).
func (h *Handler) RegisterPublicRoutes(r chi.Router) {
	r.Get("/integrations/composio/callback", h.HandleCallback)
	r.Post("/webhooks/composio", h.HandleWebhook)
}

// RegisterProtectedRoutes registra catálogo, connect link e disconnect (sob JWT).
func (h *Handler) RegisterProtectedRoutes(r chi.Router) {
	r.Get("/integrations/composio/catalog", h.HandleCatalog)
	r.Post("/integrations/composio/connect", h.HandleConnect)
	r.Delete("/integrations/composio/accounts/{accountID}", h.HandleDisconnect)
}

func (h *Handler) signState(userID, slug string) (string, error) {
	if h.signingSecret == "" {
		return "", fmt.Errorf("segredo de assinatura OAuth não configurado")
	}
	payload := oauthStatePayload{
		UserID: userID,
		Slug:   slug,
		Exp:    time.Now().UTC().Add(stateValidity).Unix(),
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	encoded := base64.RawURLEncoding.EncodeToString(raw)
	mac := hmac.New(sha256.New, []byte(h.signingSecret))
	mac.Write([]byte(encoded))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return encoded + "." + sig, nil
}

func (h *Handler) verifyState(token string) (*oauthStatePayload, error) {
	if h.signingSecret == "" {
		return nil, fmt.Errorf("segredo de assinatura OAuth não configurado")
	}
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return nil, fmt.Errorf("state inválido")
	}
	mac := hmac.New(sha256.New, []byte(h.signingSecret))
	mac.Write([]byte(parts[0]))
	expected := mac.Sum(nil)
	got, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil || !hmac.Equal(expected, got) {
		return nil, fmt.Errorf("assinatura do state inválida")
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return nil, fmt.Errorf("payload do state inválido")
	}
	var payload oauthStatePayload
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, fmt.Errorf("state malformado")
	}
	if payload.UserID == "" || payload.Slug == "" || time.Now().UTC().Unix() > payload.Exp {
		return nil, fmt.Errorf("state expirado")
	}
	return &payload, nil
}

func (h *Handler) callbackURL(state string) string {
	base := h.publicBaseURL
	if base == "" {
		base = "https://vito.rasppi.cloud"
	}
	return base + "/api/v1/integrations/composio/callback?state=" + url.QueryEscape(state)
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func (h *Handler) HandleCatalog(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(userID) == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "não autenticado"})
		return
	}

	configured := h.client != nil && h.client.IsConfigured()
	activeBySlug := make(map[string][]ConnectedAccountSummary)
	logos := map[string]string{}

	if configured {
		accounts, err := h.client.ListConnectedAccounts(r.Context(), userID)
		if err != nil {
			log.Printf("⚠️ [Composio] Falha ao listar contas de %s: %v", userID, err)
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "falha ao consultar contas conectadas no Composio"})
			return
		}
		for _, acc := range accounts {
			if acc.ToolkitSlug != "" && strings.EqualFold(acc.Status, "ACTIVE") {
				activeBySlug[acc.ToolkitSlug] = append(activeBySlug[acc.ToolkitSlug], ConnectedAccountSummary{
					ID:           acc.ID,
					Alias:        acc.Alias,
					Email:        acc.Email,
					AccountLabel: acc.AccountLabel,
					Status:       acc.Status,
				})
			}
		}
		logos = h.client.GetToolkitLogos(r.Context())
	}

	items := make([]CatalogItem, 0, len(CuratedCatalog))
	for _, tk := range CuratedCatalog {
		slugLower := strings.ToLower(tk.Slug)
		accs := activeBySlug[slugLower]
		primaryID := ""
		if len(accs) > 0 {
			primaryID = accs[0].ID
		}
		logo := logos[slugLower]
		if logo == "" {
			logo = "https://logos.composio.dev/api/" + slugLower
		}
		items = append(items, CatalogItem{
			CuratedToolkit:     tk,
			Logo:               logo,
			Connected:          len(accs) > 0,
			ConnectedAccountID: primaryID,
			AccountCount:       len(accs),
			Accounts:           accs,
		})
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"configured": configured,
		"categories": CuratedCategories,
		"items":      items,
	})
}

func (h *Handler) HandleConnect(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(userID) == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "não autenticado"})
		return
	}
	if h.client == nil || !h.client.IsConfigured() {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Composio não configurado no servidor"})
		return
	}

	var req struct {
		Slug  string `json:"slug"`
		Alias string `json:"alias,omitempty"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "payload inválido"})
		return
	}
	tk, found := FindCuratedToolkit(req.Slug)
	if !found {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "integração não permitida no catálogo do Vito"})
		return
	}
	state, err := h.signState(userID, tk.Slug)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "falha ao preparar autenticação"})
		return
	}
	link, err := h.client.CreateConnectLink(r.Context(), tk.AuthConfigID, userID, h.callbackURL(state), req.Alias)
	if err != nil {
		log.Printf("⚠️ [Composio] Falha ao criar link para %s (%s): %v", tk.Slug, userID, err)
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "falha ao gerar link de conexão no Composio"})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"slug":                 tk.Slug,
		"redirect_url":         link.RedirectURL,
		"connected_account_id": link.ConnectedAccountID,
		"expires_at":           link.ExpiresAt,
	})
}

func (h *Handler) HandleDisconnect(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(userID) == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "não autenticado"})
		return
	}
	if h.client == nil || !h.client.IsConfigured() {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Composio não configurado no servidor"})
		return
	}
	accountID := strings.TrimSpace(chi.URLParam(r, "accountID"))
	if accountID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "accountID obrigatório"})
		return
	}
	acc, err := h.client.GetConnectedAccount(r.Context(), accountID)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "conta conectada não encontrada"})
		return
	}
	if acc.UserID != userID {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "esta conta pertence a outro usuário"})
		return
	}
	if err := h.client.DisconnectAccount(r.Context(), accountID); err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "falha ao desconectar conta no Composio"})
		return
	}
	h.client.InvalidateConnectedAccounts(userID)
	writeJSON(w, http.StatusOK, map[string]any{"disconnected": true, "connected_account_id": accountID})
}

func (h *Handler) HandleCallback(w http.ResponseWriter, r *http.Request) {
	stateToken := strings.TrimSpace(r.URL.Query().Get("state"))
	state, err := h.verifyState(stateToken)
	if err != nil {
		h.renderCallbackHTML(w, http.StatusBadRequest, "Link inválido ou expirado", "Tente iniciar a conexão novamente dentro do Vito.")
		return
	}
	statusParam := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("status")))
	accountID := strings.TrimSpace(r.URL.Query().Get("connected_account_id"))
	if statusParam == "failed" || accountID == "" {
		h.renderCallbackHTML(w, http.StatusBadRequest, "Conexão não concluída", "A autorização não foi finalizada. Você pode fechar esta janela e tentar novamente no Vito.")
		return
	}
	if h.client == nil || !h.client.IsConfigured() {
		h.renderCallbackHTML(w, http.StatusServiceUnavailable, "Composio indisponível", "O servidor ainda não está configurado para validar esta conexão.")
		return
	}
	acc, err := h.client.GetConnectedAccount(r.Context(), accountID)
	if err != nil {
		h.renderCallbackHTML(w, http.StatusBadGateway, "Não foi possível confirmar a conta", "Tente atualizar a tela de Integrações no Vito em alguns segundos.")
		return
	}
	if acc.UserID != state.UserID {
		h.renderCallbackHTML(w, http.StatusForbidden, "Conta não corresponde à sessão", "Por segurança, esta conexão foi recusada.")
		return
	}
	if !strings.EqualFold(acc.Status, "ACTIVE") {
		h.renderCallbackHTML(w, http.StatusOK, "Conexão pendente", "Status atual: "+acc.Status+". Volte ao Vito e atualize a tela de Integrações.")
		return
	}
	h.client.InvalidateConnectedAccounts(state.UserID)
	title := state.Slug
	if tk, ok := FindCuratedToolkit(state.Slug); ok {
		title = tk.DisplayName
	}
	h.renderCallbackHTML(w, http.StatusOK, title+" conectado!", "Sua conta foi vinculada com segurança. Você já pode fechar esta aba e voltar ao Vito.")
}

func (h *Handler) renderCallbackHTML(w http.ResponseWriter, status int, title, message string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	body := fmt.Sprintf(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title><style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px}.card{background:#1e293b;border-radius:16px;padding:32px;max-width:420px;text-align:center;box-shadow:0 12px 32px rgba(0,0,0,.35)}h1{font-size:22px;margin:0 0 12px}p{color:#cbd5e1;line-height:1.5;margin:0 0 24px}</style></head><body><div class="card"><h1>%s</h1><p>%s</p></div></body></html>`,
		html.EscapeString(title), html.EscapeString(title), html.EscapeString(message))
	_, _ = io.WriteString(w, body)
}

func (h *Handler) HandleWebhook(w http.ResponseWriter, r *http.Request) {
	raw, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "falha ao ler body"})
		return
	}
	if h.webhookSecret != "" {
		sigHeader := strings.TrimSpace(r.Header.Get("webhook-signature"))
		msgID := strings.TrimSpace(r.Header.Get("webhook-id"))
		ts := strings.TrimSpace(r.Header.Get("webhook-timestamp"))
		if !verifyWebhookSignature(h.webhookSecret, msgID, ts, raw, sigHeader) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "assinatura do webhook inválida"})
			return
		}
	}
	var evt TriggerWebhookEvent
	if err := json.Unmarshal(raw, &evt); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON de webhook inválido"})
		return
	}
	log.Printf("🔔 [Composio Webhook] type=%s", evt.Type)
	if h.client != nil && strings.HasPrefix(strings.ToLower(evt.Type), "connected_account.") {
		uid := ""
		if v, ok := evt.Data["user_id"].(string); ok {
			uid = strings.TrimSpace(v)
		}
		if uid == "" {
			if v, ok := evt.Metadata["user_id"].(string); ok {
				uid = strings.TrimSpace(v)
			}
		}
		h.client.InvalidateConnectedAccounts(uid)
	}
	if h.onTrigger != nil {
		h.onTrigger(r.Context(), evt)
	}
	writeJSON(w, http.StatusOK, map[string]any{"received": true})
}

func verifyWebhookSignature(secret, msgID, timestamp string, body []byte, sigHeader string) bool {
	if sigHeader == "" {
		return false
	}
	keyBytes := []byte(secret)
	if strings.HasPrefix(secret, "whsec_") {
		if decoded, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(secret, "whsec_")); err == nil {
			keyBytes = decoded
		}
	}
	signedPayload := body
	if msgID != "" && timestamp != "" {
		signedPayload = append([]byte(msgID+"."+timestamp+"."), body...)
	}
	mac := hmac.New(sha256.New, keyBytes)
	mac.Write(signedPayload)
	expected := mac.Sum(nil)
	expectedB64 := base64.StdEncoding.EncodeToString(expected)
	expectedHex := hex.EncodeToString(expected)

	for _, part := range strings.Fields(sigHeader) {
		candidate := part
		if strings.HasPrefix(candidate, "v1,") {
			candidate = strings.TrimPrefix(candidate, "v1,")
		} else if strings.HasPrefix(candidate, "sha256=") {
			candidate = strings.TrimPrefix(candidate, "sha256=")
		}
		if hmac.Equal([]byte(candidate), []byte(expectedB64)) || hmac.Equal([]byte(strings.ToLower(candidate)), []byte(expectedHex)) {
			return true
		}
	}
	return false
}
