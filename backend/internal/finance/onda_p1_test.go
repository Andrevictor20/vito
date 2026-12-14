package finance_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/finance"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
)

func setupP1TestEnv(t *testing.T) (*chi.Mux, string, finance.FinanceRepository, finance.FinanceLimitRepository) {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), "p1_finance.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })

	userID := "user-p1-test"
	userRepo := repository.NewUserRepository(db)
	if err := userRepo.Create(&domain.User{
		ID:        userID,
		Name:      "P1 User",
		Email:     "p1@test.com",
		CreatedAt: time.Now().UTC(),
		UpdatedAt: time.Now().UTC(),
	}); err != nil {
		t.Fatal(err)
	}

	finRepo := finance.NewFinanceRepository(db)
	anaRepo := finance.NewFinanceAnalyticsRepository(db)
	limRepo := finance.NewFinanceLimitRepository(db)
	finSvc := finance.NewFinanceService(finRepo, anaRepo)
	limSvc := finance.NewFinanceLimitService(limRepo, finRepo)

	router := chi.NewRouter()
	finance.RegisterRoutes(router, finance.NewFinanceHandler(finSvc), finance.NewFinanceLimitHandler(limSvc), finance.NewFinanceAnalyticsHandler(finSvc))
	return router, userID, finRepo, limRepo
}

