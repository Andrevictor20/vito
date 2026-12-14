package finance_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestOndaP2_Wealth_Tags_And_Leaks(t *testing.T) {
	router, userID, _, limRepo := setupP1TestEnv(t)
	now := time.Now().UTC()
	day1 := now.AddDate(0, 0, -2).Format("2006-01-02")
	day2 := now.Format("2006-01-02")

	// 1. F5: Criar tag de Modo Viagem antes/durante o sync
	tagBody, _ := json.Marshal(domain.FinanceTag{
		Name:          "Gramado",
		ColorToken:    "indigo",
		AutoStartDate: day1,
		AutoEndDate:   day2,
		IsActive:      true,
	})
	tagRec := httptest.NewRecorder()
	router.ServeHTTP(tagRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/tags", bytes.NewReader(tagBody)), userID))
	if tagRec.Code != http.StatusCreated {
		t.Fatalf("criar tag falhou: %d %s", tagRec.Code, tagRec.Body.String())
	}
	var createdTag domain.FinanceTag
	_ = json.Unmarshal(tagRec.Body.Bytes(), &createdTag)

	// 2. F4 + F5 + F6: Sync com contas, investimentos, empréstimos e transações (tarifa, IOF, streaming sobreposto, gasto viagem)
	orig := 10000.0
	syncPayload := domain.FinanceSyncPayload{
		PluggyItemID:    "item-p2",
		InstitutionName: "Itaú",
		Accounts: []domain.FinanceAccount{
			{ID: "acc-p2-b", PluggyAccountID: "p2-b", InstitutionName: "Itaú", AccountType: domain.AccountTypeBank, Name: "Conta", Balance: 5000},
			{ID: "acc-p2-c", PluggyAccountID: "p2-c", InstitutionName: "Itaú", AccountType: domain.AccountTypeCredit, Name: "Cartão", Balance: -1000},
		},
		Transactions: []domain.FinanceTransaction{
			{ID: "tx-p2-trip", AccountID: "acc-p2-c", PluggyTransactionID: "p2-t1", Description: "Hotel Gramado", Amount: -1200, TransactionType: domain.TxDebit, Category: "Viagem", OccurredAt: now.AddDate(0, 0, -1)},
			{ID: "tx-p2-iof", AccountID: "acc-p2-c", PluggyTransactionID: "p2-t2", Description: "IOF Compra Internacional", Amount: -45, TransactionType: domain.TxDebit, Category: "Taxas", OccurredAt: now},
			{ID: "tx-p2-fee", AccountID: "acc-p2-b", PluggyTransactionID: "p2-t3", Description: "Tarifa Pacote Serviços", Amount: -35, TransactionType: domain.TxDebit, Category: "Taxas", OccurredAt: now},
			{ID: "tx-p2-nf", AccountID: "acc-p2-c", PluggyTransactionID: "p2-t4", Description: "Netflix", Amount: -55.90, TransactionType: domain.TxDebit, Category: "Assinaturas", IsRecurring: true, OccurredAt: now},
			{ID: "tx-p2-max", AccountID: "acc-p2-c", PluggyTransactionID: "p2-t5", Description: "Max HBO", Amount: -39.90, TransactionType: domain.TxDebit, Category: "Assinaturas", IsRecurring: true, OccurredAt: now},
		},
		Investments: []domain.FinanceInvestment{
			{PluggyInvestmentID: "inv-1", InstitutionName: "Itaú", Name: "CDB Liquidez Diária", AssetType: "FIXED_INCOME", Subtype: "CDB", Balance: 12000, AmountOriginal: &orig, LiquidityType: "D+0"},
		},
		Loans: []domain.FinanceLoan{
			{PluggyLoanID: "loan-1", InstitutionName: "Itaú", ProductName: "Financiamento", OutstandingBalance: 2000},
		},
	}
	syncBytes, _ := json.Marshal(syncPayload)
	syncRec := httptest.NewRecorder()
	router.ServeHTTP(syncRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/sync", bytes.NewReader(syncBytes)), userID))
	if syncRec.Code != http.StatusOK {
		t.Fatalf("sync P2 falhou: %d %s", syncRec.Code, syncRec.Body.String())
	}

	// Validar F4: NetWorth = 5000 + 12000 - (1000 + 2000) = 14000
	wRec := httptest.NewRecorder()
	router.ServeHTTP(wRec, withAuth(httptest.NewRequest(http.MethodGet, "/finance/wealth/summary", nil), userID))
	if wRec.Code != http.StatusOK {
		t.Fatalf("wealth summary falhou: %d", wRec.Code)
	}
	var wealth domain.FinanceWealthSummary
	_ = json.Unmarshal(wRec.Body.Bytes(), &wealth)
	if wealth.NetWorth != 14000 || wealth.InvestmentsTotal != 12000 || wealth.LiabilitiesTotal != 3000 {
		t.Fatalf("F4 cálculo patrimonial incorreto: %+v", wealth)
	}

	// Validar histórico gravado
	hRec := httptest.NewRecorder()
	router.ServeHTTP(hRec, withAuth(httptest.NewRequest(http.MethodGet, "/finance/wealth/history?months=6", nil), userID))
	var hist []domain.FinanceNetWorthSnapshot
	_ = json.Unmarshal(hRec.Body.Bytes(), &hist)
	if len(hist) != 1 || hist[0].NetWorth != 14000 {
		t.Fatalf("F4 snapshot mensal incorreto: %+v", hist)
	}

	// Validar F5: Auto-tag aplicada na transação de viagem + limite escopo TAG
	txTagsRec := httptest.NewRecorder()
	router.ServeHTTP(txTagsRec, withAuth(httptest.NewRequest(http.MethodGet, "/finance/transactions/tx-p2-trip/tags", nil), userID))
	var tripTags []domain.FinanceTag
	_ = json.Unmarshal(txTagsRec.Body.Bytes(), &tripTags)
	if len(tripTags) != 1 || tripTags[0].ID != createdTag.ID {
		t.Fatalf("F5 auto-tag não aplicada: %+v", tripTags)
	}

	limRule := domain.FinanceLimitRule{
		ID:           "lim-tag-1",
		UserID:       userID,
		ScopeType:    domain.LimitScopeTag,
		TagID:        createdTag.ID,
		Title:        "Viagem Gramado",
		TargetAmount: 2000,
		IsActive:     true,
	}
	if err := limRepo.UpsertLimit(t.Context(), &limRule); err != nil {
		t.Fatal(err)
	}
	st, err := limRepo.ComputeLimitStatus(t.Context(), userID, limRule, now)
	if err != nil || st.SpentAmount < 1200 {
		t.Fatalf("F5 limite por tag falhou: st=%+v err=%v", st, err)
	}

	// Validar F6: Vazamentos (IOF 45 + Tarifa 35 = 80) + Assinaturas sobrepostas (Streaming Vídeo: Netflix + Max)
	leaksRec := httptest.NewRecorder()
	router.ServeHTTP(leaksRec, withAuth(httptest.NewRequest(http.MethodGet, "/finance/analytics/leaks?months=12", nil), userID))
	if leaksRec.Code != http.StatusOK {
		t.Fatalf("leaks audit falhou: %d", leaksRec.Code)
	}
	var leaks domain.FinanceLeaksReport
	_ = json.Unmarshal(leaksRec.Body.Bytes(), &leaks)
	if leaks.Total12M != 80 || len(leaks.OverlappingSubscriptions) != 1 {
		t.Fatalf("F6 leaks inesperado: %+v", leaks)
	}
}
