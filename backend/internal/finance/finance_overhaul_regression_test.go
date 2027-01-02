package finance_test

import (
	"database/sql"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/finance"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
)

func openOverhaulTestEnv(t *testing.T, userID string) (*finance.FinanceService, finance.FinanceProRepository, *sql.DB) {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), "overhaul.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })

	if err := repository.NewUserRepository(db).Create(&domain.User{
		ID:        userID,
		Name:      "Test User",
		Email:     userID + "@test.com",
		CreatedAt: time.Now().UTC(),
		UpdatedAt: time.Now().UTC(),
	}); err != nil {
		t.Fatal(err)
	}

	finRepo := finance.NewFinanceRepository(db)
	anaRepo := finance.NewFinanceAnalyticsRepository(db)
	proRepo := finance.NewFinanceProRepository(db)
	finSvc := finance.NewFinanceService(finRepo, anaRepo)
	return finSvc, proRepo, db
}

func TestOverhaul_RejectEmptyGhostConnection(t *testing.T) {
	svc, _, _ := openOverhaulTestEnv(t, "u-ghost")
	err := svc.IngestSyncPayload(t.Context(), "u-ghost", &domain.FinanceSyncPayload{
		PluggyItemID:    "item-empty-1",
		InstitutionName: "Inter",
		Status:          domain.ConnectionStatus("UPDATED"),
		Accounts:        []domain.FinanceAccount{},
	})
	if err == nil {
		t.Fatalf("esperava erro ao ingerir conexão nova com 0 contas")
	}
}