func TestOndaP1_AntiDoubleCount_Splits_Reimbursements_ManualWallets_Rollover(t *testing.T) {
	router, userID, finRepo, limRepo := setupP1TestEnv(t)
	now := time.Now().UTC()
	ctx := t.Context()

	// 1. F1: Sync com 2 contas BANK + 1 CREDIT contendo Pix próprio (-500 / +500) e pgto fatura (-300 / +300) + gasto real (-200)
	syncPayload := domain.FinanceSyncPayload{
		PluggyItemID:    "item-p1",
		InstitutionName: "Itaú",
		Accounts: []domain.FinanceAccount{
			{ID: "acc-bank-1", PluggyAccountID: "p-b1", InstitutionName: "Itaú", AccountType: domain.AccountTypeBank, Name: "Itaú CC", Balance: 2000},
			{ID: "acc-bank-2", PluggyAccountID: "p-b2", InstitutionName: "Nubank", AccountType: domain.AccountTypeBank, Name: "Nubank CC", Balance: 1000},
			{ID: "acc-card-1", PluggyAccountID: "p-c1", InstitutionName: "Itaú", AccountType: domain.AccountTypeCredit, Name: "Itaú Card", Balance: -400},
		},
		Transactions: []domain.FinanceTransaction{
			{ID: "tx-pix-out", AccountID: "acc-bank-1", PluggyTransactionID: "ptx-1", Description: "Pix enviada própria", Amount: -500, TransactionType: domain.TxDebit, Category: "Transferências", OccurredAt: now},
			{ID: "tx-pix-in", AccountID: "acc-bank-2", PluggyTransactionID: "ptx-2", Description: "Pix recebida", Amount: 500, TransactionType: domain.TxCredit, Category: "Transferências", OccurredAt: now.Add(15 * time.Minute)},
			{ID: "tx-bill-out", AccountID: "acc-bank-1", PluggyTransactionID: "ptx-3", Description: "Pagamento fatura cartão Itaú", Amount: -300, TransactionType: domain.TxDebit, Category: "Cartão", OccurredAt: now.Add(time.Hour)},
			{ID: "tx-bill-in", AccountID: "acc-card-1", PluggyTransactionID: "ptx-4", Description: "Pagamento efetuado fatura", Amount: 300, TransactionType: domain.TxCredit, Category: "Cartão", OccurredAt: now.Add(2 * time.Hour)},
			{ID: "tx-dinner", AccountID: "acc-card-1", PluggyTransactionID: "ptx-5", Description: "Jantar Restaurante", Amount: -200, TransactionType: domain.TxDebit, Category: "Alimentação", OccurredAt: now.Add(3 * time.Hour)},
		},
	}
	syncBytes, _ := json.Marshal(syncPayload)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/sync", bytes.NewReader(syncBytes)), userID))
	if rec.Code != http.StatusOK {
		t.Fatalf("sync falhou: %d %s", rec.Code, rec.Body.String())
	}

	summary, err := finRepo.GetFinancialSummary(ctx, userID, now)
	if err != nil {
		t.Fatal(err)
	}
	// Apenas os R$ 200 do jantar devem contar como despesa (Pix 500 e fatura 300 excluídos)
	if summary.MonthExpenses != 200 {
		t.Fatalf("F1 falhou: esperava MonthExpenses=200, obteve %.2f", summary.MonthExpenses)
	}
	if summary.MonthIncome != 0 {
		t.Fatalf("F1 falhou: esperava MonthIncome=0 (créditos internos excluídos), obteve %.2f", summary.MonthIncome)
	}

	// 2. F2 Split: dividir Jantar (-200) em Alimentação (120) + Lazer (80)
	badSplitRec := httptest.NewRecorder()
	router.ServeHTTP(badSplitRec, withAuth(httptest.NewRequest(http.MethodPut, "/finance/transactions/tx-dinner/splits", bytes.NewReader([]byte(`{"splits":[{"category":"Alimentação","amount":100}]}`))), userID))
	if badSplitRec.Code != http.StatusBadRequest {
		t.Fatalf("F2 split inválido deveria retornar 400, obteve %d", badSplitRec.Code)
	}
	goodSplitRec := httptest.NewRecorder()
	router.ServeHTTP(goodSplitRec, withAuth(httptest.NewRequest(http.MethodPut, "/finance/transactions/tx-dinner/splits", bytes.NewReader([]byte(`{"splits":[{"category":"Alimentação","amount":120},{"category":"Lazer","amount":80}]}`))), userID))
	if goodSplitRec.Code != http.StatusOK {
		t.Fatalf("F2 split válido falhou: %d %s", goodSplitRec.Code, goodSplitRec.Body.String())
	}

	// 3. F2 Reembolso: adicionar crédito de amigo (R$ 50) no Jantar e validar gasto líquido = 150
	reimbRec := httptest.NewRecorder()
	router.ServeHTTP(reimbRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/transactions/tx-dinner/reimbursements", bytes.NewReader([]byte(`{"reimbursed_amount":50,"note":"Pix amigo"}`))), userID))
	if reimbRec.Code != http.StatusCreated {
		t.Fatalf("F2 reembolso falhou: %d %s", reimbRec.Code, reimbRec.Body.String())
	}
	summaryAfterReimb, err := finRepo.GetFinancialSummary(ctx, userID, now)
	if err != nil {
		t.Fatal(err)
	}
	if summaryAfterReimb.MonthExpenses != 150 {
		t.Fatalf("F2 reembolso líquido falhou: esperava MonthExpenses=150, obteve %.2f", summaryAfterReimb.MonthExpenses)
	}

	// 4. F3 Carteira Manual VR + gasto manual R$ 40
	walletRec := httptest.NewRecorder()
	router.ServeHTTP(walletRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/manual-accounts", bytes.NewReader([]byte(`{"name":"VR Flash","account_subtype":"MEAL_VOUCHER","brand_key":"Flash","balance":500}`))), userID))
	if walletRec.Code != http.StatusCreated {
		t.Fatalf("F3 criar carteira falhou: %d %s", walletRec.Code, walletRec.Body.String())
	}
	var wallet domain.FinanceAccount
	_ = json.Unmarshal(walletRec.Body.Bytes(), &wallet)

	mTxRec := httptest.NewRecorder()
	router.ServeHTTP(mTxRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/manual-transactions", bytes.NewReader([]byte(`{"account_id":"`+wallet.ID+`","description":"Almoço","amount":40,"transaction_type":"DEBIT","category":"Alimentação"}`))), userID))
	if mTxRec.Code != http.StatusCreated {
		t.Fatalf("F3 gasto manual falhou: %d %s", mTxRec.Code, mTxRec.Body.String())
	}
	updatedWallet, err := finRepo.GetAccount(ctx, userID, wallet.ID)
	if err != nil || updatedWallet.Balance != 460 {
		t.Fatalf("F3 saldo carteira esperado 460, obteve %+v (err=%v)", updatedWallet, err)
	}

	// 5. F7 Rollover: gasto mês passado = 250 em limite target=400 -> sobra +150 -> effective_limit = 550
	prevMonth := now.AddDate(0, -1, 0)
	_ = finRepo.UpsertTransactionsBatch(ctx, userID, []domain.FinanceTransaction{
		{ID: "tx-prev-1", AccountID: "acc-bank-1", PluggyTransactionID: "ptx-prev-1", Description: "Mercado mês passado", Amount: -250, TransactionType: domain.TxDebit, Category: "Mercado", OccurredAt: prevMonth},
	})
	rule := &domain.FinanceLimitRule{
		ID:              "lim-rollover-1",
		UserID:          userID,
		ScopeType:       domain.LimitScopeCategory,
		Title:           "Mercado",
		CategoryFilter:  "Mercado",
		PeriodType:      domain.LimitPeriodMonthly,
		TargetAmount:    400,
		IsActive:        true,
		RolloverEnabled: true,
		RolloverMode:    "POSITIVE_ONLY",
	}
	if err := limRepo.UpsertLimit(ctx, rule); err != nil {
		t.Fatal(err)
	}
	st, err := limRepo.ComputeLimitStatus(ctx, userID, *rule, now)
	if err != nil {
		t.Fatal(err)
	}
	if st.RolloverCarry != 150 || st.EffectiveLimit != 550 {
		t.Fatalf("F7 rollover inesperado: carry=%.2f effective=%.2f", st.RolloverCarry, st.EffectiveLimit)
	}
}
