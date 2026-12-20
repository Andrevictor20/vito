package sandbox

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// ArtifactHandler expõe rotas públicas (/artifacts/{token}) e autenticadas (/api/v1/artifacts).
type ArtifactHandler struct {
	store *ArtifactStore
}

// NewArtifactHandler cria o handler HTTP de artefatos persistentes.
func NewArtifactHandler(store *ArtifactStore) *ArtifactHandler {
	return &ArtifactHandler{store: store}
}

// RegisterPublicRoutes registra a visualização pública do artefato via token.
func (h *ArtifactHandler) RegisterPublicRoutes(r chi.Router) {
	r.Get("/artifacts/{token}", h.HandlePublicView)
}

// RegisterProtectedRoutes registra listagem, leitura e exclusão de artefatos do usuário.
func (h *ArtifactHandler) RegisterProtectedRoutes(r chi.Router) {
	r.Get("/artifacts", h.HandleList)
	r.Get("/artifacts/{id}", h.HandleGet)
	r.Delete("/artifacts/{id}", h.HandleDelete)
}

// HandlePublicView renderiza o HTML completo do artefato em qualquer navegador/dispositivo.
func (h *ArtifactHandler) HandlePublicView(w http.ResponseWriter, r *http.Request) {
	if h.store == nil {
		http.Error(w, "artefatos indisponíveis", http.StatusServiceUnavailable)
		return
	}
	token := strings.TrimSpace(chi.URLParam(r, "token"))
	if token == "" {
		http.NotFound(w, r)
		return
	}
	art, err := h.store.GetByShareToken(r.Context(), token)
	if err != nil {
		http.Error(w, "falha ao carregar artefato", http.StatusInternalServerError)
		return
	}
	if art == nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "frame-ancestors 'self'")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(RenderPublicHTML(art)))
}

// HandleList retorna todos os artefatos salvos do usuário autenticado.
func (h *ArtifactHandler) HandleList(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(userID) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	items, err := h.store.ListByUser(r.Context(), userID, 50)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao listar artefatos")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"items": items})
}

// HandleGet retorna um artefato específico do usuário autenticado.
func (h *ArtifactHandler) HandleGet(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(userID) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	art, err := h.store.GetByID(r.Context(), id, userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao buscar artefato")
		return
	}
	if art == nil {
		httpx.WriteJSONError(w, http.StatusNotFound, "artefato não encontrado")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(art)
}

// HandleDelete remove um artefato do usuário autenticado.
func (h *ArtifactHandler) HandleDelete(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(userID) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if err := h.store.Delete(r.Context(), id, userID); err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao remover artefato")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
