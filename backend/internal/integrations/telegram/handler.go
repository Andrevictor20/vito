package telegram

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"github.com/go-chi/chi/v5"
)

// TelegramWebhookHandler expõe os endpoints de webhook inbound e registro do bot Telegram.
type TelegramWebhookHandler struct {
	svc *TelegramBotService
}

// NewTelegramWebhookHandler cria o handler HTTP do Telegram.
func NewTelegramWebhookHandler(svc *TelegramBotService) *TelegramWebhookHandler {
	return &TelegramWebhookHandler{svc: svc}
}

// RegisterPublicRoutes registra os endpoints públicos que recebem updates da Telegram Bot API.
func (h *TelegramWebhookHandler) RegisterPublicRoutes(r chi.Router) {
	r.Post("/integrations/telegram/webhook", h.handleWebhook)
	r.Post("/integrations/telegram/webhook/{userID}", h.handleWebhook)
}

// RegisterProtectedRoutes registra os endpoints autenticados de conexão, status e webhook.
func (h *TelegramWebhookHandler) RegisterProtectedRoutes(r chi.Router) {
	r.Post("/integrations/telegram/connect", h.handleConnect)
	r.Get("/integrations/telegram/status", h.handleStatus)
	r.Post("/integrations/telegram/webhook/register", h.handleRegisterWebhook)
}

func (h *TelegramWebhookHandler) handleWebhook(w http.ResponseWriter, r *http.Request) {
	if h.svc == nil {
		httpx.WriteJSONError(w, http.StatusServiceUnavailable, "serviço Telegram não configurado")
		return
	}
	var upd TelegramUpdate
	if err := json.NewDecoder(r.Body).Decode(&upd); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload Telegram inválido")
		return
	}

	userID := strings.TrimSpace(chi.URLParam(r, "userID"))
	secretHeader := strings.TrimSpace(r.Header.Get("X-Telegram-Bot-Api-Secret-Token"))
	if err := h.svc.HandleWebhookUpdate(r.Context(), userID, secretHeader, upd); err != nil {
		if errors.Is(err, ErrInvalidWebhookSecret) {
			httpx.WriteJSONError(w, http.StatusUnauthorized, err.Error())
			return
		}
		if errors.Is(err, ErrTelegramNotConfigured) {
			httpx.WriteJSONError(w, http.StatusNotFound, err.Error())
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *TelegramWebhookHandler) handleConnect(w http.ResponseWriter, r *http.Request) {
	if h.svc == nil {
		httpx.WriteJSONError(w, http.StatusServiceUnavailable, "serviço Telegram não configurado")
		return
	}
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var body struct {
		BotToken    string `json:"bot_token"`
		OwnerChatID string `json:"owner_chat_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.BotToken) == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "bot_token obrigatório")
		return
	}
	res, err := h.svc.ConnectBot(r.Context(), userID, strings.TrimSpace(body.BotToken), strings.TrimSpace(body.OwnerChatID))
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *TelegramWebhookHandler) handleStatus(w http.ResponseWriter, r *http.Request) {
	if h.svc == nil {
		httpx.WriteJSONError(w, http.StatusServiceUnavailable, "serviço Telegram não configurado")
		return
	}
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	res, err := h.svc.CheckStatus(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *TelegramWebhookHandler) handleRegisterWebhook(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var body struct {
		WebhookURL string `json:"webhook_url"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&body)
	}
	if err := h.svc.RegisterWebhook(r.Context(), userID, strings.TrimSpace(body.WebhookURL)); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"registered": true})
}
