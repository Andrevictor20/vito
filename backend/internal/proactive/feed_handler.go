package proactive

import (
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
)

// UserIDExtractor resolve o userID autenticado do request HTTP.
type UserIDExtractor func(r *http.Request) string

// FeedHandler expõe os endpoints REST /api/v1/feed/...
type FeedHandler struct {
	svc        *FeedService
	userIDFrom UserIDExtractor
}

// NewFeedHandler cria o handler HTTP do Feed do Vito.
func NewFeedHandler(svc *FeedService, userIDFrom UserIDExtractor) *FeedHandler {
	return &FeedHandler{svc: svc, userIDFrom: userIDFrom}
}

// RegisterRoutes registra todas as rotas /feed no router protegido.
func (h *FeedHandler) RegisterRoutes(r chi.Router) {
	if h == nil || h.svc == nil {
		return
	}
	r.Route("/feed", func(fr chi.Router) {
		fr.Get("/", h.List)
		fr.Post("/calibrate", h.Calibrate)
		fr.Get("/preferences", h.ListPreferences)
		fr.Put("/preferences", h.UpdatePreference)
		fr.Post("/{id}/feedback", h.Feedback)
		fr.Post("/{id}/snooze", h.Snooze)
		fr.Post("/{id}/discuss", h.Discuss)
		fr.Post("/{id}/promote", h.Promote)
	})
}

func (h *FeedHandler) userID(r *http.Request) string {
	if h.userIDFrom == nil {
		return ""
	}
	return h.userIDFrom(r)
}

func (h *FeedHandler) List(w http.ResponseWriter, r *http.Request) {
	uid := h.userID(r)
	if uid == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	filter := r.URL.Query().Get("filter")
	if filter == "" {
		filter = "para_voce"
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	items, err := h.svc.List(r.Context(), uid, filter, limit)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "filter": filter})
}

func (h *FeedHandler) Calibrate(w http.ResponseWriter, r *http.Request) {
	uid := h.userID(r)
	if uid == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	var req struct {
		Instruction string `json:"instruction"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	pref, msg, err := h.svc.Calibrate(r.Context(), uid, req.Instruction)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"preference": pref, "message": msg})
}

func (h *FeedHandler) Feedback(w http.ResponseWriter, r *http.Request) {
	uid := h.userID(r)
	if uid == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	id := chi.URLParam(r, "id")
	var req struct {
		State string `json:"state"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	item, pref, err := h.svc.RecordFeedback(r.Context(), uid, id, req.State)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if item == nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"item": item, "preference": pref})
}

func (h *FeedHandler) Snooze(w http.ResponseWriter, r *http.Request) {
	uid := h.userID(r)
	if uid == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	id := chi.URLParam(r, "id")
	var req struct {
		Duration string `json:"duration"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	until, err := h.svc.Snooze(r.Context(), uid, id, req.Duration, time.Now().UTC())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": id, "snoozed_until": until})
}

func (h *FeedHandler) Discuss(w http.ResponseWriter, r *http.Request) {
	uid := h.userID(r)
	if uid == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	id := chi.URLParam(r, "id")
	res, err := h.svc.Discuss(r.Context(), uid, id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if res == nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *FeedHandler) Promote(w http.ResponseWriter, r *http.Request) {
	uid := h.userID(r)
	if uid == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	id := chi.URLParam(r, "id")
	routineID, err := h.svc.PromoteToRoutine(r.Context(), uid, id)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"routine_id": routineID, "feed_item_id": id})
}

func (h *FeedHandler) ListPreferences(w http.ResponseWriter, r *http.Request) {
	uid := h.userID(r)
	if uid == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	prefs, err := h.svc.ListPreferences(r.Context(), uid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"preferences": prefs})
}

func (h *FeedHandler) UpdatePreference(w http.ResponseWriter, r *http.Request) {
	uid := h.userID(r)
	if uid == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}
	var req struct {
		Topic string  `json:"topic"`
		Delta float64 `json:"delta"`
		Muted bool    `json:"muted"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	pref, err := h.svc.AdjustPreference(r.Context(), uid, req.Topic, req.Delta, req.Muted)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"preference": pref})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
