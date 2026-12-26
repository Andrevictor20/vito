package network

import (
	"encoding/json"
	"errors"
	"html"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// Handler expõe as rotas REST da Rede Vito (/api/v1/network/*) e a página pública /@{handle}.
type Handler struct {
	store *Store
}

// NewHandler cria o handler HTTP da Rede Vito.
func NewHandler(store *Store) *Handler {
	return &Handler{store: store}
}

// RegisterPublicRoutes registra vito.app/@{handle} e o JSON público.
func (h *Handler) RegisterPublicRoutes(r chi.Router) {
	r.Get("/@{handle}", h.HandlePublicPage)
	r.Get("/api/v1/network/public/{handle}", h.HandlePublicJSON)
}

// RegisterProtectedRoutes registra os endpoints autenticados da Rede Vito.
func (h *Handler) RegisterProtectedRoutes(r chi.Router) {
	searchLimiter := middleware.NewRateLimiter(20, 1*time.Minute)
	r.Route("/network", func(nr chi.Router) {
		nr.Get("/profile", h.HandleGetProfile)
		nr.Put("/profile", h.HandleUpdateProfile)
		nr.With(searchLimiter).Get("/search", h.HandleSearch)
		nr.Get("/connections", h.HandleListConnections)
		nr.Post("/connections/request", h.HandleRequestConnection)
		nr.Post("/connections/{id}/respond", h.HandleRespondConnection)
		nr.Patch("/connections/{id}/tier", h.HandleUpdateTier)
		nr.Delete("/connections/{id}", h.HandleRemoveConnection)
		nr.Post("/invites", h.HandleCreateInvite)
		nr.Post("/invites/accept", h.HandleAcceptInvite)
		nr.Post("/contacts/match", h.HandleMatchContacts)
	})
}

func (h *Handler) requireUser(w http.ResponseWriter, r *http.Request) (string, bool) {
	uid, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(uid) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return "", false
	}
	return uid, true
}

func (h *Handler) HandleGetProfile(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	p, err := h.store.EnsureProfile(r.Context(), uid, "", "", "")
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, p)
}

type updateProfileReq struct {
	Handle               string `json:"handle"`
	DisplayName          string `json:"display_name"`
	DiscoverableBy       string `json:"discoverable_by"`
	PublicBookingEnabled *bool  `json:"public_booking_enabled"`
}

func (h *Handler) HandleUpdateProfile(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req updateProfileReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	p, err := h.store.UpdateProfile(r.Context(), uid, req.Handle, req.DisplayName, req.DiscoverableBy, req.PublicBookingEnabled)
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrHandleTaken) {
			code = http.StatusConflict
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (h *Handler) HandleSearch(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	q := NormalizeHandle(r.URL.Query().Get("handle"))
	if q == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "parâmetro handle obrigatório")
		return
	}
	p, err := h.store.GetProfileByHandle(r.Context(), q)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if p == nil || p.UserID == uid || p.DiscoverableBy == DiscoverLinkOnly {
		writeJSON(w, http.StatusOK, map[string]any{"found": false})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"found": true,
		"profile": PublicProfileView{
			Handle:               p.HandleNormalized,
			DisplayName:          p.DisplayName,
			AvatarURL:            p.AvatarURL,
			PublicBookingEnabled: p.PublicBookingEnabled,
		},
	})
}

func (h *Handler) HandleListConnections(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	items, err := h.store.ListConnections(r.Context(), uid)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"connections": items})
}

type connRequestPayload struct {
	Handle string `json:"handle"`
	UserID string `json:"user_id"`
	Tier   string `json:"tier"`
}

func (h *Handler) HandleRequestConnection(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req connRequestPayload
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	targetID := strings.TrimSpace(req.UserID)
	if targetID == "" && strings.TrimSpace(req.Handle) != "" {
		p, err := h.store.GetProfileByHandle(r.Context(), req.Handle)
		if err != nil || p == nil || p.DiscoverableBy == DiscoverLinkOnly {
			httpx.WriteJSONError(w, http.StatusNotFound, "usuário @handle não encontrado")
			return
		}
		targetID = p.UserID
	}
	if targetID == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "handle ou user_id obrigatório")
		return
	}
	view, err := h.store.RequestConnection(r.Context(), uid, targetID, req.Tier)
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrDeclineCooldown) {
			code = http.StatusTooManyRequests
		} else if errors.Is(err, ErrBlocked) {
			code = http.StatusForbidden
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, view)
}

