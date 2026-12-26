package finance

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func openFinanceTestDB(t *testing.T) (*sql.DB, string) {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), "finance_reconciler.db"))
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	userID := "usr_rec_1"
	now := time.Now().UTC().Format(time.RFC3339)
	if _, err := db.Exec(`INSERT INTO users (id, email, name, password_hash, created_at, updated_at) VALUES (?, 'a@b.com', 'Andre Silva', 'hash', ?, ?)`, userID, now, now); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	return db, userID
}

func seedAccount(t *testing.T, db *sql.DB, id, userID, inst, accType, name string, bal float64) {
	t.Helper()
	now := time.Now().UTC().Format(time.RFC3339)
	_, err := db.Exec(`
		INSERT INTO finance_accounts (id, user_id, pluggy_account_id, institution_name, account_type, name, balance, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`, id, userID, "pluggy_"+id, inst, accType, name, bal, now)
	if err != nil {
		t.Fatalf("seed account %s: %v", id, err)
	}
}

func seedTx(t *testing.T, db *sql.DB, id, userID, accID, desc string, amount float64, txType, cat string, at time.Time) {
	t.Helper()
	now := time.Now().UTC().Format(time.RFC3339)
	_, err := db.Exec(`
		INSERT INTO finance_transactions (id, user_id, account_id, pluggy_transaction_id, description, amount, transaction_type, category, occurred_at, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, id, userID, accID, "ptx_"+id, desc, amount, txType, cat, at.UTC().Format(time.RFC3339), now)
	if err != nil {
		t.Fatalf("seed tx %s: %v", id, err)
	}
}

func TestReconciler_PipelinePrecedencePairingAndHygiene(t *testing.T) {
	db, userID := openFinanceTestDB(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)

	seedAccount(t, db, "acc_nu_bank", userID, "Nu Pagamentos S.A.", "BANK", "Conta Nubank", 2500)
	seedAccount(t, db, "acc_inter_bank", userID, "Banco Inter S.A.", "BANK", "Conta Inter", 500)
	seedAccount(t, db, "acc_nu_card", userID, "Nu Pagamentos S.A.", "CREDIT", "Gold", 0)

	// 1. Bill payment pair (BANK DEBIT 1000.00 vs CREDIT CREDIT 1000.01 dentro de 72h)
	seedTx(t, db, "t1", userID, "acc_nu_bank", "Pagamento de fatura", 1000.00, "DEBIT", "Other", now.Add(-48*time.Hour))
	seedTx(t, db, "t2", userID, "acc_nu_card", "Pagamento recebido", 1000.01, "CREDIT", "Other", now.Add(-12*time.Hour))

	// 2. Internal transfer pair (BANK A DEBIT 300.00 vs BANK B CREDIT 300.00 dentro de 48h)
	seedTx(t, db, "t3", userID, "acc_nu_bank", "Pix enviado", 300.00, "DEBIT", "Transfer", now.Add(-30*time.Hour))
	seedTx(t, db, "t4", userID, "acc_inter_bank", "Pix recebido", 300.00, "CREDIT", "Transfer", now.Add(-10*time.Hour))

	// 3. Internal transfer fallback por CPF do titular (apenas 1 ponta)
	seedTx(t, db, "t5", userID, "acc_nu_bank", "Pix enviado para 123.456.789-01", 150.00, "DEBIT", "Transfer", now.Add(-5*time.Hour))

	// 4. Higiene merchant + categoria PT-BR
	seedTx(t, db, "t6", userID, "acc_nu_card", "DI *Uberrides", 23.95, "DEBIT", "Taxi and Ride-Hailing", now.Add(-3*time.Hour))
	seedTx(t, db, "t7", userID, "acc_nu_card", "IFD*Restaurante Bom", 48.50, "DEBIT", "Restaurants", now.Add(-2*time.Hour))

	// 5. Regra do usuário tem precedência máxima sobre t6/uber-like
	seedTx(t, db, "t8", userID, "acc_nu_card", "ESPECIAL WORK SHOP", 120.00, "DEBIT", "Shopping", now.Add(-1*time.Hour))
	recTrue := true
	if _, err := UpsertFinanceRule(ctx, db, FinanceRule{
		UserID:         userID,
		MatchType:      "merchant",
		MatchValue:     "especial work",
		SetCategoryPT:  "Educação",
		SetIsRecurring: &recTrue,
		SetFlowType:    FlowExpense,
	}); err != nil {
		t.Fatalf("upsert rule: %v", err)
	}

	res, err := ReconcileUserWindow(ctx, db, userID, ReconcileOptions{
		WindowDays:      90,
		Now:             now,
		SelfIdentifiers: []string{"12345678901", "Andre Silva"},
	})
	if err != nil {
		t.Fatalf("reconcile: %v", err)
	}
	if res.Processed != 8 {
		t.Fatalf("esperado 8 processados, veio %d", res.Processed)
	}
	if res.BillPayments < 1 || res.InternalTransfers < 2 || res.RulesApplied < 1 {
		t.Fatalf("resultado inesperado: %+v", res)
	}

	assertEnriched := func(ptxID, wantFlow string, wantNet int64, wantCat, wantMerchant string) {
		t.Helper()
		var flow, cat, merch string
		var net int64
		err := db.QueryRow(`SELECT flow_type, net_amount_cents, category_pt, merchant_clean FROM enriched_transactions WHERE pluggy_tx_id = ?`, ptxID).
			Scan(&flow, &net, &cat, &merch)
		if err != nil {
			t.Fatalf("query %s: %v", ptxID, err)
		}
		if flow != wantFlow || net != wantNet {
			t.Fatalf("%s: flow=%s net=%d (want %s, %d)", ptxID, flow, net, wantFlow, wantNet)
		}
		if wantCat != "" && cat != wantCat {
			t.Fatalf("%s: category_pt=%q (want %q)", ptxID, cat, wantCat)
		}
		if wantMerchant != "" && merch != wantMerchant {
			t.Fatalf("%s: merchant_clean=%q (want %q)", ptxID, merch, wantMerchant)
		}
	}

	assertEnriched("ptx_t1", FlowBillPayment, 0, "", "")
	assertEnriched("ptx_t2", FlowBillPayment, 0, "", "")
	assertEnriched("ptx_t3", FlowInternalTransfer, 0, "", "")
	assertEnriched("ptx_t4", FlowInternalTransfer, 0, "", "")
	assertEnriched("ptx_t5", FlowInternalTransfer, 0, "", "")
	assertEnriched("ptx_t6", FlowExpense, 2395, "Transporte", "Uber")
	assertEnriched("ptx_t7", FlowExpense, 4850, "Alimentação", "iFood")
	assertEnriched("ptx_t8", FlowExpense, 12000, "Educação", "")
}

func TestProactiveAnalyzer_DuplicateSubscriptionHikeAndLiquidityGap(t *testing.T) {
	db, userID := openFinanceTestDB(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)

	seedAccount(t, db, "acc_nu_bank", userID, "Nubank", "BANK", "Conta Nubank", 2600)
	seedAccount(t, db, "acc_inter_bank", userID, "Inter", "BANK", "Conta Inter", 150)
	seedAccount(t, db, "acc_inter_card", userID, "Inter", "CREDIT", "Inter Gold", 0)

	// Fatura Inter vencendo em 4 dias (D-4) acima do saldo Inter (150 < 900).
	if _, err := db.Exec(`
		INSERT INTO finance_credit_bills (id, user_id, account_id, due_date, total_amount, status, created_at, updated_at)
		VALUES ('bill_inter_1', ?, 'acc_inter_card', ?, 900.00, 'OPEN', ?, ?)
	`, userID, now.AddDate(0, 0, 4).Format("2006-01-02"), now.Format(time.RFC3339), now.Format(time.RFC3339)); err != nil {
		t.Fatalf("seed bill: %v", err)
	}

	// Cobrança duplicada (< 15 min)
	seedTx(t, db, "d1", userID, "acc_inter_card", "IFD*Pizza", 49.90, "DEBIT", "Restaurants", now.Add(-1*time.Hour))
	seedTx(t, db, "d2", userID, "acc_inter_card", "IFD*Pizza", 49.90, "DEBIT", "Restaurants", now.Add(-52*time.Minute))

	// Reajuste de assinatura (Spotify 21.90 -> 26.90, 30 dias)
	seedTx(t, db, "s1", userID, "acc_inter_card", "Spotify", 21.90, "DEBIT", "Subscriptions", now.AddDate(0, 0, -31))
	seedTx(t, db, "s2", userID, "acc_inter_card", "Spotify", 26.90, "DEBIT", "Subscriptions", now.AddDate(0, 0, -1))

	if _, err := ReconcileUserWindow(ctx, db, userID, ReconcileOptions{WindowDays: 90, Now: now}); err != nil {
		t.Fatalf("reconcile: %v", err)
	}
	alerts, err := AnalyzeProactiveSignals(ctx, db, userID, now)
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	found := map[string]bool{}
	for _, a := range alerts {
		found[a.Kind] = true
	}
	for _, want := range []string{"duplicate_charge", "subscription_hike", "liquidity_gap"} {
		if !found[want] {
			t.Fatalf("esperava alerta %q, veio %+v", want, alerts)
		}
	}
}
