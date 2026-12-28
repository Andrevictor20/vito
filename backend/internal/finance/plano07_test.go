package finance

import (
	"bytes"
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"testing"
	"time"

	_ "modernc.org/sqlite"
)

func openPlano07TestDB(t *testing.T) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	migrationsDir := filepath.Join("..", "platform", "database", "migrations")
	for _, name := range []string{
		"001_initial_schema.sql",
		"011_vito2_finance_reconciler_and_plans_views.sql",
		"012_finance_recurring_bills.sql",
		"018_vito2_finance_installments_goals_and_review_queue.sql",
	} {
		raw, err := os.ReadFile(filepath.Join(migrationsDir, name))
		if err != nil {
			t.Fatalf("read migration %s: %v", name, err)
		}
		if _, err := db.Exec(string(raw)); err != nil {
			t.Fatalf("exec migration %s: %v", name, err)
		}
	}
	return db
}

func TestParseInstallmentPTBR_AndFalsePositives(t *testing.T) {
	cases := []struct {
		desc          string
		merchant      string
		pluggyCur     int
		pluggyTot     int
		wantOK        bool
		wantCur       int
		wantTot       int
	}{
		{"NOTEBOOK DELL PARC 03/10", "Dell", 0, 0, true, 3, 10},
		{"COMPRA 2 DE 6 LOJA X", "Loja X", 0, 0, true, 2, 6},
		{"AMAZON 04/12", "Amazon", 0, 0, true, 4, 12},
		{"PIX 03/10 JOAO", "Joao", 0, 0, false, 0, 0},          // falso positivo: data
		{"BOLETO REF 10/11", "Energia", 0, 0, false, 0, 0},     // falso positivo: data
		{"DATA 12/05/2026 COMPRA", "Mercado", 0, 0, false, 0, 0},
		{"QUALQUER COISA", "Apple", 5, 12, true, 5, 12},        // precedência Pluggy
	}
	for _, tc := range cases {
		got, ok := ParseInstallmentPTBR(tc.desc, tc.merchant, tc.pluggyCur, tc.pluggyTot)
		if ok != tc.wantOK {
			t.Errorf("%q: ok=%v, want %v (got=%+v)", tc.desc, ok, tc.wantOK, got)
			continue
		}
		if ok && (got.Current != tc.wantCur || got.Total != tc.wantTot) {
			t.Errorf("%q: got %d/%d, want %d/%d", tc.desc, got.Current, got.Total, tc.wantCur, tc.wantTot)
		}
	}
}

func TestPlano07_UpcomingMonths_NoDuplication(t *testing.T) {
	ctx := context.Background()
	db := openPlano07TestDB(t)
	now := time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)
	u := "u1"

	// Cria plano Pluggy (Apple 6x de R$ 200, já na parcela 2)
	_, err := db.Exec(`
		INSERT INTO finance_accounts (id, user_id, pluggy_account_id, institution_name, account_type, name, balance, updated_at)
		VALUES ('acc1', ?, 'pa1', 'Nubank', 'CREDIT', 'Nubank', 500, '2026-12-01')
	`, u)
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(`
		INSERT INTO finance_installment_plans (id, user_id, account_id, plan_key, merchant_name, installment_count, installment_amount, total_amount, source, created_at, updated_at)
		VALUES ('p1', ?, 'acc1', 'k1', 'Apple', 6, 200, 1200, 'PLUGGY', '2026-12-01', '2026-12-01')
	`, u)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = db.Exec(`
		INSERT INTO finance_transactions (id, user_id, account_id, pluggy_transaction_id, description, amount, type, date, installment_number, total_installments, installment_plan_id, created_at)
		VALUES ('t1', ?, 'acc1', 'ptx1', 'APPLE 02/06', -200, 'DEBIT', '2026-12-10', 2, 6, 'p1', '2026-12-10')
	`, u)
	// Mesmo grupo em enriched_transactions (NÃO pode duplicar!)
	gid := buildInstallmentGroupID(CleanMerchantNamePTBR("Apple"), 6)
	_, _ = db.Exec(`
		INSERT INTO enriched_transactions (pluggy_tx_id, user_id, account_id, account_type, date, amount_cents, flow_type, net_amount_cents, merchant_clean, category_pt, installment_current, installment_total, installment_group_id, space_scope, is_mine, updated_at)
		VALUES ('ptx1', ?, 'acc1', 'CREDIT', '2026-12-10', 20000, 'expense', 20000, 'Apple', 'Eletrônicos', 2, 6, ?, 'personal', 1, '2026-12-10')
	`, u, gid)
	// Conta fixa
	_, err = db.Exec(`
		INSERT INTO finance_recurring_bills (id, user_id, name, merchant_key, expected_amount_cents, due_day, status, created_at, updated_at)
		VALUES ('rb1', ?, 'Internet', 'internet', 12000, 10, 'active', '2026-12-01', '2026-12-01')
	`, u)
	if err != nil {
		t.Fatal(err)
	}
	// Contas fixas duplicadas (mesmo valor, vencimento próximo): só pode entrar o label mais descritivo
	_, err = db.Exec(`
		INSERT INTO finance_recurring_bills (id, user_id, name, merchant_key, expected_amount_cents, due_day, status, created_at, updated_at)
		VALUES ('rb2', ?, 'Pagto Debito Automatico', 'pagto debito automatico', 22241, 15, 'active', '2026-12-01', '2026-12-01'),
		       ('rb3', ?, 'cp parc shopping inter', 'cp parc shopping inter', 22241, 16, 'active', '2026-12-01', '2026-12-01')
	`, u, u)
	if err != nil {
		t.Fatal(err)
	}

	resp, err := BuildUpcomingMonthsProjection(ctx, db, u, 3, "personal", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(resp.Months) != 3 {
		t.Fatalf("len=%d want 3", len(resp.Months))
	}
	// Esperado: R$ 200 (parcela) + R$ 120 (internet) + R$ 222,41 (cp parc shopping inter deduplicado)
	if resp.Months[0].InstallmentsCents != 20000 {
		t.Fatalf("duplicou parcela! got %d want 20000", resp.Months[0].InstallmentsCents)
	}
	if resp.Months[0].RecurringBillsCents != 34241 {
		t.Fatalf("recurring=%d want 34241", resp.Months[0].RecurringBillsCents)
	}
	if resp.Months[0].TotalCommittedCents != 54241 {
		t.Fatalf("total=%d want 54241", resp.Months[0].TotalCommittedCents)
	}
}

