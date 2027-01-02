package finance

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/go-chi/chi/v5"
)

// RegisterV3Routes registra os endpoints HTTP do Plano 07 sob /api/v1/finance.
func RegisterV3Routes(fr chi.Router, db *sql.DB) {
	if db == nil {
		return
	}
	h := &financeV3Handler{db: db}
	fr.Get("/upcoming-months", h.getUpcomingMonths)
	fr.Get("/cards/best-today-v3", h.getBestCardToday)
	fr.Get("/cards/{id}/prefs", h.getCardPrefs)
	fr.Put("/cards/{id}/prefs", h.putCardPrefs)
	fr.Get("/cards/{id}/settlement", h.getThirdPartySettlement)
	fr.Patch("/transactions/{id}/prefs", h.patchTransactionPrefs)
	fr.Get("/review-queue", h.listReviewQueue)
	fr.Post("/review-queue", h.enqueueReview)
	fr.Post("/review-queue/{id}/resolve", h.resolveReview)
	fr.Get("/budget-alerts", h.listBudgetAlerts)
	fr.Post("/budget-alerts", h.upsertBudgetAlert)
	fr.Get("/recurring-hikes", h.getRecurringHikes)
	fr.Get("/goals", h.listGoals)
	fr.Post("/goals", h.createGoal)
	fr.Get("/goals/emergency-suggestion", h.getEmergencySuggestion)
	fr.Patch("/goals/{id}", h.updateGoal)
	fr.Delete("/goals/{id}", h.deleteGoal)
	fr.Get("/retrospective", h.getRetrospective)
	fr.Post("/export-encrypted", h.exportEncrypted)
}

type financeV3Handler struct {
	db *sql.DB
}

func (h *financeV3Handler) userID(r *http.Request) string {
	id, _ := middleware.UserIDFromContext(r.Context())
	return id
}

func (h *financeV3Handler) writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func (h *financeV3Handler) getUpcomingMonths(w http.ResponseWriter, r *http.Request) {
	months, _ := strconv.Atoi(r.URL.Query().Get("months"))
	scope := r.URL.Query().Get("scope")
	res, err := BuildUpcomingMonthsProjection(r.Context(), h.db, h.userID(r), months, scope, time.Now().UTC())
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, res)
}

func (h *financeV3Handler) getBestCardToday(w http.ResponseWriter, r *http.Request) {
	amount, _ := strconv.ParseInt(r.URL.Query().Get("amount_cents"), 10, 64)
	res, err := RecommendBestCardToday(r.Context(), h.db, h.userID(r), amount, time.Now().UTC())
	if err != nil {
		h.writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, res)
}

func (h *financeV3Handler) getCardPrefs(w http.ResponseWriter, r *http.Request) {
	prefs, err := ListCardPrefs(r.Context(), h.db, h.userID(r))
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	id := chi.URLParam(r, "id")
	h.writeJSON(w, http.StatusOK, prefs[id])
}

func (h *financeV3Handler) putCardPrefs(w http.ResponseWriter, r *http.Request) {
	var body CardPref
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido"})
		return
	}
	body.AccountID = chi.URLParam(r, "id")
	saved, err := UpsertCardPrefs(r.Context(), h.db, h.userID(r), body)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	_, _ = NewFinanceProRepository(h.db).ProjectToAgenda(r.Context(), h.userID(r), time.Now().UTC())
	h.writeJSON(w, http.StatusOK, saved)
}

func (h *financeV3Handler) getThirdPartySettlement(w http.ResponseWriter, r *http.Request) {
	res, err := BuildThirdPartySettlement(r.Context(), h.db, h.userID(r), chi.URLParam(r, "id"), r.URL.Query().Get("month"))
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, res)
}

