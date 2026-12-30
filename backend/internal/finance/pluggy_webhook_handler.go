package finance

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// FinanceSilentPushSender envia push silencioso ao celular do usuário (100% Zero IP Leak).
type FinanceSilentPushSender interface {
	SendPushToUser(userID, title, body, priority string, data map[string]interface{}) (int, error)
}

// PluggyWebhookStore persiste segredo e preferências de webhook BYOK por usuário.
type PluggyWebhookStore interface {
	GetOrCreateWebhookConfig(ctx context.Context, userID string) (*domain.FinanceWebhookConfig, error)
	UpdateWebhookConfig(ctx context.Context, userID string, enabled bool, pluggyWebhookID string) (*domain.FinanceWebhookConfig, error)
	RotateWebhookSecret(ctx context.Context, userID string) (*domain.FinanceWebhookConfig, error)
	FindWebhookConfigBySecret(ctx context.Context, secret string) (*domain.FinanceWebhookConfig, error)
	TouchWebhookTriggered(ctx context.Context, userID string, at time.Time) error
}

// PluggyWebhookHandler recebe webhooks inbound da Pluggy e dispara Silent Push para Edge-Sync no celular.
type PluggyWebhookHandler struct {
	repo          FinanceRepository
	store         PluggyWebhookStore
	pushSender    FinanceSilentPushSender
	webhookSecret string
	publicBaseURL string
	onEvent       func(ctx context.Context, userID, eventName, itemID string, raw domain.PluggyWebhookEvent)
}

// SetOnEvent registra um callback leve disparado após a persistência de eventos válidos da Pluggy.
func (h *PluggyWebhookHandler) SetOnEvent(fn func(ctx context.Context, userID, eventName, itemID string, raw domain.PluggyWebhookEvent)) {
	if h == nil {
		return
	}
	h.onEvent = fn
}

// NewPluggyWebhookHandler instancia o handler de webhooks da Pluggy.
func NewPluggyWebhookHandler(repo FinanceRepository, pushSender FinanceSilentPushSender, webhookSecret, publicBaseURL string) *PluggyWebhookHandler {
	store, _ := repo.(PluggyWebhookStore)
	return &PluggyWebhookHandler{
		repo:          repo,
		store:         store,
		pushSender:    pushSender,
		webhookSecret: strings.TrimSpace(webhookSecret),
		publicBaseURL: strings.TrimRight(strings.TrimSpace(publicBaseURL), "/"),
	}
}

// HandleWebhook processa eventos Pluggy (item/updated, transactions/created, etc.) de forma fail-closed e isolada por usuário.
func (h *PluggyWebhookHandler) HandleWebhook(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	provided := strings.TrimSpace(r.Header.Get("X-Pluggy-Webhook-Secret"))
	if provided == "" {
		provided = strings.TrimSpace(r.URL.Query().Get("secret"))
	}
	if provided == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "segredo de webhook obrigatório")
		return
	}

	authorized := false
	ownerUserID := ""
	if h.store != nil {
		if cfg, err := h.store.FindWebhookConfigBySecret(ctx, provided); err == nil && cfg != nil {
			if subtle.ConstantTimeCompare([]byte(provided), []byte(cfg.WebhookSecret)) == 1 {
				authorized = true
				ownerUserID = cfg.UserID
			}
		}
	}
	if !authorized && h.webhookSecret != "" && subtle.ConstantTimeCompare([]byte(provided), []byte(h.webhookSecret)) == 1 {
		authorized = true
	}
	if !authorized {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "segredo de webhook inválido")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 128*1024)
	var ev domain.PluggyWebhookEvent
	if err := json.NewDecoder(r.Body).Decode(&ev); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload de webhook inválido")
		return
	}

	evName := strings.TrimSpace(ev.Event)
	itemID := strings.TrimSpace(ev.ItemID)
	if evName == "" || itemID == "" {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"received": true, "ignored": true})
		return
	}

	conn, err := h.repo.FindConnectionByPluggyItemID(ctx, itemID)
	if err != nil || conn == nil || (ownerUserID != "" && conn.UserID != ownerUserID) {
		// Idempotente, isolado por usuário e sem enumerar itens existentes
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"received": true, "matched": false})
		return
	}

	now := time.Now().UTC()
	if h.store != nil && ownerUserID != "" {
		_ = h.store.TouchWebhookTriggered(ctx, ownerUserID, now)
	}
	upd := domain.FinanceConnectionStatusUpdate{
		Status:                conn.Status,
		PluggyExecutionStatus: evName,
		LastAttemptAt:         &now,
		LastWebhookAt:         &now,
	}

	switch strings.ToLower(evName) {
	case "item/updated", "item/created", "item/login_succeeded", "transactions/created", "transactions/updated", "transactions/deleted":
		upd.Status = domain.ConnectionStatusUpdated
		upd.ResetFailures = true
		upd.PluggyLastUpdatedAt = &now
	case "item/waiting_user_input":
		upd.Status = domain.ConnectionStatusWaitingInput
		upd.LastErrorCode = ev.ErrorCode
		upd.LastErrorMessage = ev.ErrorMessage
	case "item/error":
		upd.Status = domain.ConnectionStatusLoginError
		upd.LastErrorCode = ev.ErrorCode
		upd.LastErrorMessage = ev.ErrorMessage
	}

	_ = h.repo.UpdateConnectionStatus(ctx, conn.UserID, conn.ID, upd)
	if h.onEvent != nil {
		h.onEvent(ctx, conn.UserID, evName, itemID, ev)
	}

	dispatched := 0
	if h.pushSender != nil {
		data := map[string]interface{}{
			"type":    "finance_pluggy_sync",
			"silent":  true,
			"item_id": itemID,
			"event":   evName,
		}
		if n, pushErr := h.pushSender.SendPushToUser(conn.UserID, "", "", "silent", data); pushErr == nil {
			dispatched = n
		}
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"received":        true,
		"matched":         true,
		"push_dispatched": dispatched,
	})
}