func TestPlano07_ThirdPartyCard_BestCard_AndSettlement(t *testing.T) {
	ctx := context.Background()
	db := openPlano07TestDB(t)
	u := "u1"
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)

	_, _ = db.Exec(`
		INSERT INTO finance_accounts (id, user_id, pluggy_account_id, institution_name, account_type, name, credit_limit, balance, updated_at)
		VALUES
		  ('card_mae', ?, 'p_mae', 'Inter', 'CREDIT', 'Inter Mae', 5000, 1000, '2026-12-01'),
		  ('card_nu', ?, 'p_nu', 'Nubank', 'CREDIT', 'Nubank', 8000, 500, '2026-12-01'),
		  ('card_c6', ?, 'p_c6', 'C6 Bank', 'CREDIT', 'C6', 6000, 500, '2026-12-01')
	`, u, u, u)

	_, err := UpsertCardPrefs(ctx, db, u, CardPref{AccountID: "card_mae", IsThirdPartyCard: true, ClosingDay: 1, DueDay: 10})
	if err != nil {
		t.Fatal(err)
	}
	_, _ = UpsertCardPrefs(ctx, db, u, CardPref{AccountID: "card_nu", ClosingDay: 9, DueDay: 17}) // acabou de fechar: maior prazo
	_, _ = UpsertCardPrefs(ctx, db, u, CardPref{AccountID: "card_c6", ClosingDay: 12, DueDay: 19})

	best, err := RecommendBestCardToday(ctx, db, u, 50000, now)
	if err != nil {
		t.Fatal(err)
	}
	if best.AccountID != "card_nu" {
		t.Fatalf("best card=%s want card_nu", best.AccountID)
	}

	// Compras no cartão da mãe
	_, _ = db.Exec(`
		INSERT INTO enriched_transactions (pluggy_tx_id, user_id, account_id, account_type, date, amount_cents, flow_type, net_amount_cents, merchant_clean, category_pt, space_scope, is_mine, updated_at)
		VALUES
		  ('tx_a', ?, 'card_mae', 'CREDIT', '2026-12-05', 18000, 'expense', 18000, 'Amazon', 'Compras', 'personal', 1, '2026-12-05'),
		  ('tx_b', ?, 'card_mae', 'CREDIT', '2026-12-06', 42000, 'expense', 42000, 'Farmacia', 'Saúde', 'personal', 0, '2026-12-06')
	`, u, u)
	_, _, _ = PostReconcileV3Hook(ctx, db, u, now)

	var flowB string
	var netB int64
	_ = db.QueryRow(`SELECT flow_type, net_amount_cents FROM enriched_transactions WHERE pluggy_tx_id='tx_b'`).Scan(&flowB, &netB)
	if flowB != FlowThirdPartyExcluded || netB != 0 {
		t.Fatalf("tx_b deveria ser excluída do Saldo livre: flow=%s net=%d", flowB, netB)
	}

	settle, err := BuildThirdPartySettlement(ctx, db, u, "card_mae", "2026-12")
	if err != nil {
		t.Fatal(err)
	}
	if settle.MineTotalCents != 18000 || settle.OthersTotalCents != 42000 {
		t.Fatalf("settlement inesperado: %+v", settle)
	}
}

