package finance

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

func (s *FinanceService) SaveReceipt(ctx context.Context, userID, txID, mimeType string, data []byte) (*domain.FinanceReceipt, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.SaveReceipt(ctx, userID, txID, mimeType, data)
}

func (s *FinanceService) ListReceipts(ctx context.Context, userID, txID string) ([]domain.FinanceReceipt, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.ListReceipts(ctx, userID, txID)
}

func (s *FinanceService) GetReceiptFile(ctx context.Context, userID, receiptID string) (*domain.FinanceReceipt, []byte, error) {
	if s.proRepo == nil {
		return nil, nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.GetReceiptFile(ctx, userID, receiptID)
}

func (s *FinanceService) DeleteReceipt(ctx context.Context, userID, receiptID string) error {
	if s.proRepo == nil {
		return domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.DeleteReceipt(ctx, userID, receiptID)
}

func (s *FinanceService) GetTaxSummary(ctx context.Context, userID string, year int) (*domain.FinanceTaxSummary, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.GetTaxSummary(ctx, userID, year)
}

func (s *FinanceService) ExportTaxZip(ctx context.Context, userID string, year int) ([]byte, error) {
	if s.proRepo == nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	return s.proRepo.ExportTaxZip(ctx, userID, year)
}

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

// RegisterP3Routes registra endpoints da Onda P3 (F8 IRPF/Recibos, F9 Boletos, F12 Agenda Financeira).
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

func (h *FinanceProHandler) UploadReceipt(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	r.Body = http.MaxBytesReader(w, r.Body, domain.MaxFinanceReceiptBytes+64*1024)
	mimeType := strings.TrimSpace(r.Header.Get("Content-Type"))
	var raw []byte
	var err error
	if strings.HasPrefix(strings.ToLower(mimeType), "multipart/form-data") {
		if parseErr := r.ParseMultipartForm(domain.MaxFinanceReceiptBytes); parseErr != nil {
			httpx.WriteJSONError(w, http.StatusBadRequest, "arquivo excede 5 MB")
			return
		}
		file, hdr, fErr := r.FormFile("file")
		if fErr != nil {
			httpx.WriteJSONError(w, http.StatusBadRequest, "arquivo obrigatório")
			return
		}
		defer file.Close()
		raw, err = io.ReadAll(io.LimitReader(file, domain.MaxFinanceReceiptBytes+1))
		if ct := hdr.Header.Get("Content-Type"); ct != "" {
			mimeType = ct
		}
	} else if strings.HasPrefix(strings.ToLower(mimeType), "application/json") {
		var body struct {
			MimeType   string `json:"mime_type"`
			DataBase64 string `json:"data_base64"`
		}
		if decErr := json.NewDecoder(io.LimitReader(r.Body, domain.MaxFinanceReceiptBytes*2)).Decode(&body); decErr != nil {
			httpx.WriteJSONError(w, http.StatusBadRequest, "json de recibo inválido")
			return
		}
		if strings.TrimSpace(body.MimeType) != "" {
			mimeType = strings.TrimSpace(body.MimeType)
		}
		b64 := strings.TrimSpace(body.DataBase64)
		if idx := strings.Index(b64, ";base64,"); idx >= 0 {
			if body.MimeType == "" && strings.HasPrefix(b64, "data:") {
				mimeType = strings.TrimPrefix(b64[:idx], "data:")
			}
			b64 = b64[idx+len(";base64,"):]
		}
		raw, err = base64.StdEncoding.DecodeString(b64)
	} else {
		raw, err = io.ReadAll(io.LimitReader(r.Body, domain.MaxFinanceReceiptBytes+1))
	}
	if err != nil || len(raw) == 0 || len(raw) > domain.MaxFinanceReceiptBytes {
		httpx.WriteJSONError(w, http.StatusBadRequest, "recibo inválido ou acima de 5 MB")
		return
	}
	rec, sErr := h.finSvc.SaveReceipt(r.Context(), userID, txID, mimeType, raw)
	if sErr != nil {
		if errors.Is(sErr, domain.ErrFinanceInvalidPayload) {
			httpx.WriteJSONError(w, http.StatusBadRequest, "tipo ou transação inválida")
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao salvar recibo")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, rec)
}

func (h *FinanceProHandler) ListReceipts(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	list, err := h.finSvc.ListReceipts(r.Context(), userID, txID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao listar recibos")
		return
	}
	if list == nil {
		list = []domain.FinanceReceipt{}
	}
	httpx.WriteJSON(w, http.StatusOK, list)
}

func (h *FinanceProHandler) DownloadReceipt(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	recID := chi.URLParam(r, "id")
	rec, raw, err := h.finSvc.GetReceiptFile(r.Context(), userID, recID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, "recibo não encontrado")
		return
	}
	w.Header().Set("Content-Type", rec.MimeType)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(raw)
}

func (h *FinanceProHandler) DeleteReceipt(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	if err := h.finSvc.DeleteReceipt(r.Context(), userID, chi.URLParam(r, "id")); err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, "recibo não encontrado")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *FinanceProHandler) GetTaxSummary(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	year, _ := strconv.Atoi(r.URL.Query().Get("year"))
	res, err := h.finSvc.GetTaxSummary(r.Context(), userID, year)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao calcular pasta IRPF")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *FinanceProHandler) ExportTaxZip(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	year, _ := strconv.Atoi(r.URL.Query().Get("year"))
	if year < 2000 || year > 2100 {
		year = time.Now().UTC().Year()
	}
	zipBytes, err := h.finSvc.ExportTaxZip(r.Context(), userID, year)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao exportar pacote IRPF")
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="irpf_vito_%d.zip"`, year))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(zipBytes)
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
