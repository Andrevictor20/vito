package finance_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/finance"
)

func TestOndaP4_Advisor_RaioX_And_ToolsetOps(t *testing.T) {
	router, userID, finRepo, limRepo := setupP1TestEnv(t)
	now := time.Now().UTC()
	ctx := t.Context()

	closingRecent := now.AddDate(0, 0, -1).Day()
	dueNext := 15
	avail1 := 3000.0
	_ = finRepo.UpsertAccountsBatch(ctx, userID, []domain.FinanceAccount{
		{ID: "acc-p4-b", PluggyAccountID: "p4-b", InstitutionName: "Nubank", AccountType: domain.AccountTypeBank, Name: "Conta", Balance: 4000},
		{ID: "acc-p4-c", PluggyAccountID: "p4-c", InstitutionName: "Itaú", AccountType: domain.AccountTypeCredit, Name: "Itaú Black", Balance: -500, AvailableCreditLimit: &avail1, ClosingDay: &closingRecent, DueDay: &dueNext},
	})
	_ = finRepo.UpsertTransactionsBatch(ctx, userID, []domain.FinanceTransaction{
		{ID: "tx-p4-inc", AccountID: "acc-p4-b", PluggyTransactionID: "p4-t1", Description: "Salário", Amount: 5000, TransactionType: domain.TxCredit, Category: "Salário", OccurredAt: now},
		{ID: "tx-p4-exp", AccountID: "acc-p4-c", PluggyTransactionID: "p4-t2", Description: "Supermercado", Amount: -1000, TransactionType: domain.TxDebit, Category: "Mercado", OccurredAt: now},
	})
	_ = limRepo.UpsertLimit(ctx, &domain.FinanceLimitRule{
		ID:             "lim-p4-mkt",
		UserID:         userID,
		ScopeType:      domain.LimitScopeCategory,
		Title:          "Mercado",
		CategoryFilter: "Mercado",
		TargetAmount:   1200,
		IsActive:       true,
	})

	// 1. F10 Melhor Cartão Hoje
	bestRec := httptest.NewRecorder()
	router.ServeHTTP(bestRec, withAuth(httptest.NewRequest(http.MethodGet, "/finance/cards/best-today", nil), userID))
	if bestRec.Code != http.StatusOK {
		t.Fatalf("F10 best-today falhou: %d %s", bestRec.Code, bestRec.Body.String())
	}
	var best domain.BestCardTodayResponse
	_ = json.Unmarshal(bestRec.Body.Bytes(), &best)
	if best.AccountID != "acc-p4-c" || best.DaysUntilDue <= 0 {
		t.Fatalf("F10 best card inesperado: %+v", best)
	}

	// 2. F10 Simulador Posso Comprar (300 em Mercado -> 1000+300=1300 > 1200 -> BREACH)
	buyBody, _ := json.Marshal(domain.PurchaseAdvisorRequest{Amount: 300, Installments: 1, Category: "Mercado"})
	buyRec := httptest.NewRecorder()
	router.ServeHTTP(buyRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/advisor/can-i-buy", bytes.NewReader(buyBody)), userID))
	if buyRec.Code != http.StatusOK {
		t.Fatalf("F10 can-i-buy falhou: %d", buyRec.Code)
	}
	var buyResp domain.PurchaseAdvisorResponse
	_ = json.Unmarshal(buyRec.Body.Bytes(), &buyResp)
	if buyResp.Verdict != "BREACH" || len(buyResp.AffectedLimits) != 1 || !buyResp.AffectedLimits[0].WillBreach {
		t.Fatalf("F10 esperava BREACH em Mercado, obteve %+v", buyResp)
	}

	// 3. F11 Raio-X Financeiro
	rxRec := httptest.NewRecorder()
	router.ServeHTTP(rxRec, withAuth(httptest.NewRequest(http.MethodGet, "/finance/raiox?period=monthly", nil), userID))
	if rxRec.Code != http.StatusOK {
		t.Fatalf("F11 raiox falhou: %d", rxRec.Code)
	}
	var raiox domain.FinanceRaioXSummary
	_ = json.Unmarshal(rxRec.Body.Bytes(), &raiox)
	if raiox.Income != 5000 || raiox.Expenses != 1000 || raiox.LimitsMet != 1 {
		t.Fatalf("F11 raiox inesperado: %+v", raiox)
	}

	// 4. Ferramentas ADK no FinanceToolset (todas as 7 novas operações presentes)
	anaRepo := finance.NewFinanceAnalyticsRepository(nil)
	_ = anaRepo
	ts := finance.NewFinanceToolset(finance.NewFinanceService(finRepo))
	ops := ts.Operations()
	if len(ops) != 23 {
		t.Fatalf("esperava 23 operações no FinanceToolset (10 base + 7 P4 + 6 Plano 02), obteve %d: %v", len(ops), ops)
	}
}