func TestPlano07_ReviewQueueMerge_Alerts_Goals_Retro_AndAES(t *testing.T) {
	ctx := context.Background()
	db := openPlano07TestDB(t)
	u := "u1"
	now := time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)

	// Merge automático (IFD*BURGER ↔ iFood, ±1 centavo, ≤72h)
	_, _ = db.Exec(`
		INSERT INTO enriched_transactions (pluggy_tx_id, user_id, account_id, account_type, date, amount_cents, flow_type, net_amount_cents, merchant_clean, category_pt, space_scope, is_mine, is_recurring, tax_deductible, updated_at)
		VALUES
		  ('p_ifood', ?, 'acc1', 'CREDIT', '2026-12-14T19:00:00Z', 4501, 'expense', 4501, 'IFD*BURGER', 'Outros', 'personal', 1, 0, 0, '2026-12-14'),
		  ('p_sal',   ?, 'acc1', 'BANK',   '2026-12-01T10:00:00Z', 500000, 'income', 500000, 'Empresa', 'Salário', 'personal', 1, 0, 0, '2026-12-01'),
		  ('p_med',   ?, 'acc1', 'BANK',   '2026-12-02T10:00:00Z', 26000, 'expense', 26000, 'Restaurante X', 'Restaurante', 'personal', 1, 0, 1, '2026-12-02'),
		  ('p_net_prev', ?, 'acc1', 'BANK', '2026-11-10T10:00:00Z', 11900, 'expense', 11900, 'Vivo Fibra', 'Contas', 'personal', 1, 1, 0, '2026-11-10'),
		  ('p_net_cur',  ?, 'acc1', 'BANK', '2026-12-10T10:00:00Z', 13900, 'expense', 13900, 'Vivo Fibra', 'Contas', 'personal', 1, 1, 0, '2026-12-10')
	`, u, u, u, u, u)

	_, err := EnqueuePendingReview(ctx, db, u, PendingReviewItem{
		Source:         "voice",
		RawDescription: "iFood burger",
		AmountCents:    4500,
		CategoryPT:     "Alimentação",
		OccurredAt:     "2026-12-14T18:00:00Z",
		SpaceScope:     "personal",
	})
	if err != nil {
		t.Fatal(err)
	}
	merged, err := MergePendingReviewsWithPluggy(ctx, db, u)
	if err != nil || merged != 1 {
		t.Fatalf("merged=%d err=%v want 1", merged, err)
	}
	var catAfter string
	_ = db.QueryRow(`SELECT category_pt FROM enriched_transactions WHERE pluggy_tx_id='p_ifood'`).Scan(&catAfter)
	if catAfter != "Alimentação" {
		t.Fatalf("categoria preservada errada: %q", catAfter)
	}

	// Alertas de teto 80% / deduplicação
	_, err = UpsertBudgetAlert(ctx, db, u, "Restaurante", 30000, 80)
	if err != nil {
		t.Fatal(err)
	}
	trigs, err := EvaluateBudgetAlerts(ctx, db, u, now)
	if err != nil || len(trigs) != 1 || trigs[0].Level != 80 {
		t.Fatalf("triggers=%+v err=%v", trigs, err)
	}
	trigs2, _ := EvaluateBudgetAlerts(ctx, db, u, now)
	if len(trigs2) != 0 {
		t.Fatalf("esperava deduplicação do alerta, got %+v", trigs2)
	}

	// Reajuste em assinatura recorrente
	hikes, err := DetectRecurringPriceHikes(ctx, db, u, now)
	if err != nil || len(hikes) != 1 || hikes[0].DeltaCents != 2000 {
		t.Fatalf("hikes=%+v err=%v", hikes, err)
	}

	// Meta + Reserva de emergência
	g, err := CreateGoal(ctx, db, u, FinanceGoal{Title: "Reserva", TargetCents: 1500000, CurrentCents: 300000})
	if err != nil || g.ProgressPct != 20 {
		t.Fatalf("goal=%+v err=%v", g, err)
	}
	sug, err := SuggestEmergencyFund(ctx, db, u, now)
	if err != nil || sug.SuggestedTargetCents <= 0 {
		t.Fatalf("suggestion=%+v err=%v", sug, err)
	}

	// Retrospectiva + tax_deductible
	rep, err := BuildRetrospective(ctx, db, u, "2026-12", "personal", now)
	if err != nil || rep.TaxDeductibleCents != 26000 || rep.IncomeCents != 500000 {
		t.Fatalf("retro=%+v err=%v", rep, err)
	}

	// Backup AES-256-GCM
	blob, err := ExportEncryptedBackup(ctx, db, u, "senha-forte-123")
	if err != nil {
		t.Fatal(err)
	}
	plain, err := DecryptAES256GCM(blob, "senha-forte-123")
	if err != nil || !bytes.Contains(plain, []byte("Reserva")) {
		t.Fatalf("decrypt falhou: err=%v len=%d", err, len(plain))
	}
	if _, err := DecryptAES256GCM(blob, "senha-errada-999"); err == nil {
		t.Fatalf("esperava erro com senha incorreta")
	}
}