type respondPayload struct {
	Action string `json:"action"` // accept | decline | block
	Tier   string `json:"tier"`
}

func (h *Handler) HandleRespondConnection(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	connID := strings.TrimSpace(chi.URLParam(r, "id"))
	var req respondPayload
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	view, err := h.store.RespondConnection(r.Context(), uid, connID, req.Action, req.Tier)
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrNotFound) {
			code = http.StatusNotFound
		} else if errors.Is(err, ErrForbidden) || errors.Is(err, ErrBlocked) {
			code = http.StatusForbidden
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, view)
}

func (h *Handler) HandleUpdateTier(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	connID := strings.TrimSpace(chi.URLParam(r, "id"))
	var req struct {
		Tier string `json:"tier"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	view, err := h.store.UpdateConnectionTier(r.Context(), uid, connID, req.Tier)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, view)
}

func (h *Handler) HandleRemoveConnection(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	connID := strings.TrimSpace(chi.URLParam(r, "id"))
	if err := h.store.RemoveConnection(r.Context(), uid, connID); err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrNotFound) {
			code = http.StatusNotFound
		} else if errors.Is(err, ErrForbidden) {
			code = http.StatusForbidden
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) HandleCreateInvite(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req struct {
		DefaultTier string `json:"default_tier"`
		MaxUses     int    `json:"max_uses"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	inv, err := h.store.CreateInvite(r.Context(), uid, req.DefaultTier, req.MaxUses, 7*24*time.Hour)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, inv)
}

func (h *Handler) HandleAcceptInvite(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req struct {
		Token string `json:"token"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Token) == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "token obrigatório")
		return
	}
	view, err := h.store.AcceptInvite(r.Context(), uid, req.Token)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, view)
}

func (h *Handler) HandleMatchContacts(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req struct {
		Hashes []string `json:"hashes"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	matches, err := h.store.MatchContactHashes(r.Context(), uid, req.Hashes)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"matches": matches})
}

func (h *Handler) HandlePublicJSON(w http.ResponseWriter, r *http.Request) {
	p, err := h.store.GetProfileByHandle(r.Context(), chi.URLParam(r, "handle"))
	if err != nil || p == nil {
		httpx.WriteJSONError(w, http.StatusNotFound, "perfil não encontrado")
		return
	}
	writeJSON(w, http.StatusOK, PublicProfileView{
		Handle:               p.HandleNormalized,
		DisplayName:          p.DisplayName,
		AvatarURL:            p.AvatarURL,
		PublicBookingEnabled: p.PublicBookingEnabled,
	})
}

func (h *Handler) HandlePublicPage(w http.ResponseWriter, r *http.Request) {
	p, err := h.store.GetProfileByHandle(r.Context(), chi.URLParam(r, "handle"))
	if err != nil || p == nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; frame-ancestors 'none'")
	bookingText := "Conexão direta via Vito"
	if p.PublicBookingEnabled {
		bookingText = "Agendamento público ativado"
	}
	escName := html.EscapeString(p.DisplayName)
	escHandle := html.EscapeString(p.HandleNormalized)
	_, _ = w.Write([]byte(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>@` + escHandle + ` · Vito</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:-apple-system,system-ui,sans-serif;background:#0e0f12;color:#f5f6f8}.card{max-width:360px;width:90%;padding:28px;border-radius:20px;background:#17191f;border:1px solid #262a34;text-align:center}.h{font-size:20px;font-weight:700;margin:0 0 6px}.u{color:#9ca3af;font-size:14px;margin:0 0 18px}.p{display:inline-block;padding:6px 12px;border-radius:999px;background:#1f2937;color:#a5b4fc;font-size:12px;margin-bottom:20px}.btn{display:block;padding:12px;border-radius:12px;background:#6366f1;color:#fff;text-decoration:none;font-weight:600}</style></head><body><main class="card"><h1 class="h">` + escName + `</h1><p class="u">@` + escHandle + `</p><div class="p">` + bookingText + `</div><a class="btn" href="vito://network/connect/` + escHandle + `">Conectar no Vito</a></main></body></html>`))
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
