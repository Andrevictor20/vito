package finance

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

func (s *FinanceService) GetCalendarSyncPrefs(ctx context.Context, userID string) (*domain.FinanceCalendarSyncPrefs, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.GetCalendarSyncPrefs(ctx, userID)
}

func (s *FinanceService) UpsertCalendarSyncPrefs(ctx context.Context, userID string, prefs domain.FinanceCalendarSyncPrefs) (*domain.FinanceCalendarSyncPrefs, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	res, err := s.proRepo.UpsertCalendarSyncPrefs(ctx, userID, prefs)
	if err == nil {
		_, _ = s.proRepo.ProjectToAgenda(ctx, userID, time.Now().UTC())
	}
	return res, err
}

func (s *FinanceService) SyncFinanceCalendarNow(ctx context.Context, userID string) (int, error) {
	if s.proRepo == nil {
		return 0, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.ProjectToAgenda(ctx, userID, time.Now().UTC())
}

func (s *FinanceService) BuildFinanceMilestones(ctx context.Context, userID string, from, to time.Time) ([]domain.FinanceCalendarMilestone, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.BuildFinanceMilestones(ctx, userID, from, to)
}

func (h *FinanceProHandler) GetCalendarMilestones(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	from := time.Now().UTC().Truncate(24 * time.Hour)
	to := from.AddDate(0, 0, 90)
	if f := r.URL.Query().Get("from"); f != "" {
		if t, err := time.Parse("2006-01-02", f); err == nil {
			from = t
		}
	}
	if tq := r.URL.Query().Get("to"); tq != "" {
		if t, err := time.Parse("2006-01-02", tq); err == nil {
			to = t
		}
	}
	res, err := h.finSvc.BuildFinanceMilestones(r.Context(), userID, from, to)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao listar marcos financeiros")
		return
	}
	if res == nil {
		res = []domain.FinanceCalendarMilestone{}
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *FinanceProHandler) GetCalendarSyncPrefs(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	prefs, err := h.finSvc.GetCalendarSyncPrefs(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao ler preferências")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, prefs)
}

func (h *FinanceProHandler) UpsertCalendarSyncPrefs(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req domain.FinanceCalendarSyncPrefs
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload json inválido")
		return
	}
	prefs, err := h.finSvc.UpsertCalendarSyncPrefs(r.Context(), userID, req)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao salvar preferências")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, prefs)
}

func (h *FinanceProHandler) SyncCalendarNow(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	count, err := h.finSvc.SyncFinanceCalendarNow(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao projetar marcos na Agenda")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"projected_count": count})
}
