package gworkspace

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// WorkspaceHandler expõe status e desconexão do módulo Google Docs, Sheets & Drive.
type WorkspaceHandler struct {
	store *TokenStore
}

// NewWorkspaceHandler cria o handler HTTP de status/desconexão do módulo Workspace.
func NewWorkspaceHandler(store *TokenStore) *WorkspaceHandler {
	return &WorkspaceHandler{store: store}
}

// RegisterRoutes registra /integrations/workspace/* no grupo protegido.
func (h *WorkspaceHandler) RegisterRoutes(r chi.Router) {
	if h == nil || h.store == nil {
		return
	}
	r.Route("/integrations/workspace", func(wr chi.Router) {
		wr.Get("/status", h.GetStatus)
		wr.Delete("/disconnect", h.Disconnect)
	})
}

// GetStatus retorna se o módulo Google Workspace está conectado para o usuário.
func (h *WorkspaceHandler) GetStatus(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	st, err := h.store.GetStatus(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(st)
}

// Disconnect remove as credenciais do Google Workspace do usuário.
func (h *WorkspaceHandler) Disconnect(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	if err := h.store.Disconnect(r.Context(), userID); err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]string{"message": "Google Docs & Sheets desconectado com sucesso"})
}
