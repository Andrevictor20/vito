package finance

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// RegisterP4Routes registra os endpoints da Onda P4 (F10 Posso Comprar / Melhor Cartão e F11 Raio-X Financeiro).
func (h *FinanceProHandler) RegisterP4Routes(fr chi.Router) {
	if h == nil || h.finSvc == nil {
		return
	}
	fr.Get("/cards/best-today", h.GetBestCardToday)
	fr.Post("/advisor/can-i-buy", h.EvaluateCanIBuy)
	fr.Get("/raiox", h.GetFinanceRaioX)
}

func (h *FinanceProHandler) GetBestCardToday(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	res, err := h.finSvc.GetBestCardToday(r.Context(), userID, time.Now().UTC())
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao calcular melhor cartão")
		return
	}
	if res == nil {
		httpx.WriteJSONError(w, http.StatusNotFound, "nenhum cartão de crédito cadastrado")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *FinanceProHandler) EvaluateCanIBuy(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req domain.PurchaseAdvisorRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload json inválido")
		return
	}
	res, err := h.finSvc.EvaluatePurchaseImpact(r.Context(), userID, req, time.Now().UTC())
	if err != nil {
		if errors.Is(err, domain.ErrFinanceInvalidPayload) {
			httpx.WriteJSONError(w, http.StatusBadRequest, "informe um valor positivo para simular")
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao simular compra")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *FinanceProHandler) GetFinanceRaioX(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	period := r.URL.Query().Get("period")
	ref := r.URL.Query().Get("ref")
	res, err := h.finSvc.GetFinanceRaioX(r.Context(), userID, period, ref, time.Now().UTC())
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao gerar raio-x financeiro")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}
