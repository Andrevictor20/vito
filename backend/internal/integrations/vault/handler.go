package vault

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"github.com/go-chi/chi/v5"
)

// IntegrationsVaultHandler expõe os endpoints genéricos do cofre de integrações e servidores MCP.
type IntegrationsVaultHandler struct {
	svc *VaultService
}

// NewIntegrationsVaultHandler cria o handler HTTP do cofre.
func NewIntegrationsVaultHandler(svc *VaultService) *IntegrationsVaultHandler {
	return &IntegrationsVaultHandler{svc: svc}
}

// RegisterRoutes registra os endpoints sob um router autenticado (JWT).
func (h *IntegrationsVaultHandler) RegisterRoutes(r chi.Router) {
	r.Get("/integrations/providers", h.listProviders)
	r.Get("/integrations/accounts", h.listAccounts)
	r.Post("/integrations/accounts", h.saveAccount)
	r.Delete("/integrations/accounts/{id}", h.deleteAccount)
	r.Post("/integrations/accounts/{id}/test", h.testAccount)
	r.Get("/integrations/oauth/{provider}/start", h.startOAuth)
	r.Get("/integrations/oauth/{provider}/callback", h.callbackOAuth)
	r.Get("/integrations/mcp-servers", h.listMCPServers)
	r.Post("/integrations/mcp-servers", h.registerMCPServer)
	r.Delete("/integrations/mcp-servers/{id}", h.deleteMCPServer)
}

func (h *IntegrationsVaultHandler) listProviders(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	providers, err := h.svc.ListProvidersWithStatus(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"providers": providers})
}

func (h *IntegrationsVaultHandler) listAccounts(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	accounts, err := h.svc.ListAccounts(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if accounts == nil {
		accounts = []AccountRecord{}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"accounts": accounts})
}

func (h *IntegrationsVaultHandler) saveAccount(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var in SaveSecretAccountInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload JSON inválido")
		return
	}
	acc, err := h.svc.SaveSecretAccount(r.Context(), userID, in)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"account": acc})
}

func (h *IntegrationsVaultHandler) deleteAccount(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	id := chi.URLParam(r, "id")
	if err := h.svc.DeleteAccount(r.Context(), id, userID); err != nil {
		if errors.Is(err, ErrAccountNotFound) {
			httpx.WriteJSONError(w, http.StatusNotFound, err.Error())
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

func (h *IntegrationsVaultHandler) testAccount(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	id := chi.URLParam(r, "id")
	status, err := h.svc.TestAccountHealth(r.Context(), id, userID)
	if err != nil {
		if errors.Is(err, ErrAccountNotFound) {
			httpx.WriteJSONError(w, http.StatusNotFound, err.Error())
			return
		}
		httpx.WriteJSON(w, http.StatusBadRequest, map[string]any{"status": status, "error": err.Error()})
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": status})
}

func (h *IntegrationsVaultHandler) startOAuth(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	provider := chi.URLParam(r, "provider")
	redirectURI := r.URL.Query().Get("redirect_uri")
	authURL, err := h.svc.StartOAuth(r.Context(), userID, provider, redirectURI)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"url": authURL})
}

func (h *IntegrationsVaultHandler) callbackOAuth(w http.ResponseWriter, r *http.Request) {
	state := r.URL.Query().Get("state")
	code := r.URL.Query().Get("code")
	acc, err := h.svc.CompleteOAuth(r.Context(), state, code)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"connected": true, "account": acc})
}

func (h *IntegrationsVaultHandler) listMCPServers(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	servers, err := h.svc.ListMCPServers(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if servers == nil {
		servers = []MCPServerRecord{}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"servers": servers})
}

func (h *IntegrationsVaultHandler) registerMCPServer(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var in RegisterMCPServerInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload JSON inválido")
		return
	}
	srv, err := h.svc.RegisterMCPServer(r.Context(), userID, in)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"server": srv})
}

func (h *IntegrationsVaultHandler) deleteMCPServer(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	id := chi.URLParam(r, "id")
	if err := h.svc.DeleteMCPServer(r.Context(), id, userID); err != nil {
		if errors.Is(err, ErrMCPServerNotFound) {
			httpx.WriteJSONError(w, http.StatusNotFound, err.Error())
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"deleted": true})
}
