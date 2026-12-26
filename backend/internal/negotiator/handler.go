package negotiator

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/network"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// Handler expõe as rotas REST de negociação Vito <-> Vito (/api/v1/negotiations).
type Handler struct {
	store    *Store
	netStore *network.Store
}

// NewHandler cria o handler HTTP de negociações.
func NewHandler(store *Store, netStore *network.Store) *Handler {
	return &Handler{store: store, netStore: netStore}
}

// RegisterProtectedRoutes registra os endpoints autenticados de negociação.
func (h *Handler) RegisterProtectedRoutes(r chi.Router) {
	r.Route("/negotiations", func(nr chi.Router) {
		nr.Get("/", h.HandleList)
		nr.Post("/", h.HandleStart)
		nr.Get("/{id}", h.HandleGet)
		nr.Post("/{id}/round", h.HandleRound)
		nr.Post("/{id}/approve", h.HandleApprove)
		nr.Post("/{id}/decline", h.HandleDecline)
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

func (h *Handler) HandleList(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	items, err := h.store.ListForUser(r.Context(), uid)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"negotiations": items})
}

type startReq struct {
	PeerUserID  string `json:"peer_user_id"`
	PeerHandle  string `json:"peer_handle"`
	PeerQuery   string `json:"peer_query"` // suporte a voz/apelido
	Topic       string `json:"topic"`
	DurationMin int    `json:"duration_min"`
	WindowStart string `json:"window_start"`
	WindowEnd   string `json:"window_end"`
}

func (h *Handler) HandleStart(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req startReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	peerID := strings.TrimSpace(req.PeerUserID)
	if peerID == "" && h.netStore != nil {
		q := req.PeerHandle
		if q == "" {
			q = req.PeerQuery
		}
		if peer, err := h.netStore.ResolvePeerByNameOrHandle(r.Context(), uid, q); err == nil && peer != nil {
			peerID = peer.PeerUserID
		}
	}
	if peerID == "" {
		httpx.WriteJSONError(w, http.StatusNotFound, "contato conectado não encontrado")
		return
	}
	var ws, we time.Time
	if req.WindowStart != "" {
		ws, _ = time.Parse(time.RFC3339, req.WindowStart)
	}
	if req.WindowEnd != "" {
		we, _ = time.Parse(time.RFC3339, req.WindowEnd)
	}
	neg, err := h.store.StartNegotiation(r.Context(), uid, peerID, req.Topic, req.DurationMin, ws, we)
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrNoConnection) {
			code = http.StatusForbidden
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, neg)
}

func (h *Handler) HandleGet(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	neg, err := h.store.Get(r.Context(), chi.URLParam(r, "id"), uid)
	if err != nil {
		code := http.StatusNotFound
		if errors.Is(err, ErrForbidden) {
			code = http.StatusForbidden
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, neg)
}

func (h *Handler) HandleRound(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req struct {
		Action    string          `json:"action"`
		Slot      *OpaqueFreeSlot `json:"slot"`
		ShortNote string          `json:"short_note"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	neg, err := h.store.SubmitRound(r.Context(), uid, chi.URLParam(r, "id"), req.Action, req.Slot, req.ShortNote)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, neg)
}

func (h *Handler) HandleApprove(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req struct {
		ResolvedVia string `json:"resolved_via"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	if req.ResolvedVia == "" {
		req.ResolvedVia = "app"
	}
	neg, err := h.store.Approve(r.Context(), uid, chi.URLParam(r, "id"), req.ResolvedVia)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, neg)
}

func (h *Handler) HandleDecline(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	neg, err := h.store.Decline(r.Context(), uid, chi.URLParam(r, "id"))
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, neg)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
