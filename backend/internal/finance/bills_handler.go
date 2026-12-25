package finance

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

func (s *FinanceService) ListPayableBills(ctx context.Context, userID, statusFilter string) ([]domain.FinancePayableBill, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.ListPayableBills(ctx, userID, statusFilter)
}

func (s *FinanceService) UpsertPayableBill(ctx context.Context, userID string, bill domain.FinancePayableBill) (*domain.FinancePayableBill, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	res, err := s.proRepo.UpsertPayableBill(ctx, userID, bill)
	if err == nil {
		_, _ = s.proRepo.ProjectToAgenda(ctx, userID, time.Now().UTC())
	}
	return res, err
}

func (s *FinanceService) DeletePayableBill(ctx context.Context, userID, billID string) error {
	if s.proRepo == nil {
		return domain.ErrFinanceInvalidPayload
	}
	if err := s.proRepo.DeletePayableBill(ctx, userID, billID); err != nil {
		return err
	}
	_, _ = s.proRepo.ProjectToAgenda(ctx, userID, time.Now().UTC())
	return nil
}

func (s *FinanceService) MarkPayableBillPaid(ctx context.Context, userID, billID, matchedTxID string) error {
	if s.proRepo == nil {
		return domain.ErrFinanceInvalidPayload
	}
	if err := s.proRepo.MarkPayableBillPaid(ctx, userID, billID, matchedTxID); err != nil {
		return err
	}
	_, _ = s.proRepo.ProjectToAgenda(ctx, userID, time.Now().UTC())
	return nil
}

// RegisterP3Routes registra endpoints de recibos/IRPF, boletos e marcos na agenda financeira.
func (h *FinanceProHandler) RegisterP3Routes(fr chi.Router) {
	if h == nil || h.finSvc == nil {
		return
	}
	fr.Post("/transactions/{id}/receipts", h.UploadReceipt)
	fr.Get("/transactions/{id}/receipts", h.ListReceipts)
	fr.Get("/receipts/{id}/download", h.DownloadReceipt)
	fr.Delete("/receipts/{id}", h.DeleteReceipt)
	fr.Get("/tax/summary", h.GetTaxSummary)
	fr.Get("/tax/export", h.ExportTaxZip)
	fr.Get("/bills-payable", h.ListPayableBills)
	fr.Post("/bills-payable", h.UpsertPayableBill)
	fr.Put("/bills-payable/{id}", h.UpsertPayableBill)
	fr.Delete("/bills-payable/{id}", h.DeletePayableBill)
	fr.Post("/bills-payable/{id}/mark-paid", h.MarkPayableBillPaid)
	fr.Post("/bills-payable/parse-text", h.ParsePayableBillText)
	fr.Get("/calendar/milestones", h.GetCalendarMilestones)
	fr.Get("/calendar/sync-prefs", h.GetCalendarSyncPrefs)
	fr.Put("/calendar/sync-prefs", h.UpsertCalendarSyncPrefs)
	fr.Post("/calendar/sync-now", h.SyncCalendarNow)
}

func (h *FinanceProHandler) ListPayableBills(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	list, err := h.finSvc.ListPayableBills(r.Context(), userID, r.URL.Query().Get("status"))
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao listar boletos")
		return
	}
	if list == nil {
		list = []domain.FinancePayableBill{}
	}
	httpx.WriteJSON(w, http.StatusOK, list)
}

func (h *FinanceProHandler) UpsertPayableBill(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req domain.FinancePayableBill
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload json inválido")
		return
	}
	if id := chi.URLParam(r, "id"); id != "" {
		req.ID = id
	}
	bill, err := h.finSvc.UpsertPayableBill(r.Context(), userID, req)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "dados do boleto inválidos")
		return
	}
	status := http.StatusOK
	if r.Method == http.MethodPost {
		status = http.StatusCreated
	}
	httpx.WriteJSON(w, status, bill)
}

func (h *FinanceProHandler) DeletePayableBill(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	if err := h.finSvc.DeletePayableBill(r.Context(), userID, chi.URLParam(r, "id")); err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, "boleto não encontrado")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *FinanceProHandler) MarkPayableBillPaid(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req struct {
		MatchedTransactionID string `json:"matched_transaction_id"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	if err := h.finSvc.MarkPayableBillPaid(r.Context(), userID, chi.URLParam(r, "id"), req.MatchedTransactionID); err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, "boleto não encontrado")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"paid": true})
}

func (h *FinanceProHandler) ParsePayableBillText(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req struct {
		Subject     string `json:"subject"`
		Body        string `json:"body"`
		Source      string `json:"source"`
		SourceRefID string `json:"source_ref_id"`
		Save        bool   `json:"save"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload json inválido")
		return
	}
	parsed, okParsed := ParsePayableBillFromText(req.Subject, req.Body, req.Source, req.SourceRefID)
	if !okParsed {
		httpx.WriteJSONError(w, http.StatusBadRequest, "não foi possível extrair dados de boleto")
		return
	}
	if req.Save {
		saved, err := h.finSvc.UpsertPayableBill(r.Context(), userID, parsed)
		if err != nil {
			httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.WriteJSON(w, http.StatusCreated, saved)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, parsed)
}
