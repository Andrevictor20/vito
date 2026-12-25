package whatsapp

import (
	"net/http"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// PurgeContextMessages apaga todo o histórico de conversa arquivado do WhatsApp.
func (h *WhatsAppHandler) PurgeContextMessages(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		httpx.WriteJSON(w, http.StatusUnauthorized, map[string]string{"error": "não autorizado"})
		return
	}
	if h.contextSvc == nil {
		httpx.WriteJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "contexto do WhatsApp indisponível"})
		return
	}

	if err := h.contextSvc.PurgeMessages(r.Context(), userID); err != nil {
		httpx.WriteJSON(w, http.StatusInternalServerError, map[string]string{"error": "falha ao limpar o histórico do WhatsApp"})
		return
	}

	// As cópias criptografadas do banco também continham as mensagens apagadas.
	invalidated := 0
	if h.backupMgr != nil {
		if n, err := h.backupMgr.InvalidateSnapshots(); err == nil {
			invalidated = n
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]interface{}{
		"message":             "Histórico do WhatsApp limpo com sucesso",
		"backups_invalidated": invalidated,
	})
}
