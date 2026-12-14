package finance

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// FinanceProHandler expõe endpoints da Onda P1 (F1, F2, F3):
// ajustes de transação, splits, reembolsos e carteiras/lançamentos manuais.
type FinanceProHandler struct {
	finSvc *FinanceService
}

// NewFinanceProHandler instancia o handler das features Pro financeiras.
func NewFinanceProHandler(finSvc *FinanceService) *FinanceProHandler {
	return &FinanceProHandler{finSvc: finSvc}
}

func (h *FinanceProHandler) RegisterRoutes(fr chi.Router) {
	if h == nil || h.finSvc == nil {
		return
	}
	fr.Patch("/transactions/{id}", h.PatchTransaction)
	fr.Get("/transactions/{id}/splits", h.GetTransactionSplits)
	fr.Put("/transactions/{id}/splits", h.PutTransactionSplits)
	fr.Get("/transactions/{id}/reimbursements", h.ListReimbursements)
	fr.Post("/transactions/{id}/reimbursements", h.AddReimbursement)
	fr.Delete("/transactions/{id}/reimbursements/{linkId}", h.DeleteReimbursement)
	fr.Get("/transactions/{id}/reimbursement-candidates", h.ListReimbursementCandidates)
	fr.Post("/manual-accounts", h.UpsertManualAccount)
	fr.Put("/manual-accounts/{id}", h.UpsertManualAccount)
	fr.Delete("/manual-accounts/{id}", h.DeleteManualAccount)
	fr.Post("/manual-transactions", h.CreateManualTransaction)
	fr.Delete("/manual-transactions/{id}", h.DeleteManualTransaction)
}

func (h *FinanceProHandler) PatchTransaction(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	var req domain.FinanceTransactionPatchInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload json inválido")
		return
	}
	if req.Category == nil && req.ExcludeFromTotals == nil && req.IsInternalTransfer == nil && req.TaxDeductibleCategory == nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "nenhum campo para atualizar")
		return
	}
	if err := h.finSvc.PatchTransaction(r.Context(), userID, txID, req); err != nil {
		if errors.Is(err, domain.ErrFinanceInvalidPayload) {
			httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao atualizar transação")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"updated": true, "id": txID})
}

func (h *FinanceProHandler) GetTransactionSplits(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	splits, err := h.finSvc.GetTransactionSplits(r.Context(), userID, txID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao listar splits")
		return
	}
	if splits == nil {
		splits = []domain.FinanceTransactionSplit{}
	}
	httpx.WriteJSON(w, http.StatusOK, splits)
}

func (h *FinanceProHandler) PutTransactionSplits(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	var req struct {
		Splits []domain.FinanceTransactionSplitItem `json:"splits"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload json inválido")
		return
	}
	splits, err := h.finSvc.ReplaceTransactionSplits(r.Context(), userID, txID, req.Splits)
	if err != nil {
		if errors.Is(err, domain.ErrFinanceInvalidPayload) {
			httpx.WriteJSONError(w, http.StatusBadRequest, "a soma dos splits deve ser igual ao valor total da transação")
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao salvar splits")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, splits)
}

func (h *FinanceProHandler) ListReimbursements(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	links, err := h.finSvc.ListReimbursements(r.Context(), userID, txID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao listar reembolsos")
		return
	}
	if links == nil {
		links = []domain.FinanceReimbursementLink{}
	}
	httpx.WriteJSON(w, http.StatusOK, links)
}

func (h *FinanceProHandler) AddReimbursement(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	var req domain.FinanceReimbursementInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload json inválido")
		return
	}
	link, err := h.finSvc.AddReimbursement(r.Context(), userID, txID, req)
	if err != nil {
		if errors.Is(err, domain.ErrFinanceInvalidPayload) {
			httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao vincular reembolso")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, link)
}

func (h *FinanceProHandler) DeleteReimbursement(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	linkID := chi.URLParam(r, "linkId")
	if err := h.finSvc.DeleteReimbursement(r.Context(), userID, txID, linkID); err != nil {
		if errors.Is(err, domain.ErrFinanceInvalidPayload) {
			httpx.WriteJSONError(w, http.StatusNotFound, "reembolso não encontrado")
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao remover reembolso")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *FinanceProHandler) ListReimbursementCandidates(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	cands, err := h.finSvc.ListReimbursementCandidates(r.Context(), userID, txID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	if cands == nil {
		cands = []domain.FinanceTransaction{}
	}
	httpx.WriteJSON(w, http.StatusOK, cands)
}

func (h *FinanceProHandler) UpsertManualAccount(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req domain.ManualAccountInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload json inválido")
		return
	}
	if idParam := chi.URLParam(r, "id"); idParam != "" {
		req.ID = idParam
	}
	acc, err := h.finSvc.UpsertManualAccount(r.Context(), userID, req)
	if err != nil {
		if errors.Is(err, domain.ErrFinanceInvalidPayload) {
			httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao salvar carteira manual")
		return
	}
	status := http.StatusOK
	if r.Method == http.MethodPost {
		status = http.StatusCreated
	}
	httpx.WriteJSON(w, status, acc)
}

func (h *FinanceProHandler) DeleteManualAccount(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	accID := chi.URLParam(r, "id")
	if err := h.finSvc.DeleteManualAccount(r.Context(), userID, accID); err != nil {
		if errors.Is(err, domain.ErrFinanceAccountNotFound) {
			httpx.WriteJSONError(w, http.StatusNotFound, err.Error())
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao excluir carteira manual")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *FinanceProHandler) CreateManualTransaction(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req domain.ManualTransactionInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload json inválido")
		return
	}
	tx, err := h.finSvc.CreateManualTransaction(r.Context(), userID, req)
	if err != nil {
		if errors.Is(err, domain.ErrFinanceInvalidPayload) || errors.Is(err, domain.ErrFinanceAccountNotFound) {
			httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao criar lançamento manual")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, tx)
}

func (h *FinanceProHandler) DeleteManualTransaction(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	txID := chi.URLParam(r, "id")
	if err := h.finSvc.DeleteManualTransaction(r.Context(), userID, txID); err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, "lançamento manual não encontrado")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