func (h *PluggyWebhookHandler) buildConfigPayload(cfg *domain.FinanceWebhookConfig) map[string]any {
	base := h.publicBaseURL
	if base == "" {
		base = "https://vito.rasppi.cloud"
	}
	baseWebhookURL := base + "/api/v1/webhooks/pluggy"
	webhookURL := baseWebhookURL
	secret := ""
	enabled := false
	pluggyWebhookID := ""
	var lastTriggeredAt *time.Time
	if cfg != nil {
		secret = cfg.WebhookSecret
		enabled = cfg.Enabled
		pluggyWebhookID = cfg.PluggyWebhookID
		lastTriggeredAt = cfg.LastTriggeredAt
		if secret != "" {
			webhookURL = baseWebhookURL + "?secret=" + secret
		}
	}
	healthStatus := "disabled"
	if enabled {
		if pluggyWebhookID != "" {
			healthStatus = "active"
		} else {
			healthStatus = "manual_pending"
		}
	}
	return map[string]any{
		"enabled":           enabled,
		"health_status":     healthStatus,
		"webhook_url":       webhookURL,
		"base_webhook_url":  baseWebhookURL,
		"secret":            secret,
		"secret_required":   true,
		"header_name":       "X-Pluggy-Webhook-Secret",
		"pluggy_webhook_id": pluggyWebhookID,
		"last_triggered_at": lastTriggeredAt,
		"recommended_events": []string{
			"item/updated",
			"item/error",
			"item/waiting_user_input",
			"transactions/created",
			"transactions/updated",
		},
	}
}

// GetWebhookConfig retorna a URL e o segredo BYOK exclusivo do usuário para o webhook da Pluggy.
func (h *PluggyWebhookHandler) GetWebhookConfig(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	if h.store == nil {
		httpx.WriteJSONError(w, http.StatusServiceUnavailable, "armazenamento de webhook indisponível")
		return
	}
	cfg, err := h.store.GetOrCreateWebhookConfig(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao carregar configuração do webhook")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, h.buildConfigPayload(cfg))
}

// UpdateWebhookConfig ativa/desativa o webhook BYOK do usuário e salva o ID registrado na Pluggy.
func (h *PluggyWebhookHandler) UpdateWebhookConfig(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	if h.store == nil {
		httpx.WriteJSONError(w, http.StatusServiceUnavailable, "armazenamento de webhook indisponível")
		return
	}
	var body struct {
		Enabled         bool   `json:"enabled"`
		PluggyWebhookID string `json:"pluggy_webhook_id"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16*1024)).Decode(&body); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	cfg, err := h.store.UpdateWebhookConfig(r.Context(), userID, body.Enabled, body.PluggyWebhookID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao atualizar configuração do webhook")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, h.buildConfigPayload(cfg))
}

// RotateWebhookSecret gera um novo segredo por usuário e invalida o segredo anterior.
func (h *PluggyWebhookHandler) RotateWebhookSecret(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	if h.store == nil {
		httpx.WriteJSONError(w, http.StatusServiceUnavailable, "armazenamento de webhook indisponível")
		return
	}
	cfg, err := h.store.RotateWebhookSecret(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao renovar segredo do webhook")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, h.buildConfigPayload(cfg))
}

// TestWebhook dispara um silent push de teste fim-a-fim para validar o ciclo de tempo real no aparelho.
func (h *PluggyWebhookHandler) TestWebhook(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	if h.store == nil {
		httpx.WriteJSONError(w, http.StatusServiceUnavailable, "armazenamento de webhook indisponível")
		return
	}
	cfg, err := h.store.GetOrCreateWebhookConfig(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao carregar configuração do webhook")
		return
	}
	payload := h.buildConfigPayload(cfg)
	dispatched := 0
	if h.pushSender != nil {
		data := map[string]interface{}{
			"type":   "finance_pluggy_sync",
			"silent": true,
			"event":  "webhook/test",
			"test":   true,
		}
		if n, pushErr := h.pushSender.SendPushToUser(userID, "", "", "silent", data); pushErr == nil {
			dispatched = n
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"ok":              true,
		"webhook_url":     payload["webhook_url"],
		"enabled":         cfg.Enabled,
		"health_status":   payload["health_status"],
		"push_dispatched": dispatched,
		"tested_at":       time.Now().UTC().Format(time.RFC3339),
	})
}