func (h *financeV3Handler) patchTransactionPrefs(w http.ResponseWriter, r *http.Request) {
	var body struct {
		IsMine        *bool   `json:"is_mine"`
		SpaceScope    *string `json:"space_scope"`
		TaxDeductible *bool   `json:"tax_deductible"`
		CategoryPT    *string `json:"category_pt"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido"})
		return
	}
	err := UpdateEnrichedTransactionPrefs(r.Context(), h.db, h.userID(r), chi.URLParam(r, "id"), TransactionPatch{
		IsMine:        body.IsMine,
		SpaceScope:    body.SpaceScope,
		TaxDeductible: body.TaxDeductible,
		CategoryPT:    body.CategoryPT,
	})
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]string{"status": "updated"})
}

func (h *financeV3Handler) listReviewQueue(w http.ResponseWriter, r *http.Request) {
	items, err := ListPendingReviews(r.Context(), h.db, h.userID(r), r.URL.Query().Get("status"))
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *financeV3Handler) enqueueReview(w http.ResponseWriter, r *http.Request) {
	var body PendingReviewItem
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido"})
		return
	}
	saved, err := EnqueuePendingReview(r.Context(), h.db, h.userID(r), body)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusCreated, saved)
}

func (h *financeV3Handler) resolveReview(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Action     string `json:"action"`
		CategoryPT string `json:"category_pt"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido"})
		return
	}
	if err := ResolvePendingReview(r.Context(), h.db, h.userID(r), chi.URLParam(r, "id"), body.Action, body.CategoryPT); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]string{"status": "resolved"})
}

func (h *financeV3Handler) listBudgetAlerts(w http.ResponseWriter, r *http.Request) {
	items, err := ListBudgetAlerts(r.Context(), h.db, h.userID(r), time.Now().UTC())
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]any{"alerts": items})
}

func (h *financeV3Handler) upsertBudgetAlert(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CategoryPT        string `json:"category_pt"`
		MonthlyLimitCents int64  `json:"monthly_limit_cents"`
		WarnAtPct         int    `json:"warn_at_pct"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido"})
		return
	}
	alert, err := UpsertBudgetAlert(r.Context(), h.db, h.userID(r), body.CategoryPT, body.MonthlyLimitCents, body.WarnAtPct)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, alert)
}

func (h *financeV3Handler) getRecurringHikes(w http.ResponseWriter, r *http.Request) {
	hikes, err := DetectRecurringPriceHikes(r.Context(), h.db, h.userID(r), time.Now().UTC())
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]any{"hikes": hikes})
}

func (h *financeV3Handler) listGoals(w http.ResponseWriter, r *http.Request) {
	goals, err := ListGoals(r.Context(), h.db, h.userID(r), time.Now().UTC())
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]any{"goals": goals})
}

func (h *financeV3Handler) createGoal(w http.ResponseWriter, r *http.Request) {
	var body FinanceGoal
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido"})
		return
	}
	saved, err := CreateGoal(r.Context(), h.db, h.userID(r), body)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusCreated, saved)
}

func (h *financeV3Handler) updateGoal(w http.ResponseWriter, r *http.Request) {
	var patch map[string]any
	if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido"})
		return
	}
	if err := UpdateGoal(r.Context(), h.db, h.userID(r), chi.URLParam(r, "id"), patch); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]string{"status": "updated"})
}

func (h *financeV3Handler) deleteGoal(w http.ResponseWriter, r *http.Request) {
	if err := DeleteGoal(r.Context(), h.db, h.userID(r), chi.URLParam(r, "id")); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func (h *financeV3Handler) getEmergencySuggestion(w http.ResponseWriter, r *http.Request) {
	res, err := SuggestEmergencyFund(r.Context(), h.db, h.userID(r), time.Now().UTC())
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, res)
}

func (h *financeV3Handler) getRetrospective(w http.ResponseWriter, r *http.Request) {
	res, err := BuildRetrospective(r.Context(), h.db, h.userID(r), r.URL.Query().Get("period"), r.URL.Query().Get("scope"), time.Now().UTC())
	if err != nil {
		h.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	h.writeJSON(w, http.StatusOK, res)
}

func (h *financeV3Handler) exportEncrypted(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido"})
		return
	}
	blob, err := ExportEncryptedBackup(r.Context(), h.db, h.userID(r), body.Password)
	if err != nil {
		h.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", `attachment; filename="vito-finance-backup.vitoenc"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(blob)
}
