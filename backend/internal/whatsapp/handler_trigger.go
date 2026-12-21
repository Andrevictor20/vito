package whatsapp

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

func defaultTriggerAlias(alias string) string {
	if strings.TrimSpace(alias) == "" {
		return "vito"
	}
	return strings.TrimSpace(alias)
}

type triggerSettingsInput struct {
	Alias string `json:"trigger_alias"`
}

// GetTriggerSettings retorna o @alias configurado pelo usuário para chamar o Vito no WhatsApp.
func (h *WhatsAppHandler) GetTriggerSettings(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		httpx.WriteJSON(w, http.StatusUnauthorized, map[string]string{"error": "não autorizado"})
		return
	}
	status, err := h.waSvc.GetStatus(r.Context(), userID)
	if err != nil {
		if err == domain.ErrWhatsAppIntegrationNotFound {
			httpx.WriteJSON(w, http.StatusOK, map[string]interface{}{
				"trigger_alias": "vito",
				"fallback":      "vito",
			})
			return
		}
		httpx.WriteJSON(w, http.StatusInternalServerError, map[string]string{"error": "falha ao buscar alias do whatsapp"})
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]interface{}{
		"trigger_alias": defaultTriggerAlias(status.TriggerAlias),
		"fallback":      "vito",
	})
}

// UpdateTriggerSettings atualiza o @alias de chamamento do Vito no WhatsApp mantendo @vito como fallback.
func (h *WhatsAppHandler) UpdateTriggerSettings(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		httpx.WriteJSON(w, http.StatusUnauthorized, map[string]string{"error": "não autorizado"})
		return
	}
	var input triggerSettingsInput
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		httpx.WriteJSON(w, http.StatusBadRequest, map[string]string{"error": "payload JSON inválido"})
		return
	}
	normalized, err := domain.NormalizeWhatsAppTriggerAlias(input.Alias)
	if err != nil {
		httpx.WriteJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if h.waSvc == nil || h.waSvc.repo == nil {
		httpx.WriteJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "serviço de WhatsApp indisponível"})
		return
	}
	if err := h.waSvc.repo.UpdateTriggerAlias(r.Context(), userID, normalized); err != nil {
		httpx.WriteJSON(w, http.StatusInternalServerError, map[string]string{"error": "falha ao atualizar alias do whatsapp"})
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]interface{}{
		"trigger_alias": normalized,
		"fallback":      "vito",
	})
}
