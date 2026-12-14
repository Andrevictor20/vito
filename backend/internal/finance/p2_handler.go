package finance

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

func (s *FinanceService) GetWealthSummary(ctx context.Context, userID string) (*domain.FinanceWealthSummary, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.GetWealthSummary(ctx, userID, time.Now().UTC())
}

func (s *FinanceService) GetWealthHistory(ctx context.Context, userID string, months int) ([]domain.FinanceNetWorthSnapshot, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.GetWealthHistory(ctx, userID, months)
}

func (s *FinanceService) ListTags(ctx context.Context, userID string) ([]domain.FinanceTag, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.ListTags(ctx, userID)
}

func (s *FinanceService) UpsertTag(ctx context.Context, userID string, tag domain.FinanceTag) (*domain.FinanceTag, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.UpsertTag(ctx, userID, tag)
}

func (s *FinanceService) DeleteTag(ctx context.Context, userID, tagID string) error {
	if s.proRepo == nil {
		return domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.DeleteTag(ctx, userID, tagID)
}

func (s *FinanceService) ListTransactionTags(ctx context.Context, userID, txID string) ([]domain.FinanceTag, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.ListTransactionTags(ctx, userID, txID)
}

func (s *FinanceService) SetTransactionTags(ctx context.Context, userID, txID string, tagIDs []string) error {
	if s.proRepo == nil {
		return domain.ErrFinanceInvalidPayload
	}
	if err := s.proRepo.SetTransactionTags(ctx, userID, txID, tagIDs); err != nil {
		return err
	}
	if s.onSyncComplete != nil {
		go s.onSyncComplete(context.Background(), userID)
	}
	return nil
}

func (s *FinanceService) GetLeaksAudit(ctx context.Context, userID string, months int) (*domain.FinanceLeaksReport, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.GetLeaksAudit(ctx, userID, months)
}

// RegisterP2Routes registra os endpoints da Onda P2 (F4 Patrimônio, F5 Tags, F6 Vazamentos).
func (h *FinanceProHandler) RegisterP2Routes(fr chi.Router) {
	if h == nil || h.finSvc == nil {
		return
	}
	fr.Get("/wealth/summary", h.GetWealthSummary)
	fr.Get("/wealth/history", h.GetWealthHistory)
	fr.Get("/analytics/leaks", h.GetLeaksAudit)
	fr.Get("/tags", h.ListTags)
	fr.Post("/tags", h.UpsertTag)
	fr.Put("/tags/{id}", h.UpsertTag)
	fr.Delete("/tags/{id}", h.DeleteTag)
	fr.Get("/transactions/{id}/tags", h.ListTransactionTags)
	fr.Put("/transactions/{id}/tags", h.SetTransactionTags)
}

func (h *FinanceProHandler) GetWealthSummary(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	res, err := h.finSvc.GetWealthSummary(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao calcular patrimônio")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *FinanceProHandler) GetWealthHistory(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	months, _ := strconv.Atoi(r.URL.Query().Get("months"))
	res, err := h.finSvc.GetWealthHistory(r.Context(), userID, months)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao listar histórico de patrimônio")
		return
	}
	if res == nil {
		res = []domain.FinanceNetWorthSnapshot{}
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *FinanceProHandler) GetLeaksAudit(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	months, _ := strconv.Atoi(r.URL.Query().Get("months"))
	res, err := h.finSvc.GetLeaksAudit(r.Context(), userID, months)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro na auditoria de vazamentos")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *FinanceProHandler) ListTags(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	res, err := h.finSvc.ListTags(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao listar tags")
		return
	}
	if res == nil {
		res = []domain.FinanceTag{}
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *FinanceProHandler) UpsertTag(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req domain.FinanceTag
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload json inválido")
		return
	}
	if idParam := chi.URLParam(r, "id"); idParam != "" {
		req.ID = idParam
	}
	if r.Method == http.MethodPost {
		req.IsActive = true
	}
	tag, err := h.finSvc.UpsertTag(r.Context(), userID, req)
	if err != nil {
		if errors.Is(err, domain.ErrFinanceInvalidPayload) {
			httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao salvar tag")
		return
	}
	status := http.StatusOK
	if r.Method == http.MethodPost {
		status = http.StatusCreated
	}
	httpx.WriteJSON(w, status, tag)
}

func (h *FinanceProHandler) DeleteTag(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	tagID := chi.URLParam(r, "id")
	if err := h.finSvc.DeleteTag(r.Context(), userID, tagID); err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, "tag não encontrada")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *FinanceProHandler) ListTransactionTags(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	tags, err := h.finSvc.ListTransactionTags(r.Context(), userID, txID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao listar tags da transação")
		return
	}
	if tags == nil {
		tags = []domain.FinanceTag{}
	}
	httpx.WriteJSON(w, http.StatusOK, tags)
}

func (h *FinanceProHandler) SetTransactionTags(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	var req struct {
		TagIDs []string `json:"tag_ids"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload json inválido")
		return
	}
	if err := h.finSvc.SetTransactionTags(r.Context(), userID, txID, req.TagIDs); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "transação inválida")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"updated": true, "tag_ids": req.TagIDs})
}
