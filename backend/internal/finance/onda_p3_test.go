package finance_test

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/calendar"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/finance"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
)

func TestOndaP3_ReceiptsTax_PayableBills_And_FinanceCalendar(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "p3_finance.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })

	userID := "user-p3-test"
	userRepo := repository.NewUserRepository(db)
	if err := userRepo.Create(&domain.User{
		ID:        userID,
		Name:      "P3 User",
		Email:     "p3@test.com",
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

	now := time.Now().UTC()
	dueDate := now.AddDate(0, 0, 2)
	dueStr := dueDate.Format("2006-01-02")
	if dueDate.Month() != now.Month() || dueDate.Year() != now.Year() {
		// Virada de mês: mantém o vencimento no mês corrente (>= hoje) para
		// calcular o Safe-to-Spend mensal e permanecer na janela de projeção.
		dueStr = now.Format("2006-01-02")
	}

	// 1. Sync inicial com saldo R$ 2.000, cartão e consulta médica
	syncPayload := domain.FinanceSyncPayload{
		PluggyItemID:    "item-p3",
		InstitutionName: "Itaú",
		Accounts: []domain.FinanceAccount{
			{ID: "acc-p3-b", PluggyAccountID: "p3-b", InstitutionName: "Itaú", AccountType: domain.AccountTypeBank, Name: "CC", Balance: 2000},
			{ID: "acc-p3-c", PluggyAccountID: "p3-c", InstitutionName: "Itaú", AccountType: domain.AccountTypeCredit, Name: "Card", Balance: -200, ClosingDay: new(int), DueDay: new(int)},
		},
		Transactions: []domain.FinanceTransaction{
			{ID: "tx-p3-med", AccountID: "acc-p3-b", PluggyTransactionID: "p3-t1", Description: "Consulta Clínica Médica", Amount: -350, TransactionType: domain.TxDebit, Category: "Saúde", OccurredAt: now},
		},
	}
	*syncPayload.Accounts[1].ClosingDay = 5
	*syncPayload.Accounts[1].DueDay = 12
	syncBytes, _ := json.Marshal(syncPayload)
	syncRec := httptest.NewRecorder()
	router.ServeHTTP(syncRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/sync", bytes.NewReader(syncBytes)), userID))
	if syncRec.Code != http.StatusOK {
		t.Fatalf("sync P3 falhou: %d", syncRec.Code)
	}

	// 2. F8: Upload >5MB deve falhar; upload válido PNG funciona e entra no ZIP IRPF
	bigReq := withAuth(httptest.NewRequest(http.MethodPost, "/finance/transactions/tx-p3-med/receipts", bytes.NewReader(bytes.Repeat([]byte("a"), domain.MaxFinanceReceiptBytes+10))), userID)
	bigReq.Header.Set("Content-Type", "image/png")
	bigRec := httptest.NewRecorder()
	router.ServeHTTP(bigRec, bigReq)
	if bigRec.Code != http.StatusBadRequest {
		t.Fatalf("F8 deveria rejeitar arquivo > 5MB, obteve %d", bigRec.Code)
	}

	pngReq := withAuth(httptest.NewRequest(http.MethodPost, "/finance/transactions/tx-p3-med/receipts", bytes.NewReader([]byte("fake-png-bytes"))), userID)
	pngReq.Header.Set("Content-Type", "image/png")
	pngRec := httptest.NewRecorder()
	router.ServeHTTP(pngRec, pngReq)
	if pngRec.Code != http.StatusCreated {
		t.Fatalf("F8 upload válido falhou: %d %s", pngRec.Code, pngRec.Body.String())
	}

	taxRec := httptest.NewRecorder()
	router.ServeHTTP(taxRec, withAuth(httptest.NewRequest(http.MethodGet, "/finance/tax/summary?year="+now.Format("2006"), nil), userID))
	var taxSum domain.FinanceTaxSummary
	_ = json.Unmarshal(taxRec.Body.Bytes(), &taxSum)
	if taxSum.TotalDeductible != 350 || taxSum.MissingReceipts != 0 {
		t.Fatalf("F8 resumo IRPF incorreto: %+v", taxSum)
	}

	zipRec := httptest.NewRecorder()
	router.ServeHTTP(zipRec, withAuth(httptest.NewRequest(http.MethodGet, "/finance/tax/export?year="+now.Format("2006"), nil), userID))
	if zipRec.Code != http.StatusOK {
		t.Fatalf("F8 ZIP falhou: %d", zipRec.Code)
	}
	zr, err := zip.NewReader(bytes.NewReader(zipRec.Body.Bytes()), int64(zipRec.Body.Len()))
	if err != nil || len(zr.File) < 2 {
		t.Fatalf("F8 ZIP inválido: err=%v files=%d", err, len(zr.File))
	}

	// 3. F9: Parse & cadastro de boleto R$ 500 -> Safe-to-Spend deve abater 500 -> projeção na Agenda
	billBody, _ := json.Marshal(domain.FinancePayableBill{
		Title:      "Condomínio",
		IssuerName: "Adm Predial",
		Amount:     500,
		DueDate:    dueStr,
		Source:     "GMAIL",
	})
	billRec := httptest.NewRecorder()
	router.ServeHTTP(billRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/bills-payable", bytes.NewReader(billBody)), userID))
	if billRec.Code != http.StatusCreated {
		t.Fatalf("F9 criar boleto falhou: %d %s", billRec.Code, billRec.Body.String())
	}
	var createdBill domain.FinancePayableBill
	_ = json.Unmarshal(billRec.Body.Bytes(), &createdBill)

	summaryAfterBill, _ := finRepo.GetFinancialSummary(t.Context(), userID, now)
	// Saldo 2000 - Fatura 200 - Boleto 500 = 1300
	if summaryAfterBill.ProjectedLeftover != 1300 {
		t.Fatalf("F9 Safe-to-Spend deveria abater boleto pendente (1300), obteve %.2f", summaryAfterBill.ProjectedLeftover)
	}

	// 4. F12: Evento projetado na Agenda é idempotente e NÃO bloqueia CheckConflict
	calSyncRec := httptest.NewRecorder()
	router.ServeHTTP(calSyncRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/calendar/sync-now", nil), userID))
	if calSyncRec.Code != http.StatusOK {
		t.Fatalf("F12 sync-now falhou: %d", calSyncRec.Code)
	}
	evRepo := calendar.NewEventRepository(db)
	dueDayStart, _ := time.Parse("2006-01-02", dueStr)
	conf, err := evRepo.CheckConflict(userID, dueDayStart.Add(10*time.Hour), dueDayStart.Add(11*time.Hour), "")
	if err != nil || conf.HasConflict {
		t.Fatalf("F12 evento financeiro não pode bloquear reunião/Booking: %+v (err=%v)", conf, err)
	}

	// 5. F9 Reconciliação automática: ao cair débito de -500, boleto vira PAID e evento atualiza para "✅ Pago"
	paySync := domain.FinanceSyncPayload{
		PluggyItemID: "item-p3",
		Transactions: []domain.FinanceTransaction{
			{ID: "tx-p3-paybill", AccountID: "acc-p3-b", PluggyTransactionID: "p3-t2", Description: "Pgto Condomínio", Amount: -500, TransactionType: domain.TxDebit, Category: "Casa", OccurredAt: now},
		},
	}
	payBytes, _ := json.Marshal(paySync)
	payRec := httptest.NewRecorder()
	router.ServeHTTP(payRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/sync", bytes.NewReader(payBytes)), userID))
	if payRec.Code != http.StatusOK {
		t.Fatalf("F9 sync pagamento falhou: %d", payRec.Code)
	}

	billsListRec := httptest.NewRecorder()
	router.ServeHTTP(billsListRec, withAuth(httptest.NewRequest(http.MethodGet, "/finance/bills-payable?status=PAID", nil), userID))
	var paidBills []domain.FinancePayableBill
	_ = json.Unmarshal(billsListRec.Body.Bytes(), &paidBills)
	if len(paidBills) != 1 || paidBills[0].ID != createdBill.ID {
		t.Fatalf("F9 reconciliação automática falhou: %+v", paidBills)
	}

	evList, _ := evRepo.ListByUser(userID, dueDayStart.AddDate(0, 0, -1), dueDayStart.AddDate(0, 0, 2))
	foundPaidTitle := false
	for _, ev := range evList {
		if strings.Contains(ev.Title, "✅ Pago") && strings.Contains(ev.Title, "Condomínio") {
			foundPaidTitle = true
			break
		}
	}
	if !foundPaidTitle {
		t.Fatalf("F12 evento na Agenda não foi atualizado para '✅ Pago': %+v", evList)
	}
}
