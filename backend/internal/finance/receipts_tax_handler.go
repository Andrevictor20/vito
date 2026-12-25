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
