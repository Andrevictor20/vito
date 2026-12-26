package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/service"
)

// Plano05Handler expõe os endpoints OTA-safe do Plano 05:
//   - GET    /memory/overview
//   - PATCH  /memory/item/{source}/{id}
//   - DELETE /memory/item/{source}/{id}
//   - GET    /actions/autonomous
//   - POST   /actions/{id}/undo
//   - POST   /onboarding/bootstrap-scan
type Plano05Handler struct {
	memSvc     *service.MemoryOverviewService
	autoLogSvc *service.AutonomousLogService
	onboardSvc *service.OnboardingBootstrapService
	userIDFrom func(r *http.Request) string
}

// NewPlano05Handler instancia o handler unificado do Plano 05.
func NewPlano05Handler(
	memSvc *service.MemoryOverviewService,
	autoLogSvc *service.AutonomousLogService,
	onboardSvc *service.OnboardingBootstrapService,
	userIDFrom func(r *http.Request) string,
) *Plano05Handler {
	return &Plano05Handler{
		memSvc:     memSvc,
		autoLogSvc: autoLogSvc,
		onboardSvc: onboardSvc,
		userIDFrom: userIDFrom,
	}
}

// RegisterRoutes registra todas as rotas sob /api/v1.
func (h *Plano05Handler) RegisterRoutes(r chi.Router) {
	if h.memSvc != nil {
		r.Get("/memory/overview", h.handleMemoryOverview)
		r.Patch("/memory/item/{source}/{id}", h.handleMemoryUpdate)
		r.Delete("/memory/item/{source}/{id}", h.handleMemoryDelete)
	}
	if h.autoLogSvc != nil {
		r.Get("/actions/autonomous", h.handleListAutonomous)
		r.Post("/actions/{id}/undo", h.handleUndoAction)
		r.Post("/actions/latest/undo", h.handleUndoLatestAction)
	}
	if h.onboardSvc != nil {
		r.Post("/onboarding/bootstrap-scan", h.handleBootstrapScan)
	}
}

func (h *Plano05Handler) requireUser(w http.ResponseWriter, r *http.Request) (string, bool) {
	if h.userIDFrom == nil {
		writeJSONError(w, http.StatusUnauthorized, "unauthorized")
		return "", false
	}
	uid := strings.TrimSpace(h.userIDFrom(r))
	if uid == "" {
		writeJSONError(w, http.StatusUnauthorized, "unauthorized")
		return "", false
	}
	return uid, true
}

func (h *Plano05Handler) handleMemoryOverview(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	res, err := h.memSvc.GetOverview(r.Context(), uid)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *Plano05Handler) handleMemoryUpdate(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	source := chi.URLParam(r, "source")
	id := chi.URLParam(r, "id")
	var patch service.MemoryOverviewPatch
	if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
		writeJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	err := h.memSvc.UpdateItem(r.Context(), uid, source, id, patch)
	if errors.Is(err, service.ErrMemoryItemNotFound) {
		writeJSONError(w, http.StatusNotFound, err.Error())
		return
	}
	if errors.Is(err, service.ErrMemorySourceBad) {
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err != nil {
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "source": source, "id": id})
}

func (h *Plano05Handler) handleMemoryDelete(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	source := chi.URLParam(r, "source")
	id := chi.URLParam(r, "id")
	err := h.memSvc.DeleteItem(r.Context(), uid, source, id)
	if errors.Is(err, service.ErrMemoryItemNotFound) {
		writeJSONError(w, http.StatusNotFound, err.Error())
		return
	}
	if errors.Is(err, service.ErrMemorySourceBad) {
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "deleted": true, "source": source, "id": id})
}

func (h *Plano05Handler) handleListAutonomous(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	limit := 50
	if raw := r.URL.Query().Get("limit"); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 {
			limit = n
		}
	}
	items, err := h.autoLogSvc.List(r.Context(), uid, limit)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "count": len(items)})
}

func (h *Plano05Handler) handleUndoAction(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	res, err := h.autoLogSvc.Undo(r.Context(), uid, id)
	if errors.Is(err, service.ErrActionNotFound) {
		writeJSONError(w, http.StatusNotFound, err.Error())
		return
	}
	if errors.Is(err, service.ErrActionUndoUnsupported) {
		writeJSONError(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *Plano05Handler) handleUndoLatestAction(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	res, err := h.autoLogSvc.UndoLatest(r.Context(), uid)
	if errors.Is(err, service.ErrActionNotFound) {
		writeJSONError(w, http.StatusNotFound, "nenhuma ação recente para desfazer")
		return
	}
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *Plano05Handler) handleBootstrapScan(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var body struct {
		Sources []string `json:"sources"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&body)
	}
	res, err := h.onboardSvc.RunScan(r.Context(), uid, body.Sources)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
