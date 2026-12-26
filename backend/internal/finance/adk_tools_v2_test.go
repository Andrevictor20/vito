package finance

import (
	"context"
	"testing"
	"time"
)

func TestADKToolsV2_PulseQuerySimulateObligationsSpikeAndRule(t *testing.T) {
	db, userID := openFinanceTestDB(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC)

	seedAccount(t, db, "acc_nu_bank", userID, "Nubank", "BANK", "Conta Nubank", 3165)
	seedAccount(t, db, "acc_nu_card", userID, "Nubank", "CREDIT", "Gold", 0)
	_, _ = db.Exec(`UPDATE finance_accounts SET closing_day = 8, available_credit_limit = 5000 WHERE id = 'acc_nu_card'`)
	_, _ = db.Exec(`
		INSERT INTO finance_credit_bills (id, user_id, account_id, due_date, total_amount, status, created_at, updated_at)
		VALUES ('b1', ?, 'acc_nu_card', '2026-12-25', 1112.00, 'OPEN', ?, ?)
	`, userID, now.Format(time.RFC3339), now.Format(time.RFC3339))

	// Gastos reais + 1 transferência interna + 1 pagamento de fatura (não podem inflar!)
	seedTx(t, db, "e1", userID, "acc_nu_card", "DI *Uberrides", 25.00, "DEBIT", "Transporte", now.Add(-48*time.Hour))
	seedTx(t, db, "e2", userID, "acc_nu_card", "IFD*Jantar", 35.00, "DEBIT", "Restaurantes", now.Add(-24*time.Hour))
	seedTx(t, db, "e3", userID, "acc_nu_card", "Amazon Prime", 1200.00, "DEBIT", "Shopping", now.Add(-12*time.Hour))
	seedTx(t, db, "tr1", userID, "acc_nu_bank", "Transferência interna", 500.00, "DEBIT", "Transfer", now.Add(-10*time.Hour))
	seedTx(t, db, "bp1", userID, "acc_nu_bank", "Pagamento de fatura", 800.00, "DEBIT", "Other", now.Add(-8*time.Hour))

	if _, err := ReconcileUserWindow(ctx, db, userID, ReconcileOptions{WindowDays: 90, Now: now}); err != nil {
		t.Fatalf("reconcile: %v", err)
	}
	tools := NewFinanceADKToolsV2(db)

	pulse, err := tools.GetPulse(ctx, userID, now)
	if err != nil {
		t.Fatalf("GetPulse: %v", err)
	}
	if pulse.FreeBalanceCents != (316500 - 111200) {
		t.Fatalf("FreeBalanceCents=%d (want %d)", pulse.FreeBalanceCents, 316500-111200)
	}
	if pulse.SpentMonthCents != 126000 {
		t.Fatalf("SpentMonthCents=%d (want 126000; neutral tx devem ser zeradas)", pulse.SpentMonthCents)
	}

	rows, err := tools.Query(ctx, userID, FinanceQueryFilters{GroupBy: "category"})
	if err != nil {
		t.Fatalf("Query: %v", err)
	}
	if len(rows) == 0 {
		t.Fatalf("esperava linhas em Query")
	}

	sim, err := tools.SimulatePurchase(ctx, userID, 60000, 3, "Kabum", now)
	if err != nil {
		t.Fatalf("SimulatePurchase: %v", err)
	}
	if sim.InstallmentAmountCents != 20000 || !sim.FitsComfortably {
		t.Fatalf("simulação inesperada: %+v", sim)
	}

	obs, err := tools.GetObligations(ctx, userID, 14, now)
	if err != nil {
		t.Fatalf("GetObligations: %v", err)
	}
	if len(obs) == 0 {
		t.Fatalf("esperava ao menos 1 obrigação")
	}

	spikes, err := tools.ExplainSpike(ctx, userID, now.AddDate(0, 0, -5).Format(time.RFC3339), now.AddDate(0, 0, 1).Format(time.RFC3339))
	if err != nil {
		t.Fatalf("ExplainSpike: %v", err)
	}
	if len(spikes) == 0 || spikes[0].AmountCents != 120000 {
		t.Fatalf("esperava pico de 120000, veio %+v", spikes)
	}

	updated, err := EnrichTransactionsWithReceipts(ctx, db, userID, []GmailReceiptCandidate{
		{StoreHint: "Amazon", ItemSummary: "Teclado Mecânico Keychron", AmountCents: 120000, OccurredAt: now.Add(-11 * time.Hour)},
	})
	if err != nil || updated != 1 {
		t.Fatalf("receipt enrich updated=%d err=%v", updated, err)
	}

	_, _, err = tools.UpsertRule(ctx, userID, FinanceRule{
		MatchType:     "merchant",
		MatchValue:    "uber",
		SetCategoryPT: "Compras",
	}, now)
	if err != nil {
		t.Fatalf("UpsertRule: %v", err)
	}
	var cat string
	_ = db.QueryRow(`SELECT category_pt FROM enriched_transactions WHERE pluggy_tx_id = 'ptx_e1'`).Scan(&cat)
	if cat != "Compras" {
		t.Fatalf("esperava regra retroativa atualizar categoria para Compras, veio %q", cat)
	}
}