func TestOverhaul_DeleteConnectionAndDeleteAllCascadePreserveManual(t *testing.T) {
	svc, _, db := openOverhaulTestEnv(t, "u-del")
	ctx := t.Context()

	closing := 5
	due := 12
	err := svc.IngestSyncPayload(ctx, "u-del", &domain.FinanceSyncPayload{
		PluggyItemID:    "item-inter",
		InstitutionName: "Inter",
		Status:          domain.ConnectionStatus("UPDATED"),
		Accounts: []domain.FinanceAccount{
			{
				PluggyAccountID: "acc-inter-cc",
				Name:            "Inter Gold",
				AccountType:     domain.AccountType("CREDIT"),
				Balance:         -1250.50,
				CurrencyCode:    "BRL",
				ClosingDay:      &closing,
				DueDay:          &due,
			},
		},
		Transactions: []domain.FinanceTransaction{
			{
				PluggyTransactionID: "tx-inter-1",
				PluggyAccountID:     "acc-inter-cc",
				Description:         "Supermercado",
				Amount:              -200,
				TransactionType:     domain.TransactionType("DEBIT"),
				OccurredAt:          time.Now().UTC(),
			},
		},
	})
	if err != nil {
		t.Fatalf("IngestSyncPayload Inter: %v", err)
	}

	err = svc.IngestSyncPayload(ctx, "u-del", &domain.FinanceSyncPayload{
		PluggyItemID:    "item-nu",
		InstitutionName: "Nubank",
		Status:          domain.ConnectionStatus("UPDATED"),
		Accounts: []domain.FinanceAccount{
			{
				PluggyAccountID: "acc-nu-bank",
				Name:            "Conta Nubank",
				AccountType:     domain.AccountType("BANK"),
				Balance:         800,
				CurrencyCode:    "BRL",
			},
		},
	})
	if err != nil {
		t.Fatalf("IngestSyncPayload Nubank: %v", err)
	}

	// Cria carteira manual que deve ser preservada mesmo ao remover todos os bancos Open Finance.
	if _, err := db.ExecContext(ctx, `
		INSERT INTO finance_accounts (id, user_id, pluggy_account_id, institution_name, account_type, name, balance, currency_code, source, updated_at)
		VALUES ('acc-manual-1', 'u-del', 'manual-1', 'Carteira', 'BANK', 'Carteira Dinheiro', 150, 'BRL', 'MANUAL', ?)
	`, time.Now().UTC()); err != nil {
		t.Fatalf("insert manual wallet: %v", err)
	}

	// Remove individualmente o Inter
	conns, err := svc.ListConnections(ctx, "u-del")
	if err != nil || len(conns) != 2 {
		t.Fatalf("esperava 2 conexões, obteve %d (err=%v)", len(conns), err)
	}
	var interID string
	for _, c := range conns {
		if c.PluggyItemID == "item-inter" {
			interID = c.ID
		}
	}
	if err := svc.DeleteConnection(ctx, "u-del", interID); err != nil {
		t.Fatalf("DeleteConnection Inter: %v", err)
	}

	var txCount int
	_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM finance_transactions WHERE user_id = ?`, "u-del").Scan(&txCount)
	if txCount != 0 {
		t.Fatalf("esperava 0 transações após remover Inter, obteve %d", txCount)
	}

	// Remove todos os bancos restantes
	if err := svc.DeleteAllConnections(ctx, "u-del"); err != nil {
		t.Fatalf("DeleteAllConnections: %v", err)
	}

	connsAfter, _ := svc.ListConnections(ctx, "u-del")
	if len(connsAfter) != 0 {
		t.Fatalf("esperava 0 conexões após DeleteAllConnections, obteve %d", len(connsAfter))
	}
	var openFinanceAccs, manualAccs int
	_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM finance_accounts WHERE user_id = ? AND COALESCE(source,'OPEN_FINANCE') <> 'MANUAL'`, "u-del").Scan(&openFinanceAccs)
	_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM finance_accounts WHERE user_id = ? AND source = 'MANUAL'`, "u-del").Scan(&manualAccs)
	if openFinanceAccs != 0 {
		t.Fatalf("esperava 0 contas Open Finance, obteve %d", openFinanceAccs)
	}
	if manualAccs != 1 {
		t.Fatalf("carteira manual deveria ter sido preservada, obteve %d", manualAccs)
	}
}

func TestOverhaul_CalendarMilestonesRichInternalAndSanitizedExternal(t *testing.T) {
	svc, proRepo, db := openOverhaulTestEnv(t, "u-cal")
	ctx := t.Context()

	closing := 10
	due := 17
	limit := 5000.0
	avail := 3800.0
	err := svc.IngestSyncPayload(ctx, "u-cal", &domain.FinanceSyncPayload{
		PluggyItemID:    "item-card-1",
		InstitutionName: "Nubank",
		Status:          domain.ConnectionStatus("UPDATED"),
		Accounts: []domain.FinanceAccount{
			{
				PluggyAccountID:      "acc-card-1",
				Name:                 "Ultravioleta",
				AccountType:          domain.AccountType("CREDIT"),
				Balance:              -1200.00,
				CreditLimit:          &limit,
				AvailableCreditLimit: &avail,
				CurrencyCode:         "BRL",
				ClosingDay:           &closing,
				DueDay:               &due,
			},
		},
	})
	if err != nil {
		t.Fatalf("IngestSyncPayload: %v", err)
	}

	// Adiciona uma conta fixa em finance_recurring_bills
	if _, err := finance.UpsertManualRecurringBill(ctx, db, finance.RecurringBill{
		UserID:              "u-cal",
		Name:                "Internet Fibra",
		Kind:                "telecom",
		ExpectedAmountCents: 11990,
		DueDay:              15,
		Status:              "active",
	}); err != nil {
		t.Fatalf("UpsertManualRecurringBill: %v", err)
	}

	pusher := &recordingCalendarPusher{}
	if setter, ok := proRepo.(interface {
		SetCalendarPusher(domain.CalendarSyncPusher)
	}); ok {
		setter.SetCalendarPusher(pusher)
	}

	prefs, _ := proRepo.GetCalendarSyncPrefs(ctx, "u-cal")
	prefs.PushToExternalCalendar = true
	prefs.HideAmountsInCalendar = true
	if _, err := proRepo.UpsertCalendarSyncPrefs(ctx, "u-cal", *prefs); err != nil {
		t.Fatalf("UpsertCalendarSyncPrefs: %v", err)
	}

	now := time.Date(2026, 6, 1, 12, 0, 0, 0, time.UTC)
	if _, err := proRepo.ProjectToAgenda(ctx, "u-cal", now); err != nil {
		t.Fatalf("ProjectToAgenda: %v", err)
	}

	// Verifica marcos gerados na Agenda interna do Vito
	rows, err := db.QueryContext(ctx, `SELECT title, description FROM events WHERE user_id = ? AND source = 'vito_finance'`, "u-cal")
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var hasDue, hasClosing, hasBestBuy, hasRecurring, hasRichInternalBRL bool
	for rows.Next() {
		var title, desc string
		if err := rows.Scan(&title, &desc); err != nil {
			t.Fatal(err)
		}
		if strings.Contains(title, "Vencimento fatura") {
			hasDue = true
			if strings.Contains(desc, "R$ 1.200,00") {
				hasRichInternalBRL = true
			}
		}
		if strings.Contains(title, "Fechamento") {
			hasClosing = true
		}
		if strings.Contains(title, "Melhor dia de compra") {
			hasBestBuy = true
		}
		if strings.Contains(title, "Internet Fibra") {
			hasRecurring = true
		}
	}
	if !hasDue || !hasClosing || !hasBestBuy || !hasRecurring {
		t.Fatalf("esperava due=%v closing=%v bestBuy=%v recurring=%v", hasDue, hasClosing, hasBestBuy, hasRecurring)
	}
	if !hasRichInternalBRL {
		t.Fatalf("esperava descrição rica com R$ 1.200,00 na Agenda interna do Vito")
	}

	// Verifica que push externo ocultou R$ quando HideAmountsInCalendar = true
	if len(pusher.pushed) == 0 {
		t.Fatalf("esperava eventos enviados ao pusher externo")
	}
	for _, ev := range pusher.pushed {
		if strings.Contains(ev.Description, "R$") {
			t.Fatalf("evento externo não deve conter R$ quando HideAmountsInCalendar=true: %q", ev.Description)
		}
	}
}
