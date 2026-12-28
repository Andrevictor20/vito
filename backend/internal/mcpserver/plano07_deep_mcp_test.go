package mcpserver

import (
	"context"
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/andrevmp/vito/backend/internal/finance"
	_ "modernc.org/sqlite"
)

func TestMCP_DeepIsolation_Scope_Undo_And_BestCardThirdParty(t *testing.T) {
	ctx := context.Background()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	migrationsDir := filepath.Join("..", "platform", "database", "migrations")
	for _, m := range []string{
		"001_initial_schema.sql",
		"011_vito2_finance_reconciler_and_plans_views.sql",
		"012_finance_recurring_bills.sql",
		"016_vito2_autonomous_action_log_and_undo.sql",
		"018_vito2_finance_installments_goals_and_review_queue.sql",
	} {
		raw, err := os.ReadFile(filepath.Join(migrationsDir, m))
		if err != nil {
			t.Fatalf("read %s: %v", m, err)
		}
		if _, err := db.Exec(string(raw)); err != nil {
			t.Fatalf("exec %s: %v", m, err)
		}
	}

	srv := NewServer(Config{ReadDB: db, WriteDB: db})
	alice := &AuthTokenInfo{UserID: "alice", Scopes: []string{"read"}}
	bob := &AuthTokenInfo{UserID: "bob", Scopes: []string{"read"}}

	_, _ = db.Exec(`
		INSERT INTO finance_accounts (id, user_id, pluggy_account_id, institution_name, account_type, name, credit_limit, balance, updated_at)
		VALUES
		  ('a_inter', 'alice', 'pa1', 'Inter', 'CREDIT', 'Inter Mae', 10000, 0, '2026-12-01'),
		  ('a_nu',    'alice', 'pa2', 'Nubank', 'CREDIT', 'Nubank', 5000, 200, '2026-12-01')
	`)
	_, _ = finance.UpsertCardPrefs(ctx, db, "alice", finance.CardPref{AccountID: "a_inter", IsThirdPartyCard: true, ClosingDay: 1, DueDay: 28})
	_, _ = finance.UpsertCardPrefs(ctx, db, "alice", finance.CardPref{AccountID: "a_nu", ClosingDay: 20, DueDay: 28})

	if _, err := finance.CreateGoal(ctx, db, "alice", finance.FinanceGoal{Title: "Viagem Alice", TargetCents: 800000, CurrentCents: 200000}); err != nil {
		t.Fatal(err)
	}
	if _, err := finance.UpsertBudgetAlert(ctx, db, "alice", "Restaurante", 50000, 80); err != nil {
		t.Fatal(err)
	}
	_, _ = db.Exec(`
		INSERT INTO enriched_transactions (pluggy_tx_id, user_id, account_id, account_type, date, amount_cents, flow_type, net_amount_cents, merchant_clean, category_pt, space_scope, is_mine, tax_deductible, updated_at)
		VALUES
		  ('tx_pf', 'alice', 'a_nu', 'CREDIT', '2026-12-10', 30000, 'expense', 30000, 'Clínica Med', 'Saúde', 'personal', 1, 1, '2026-12-10'),
		  ('tx_pj', 'alice', 'a_nu', 'CREDIT', '2026-12-11', 90000, 'expense', 90000, 'AWS', 'Software', 'business', 1, 1, '2026-12-11')
	`)

	// 1. Melhor cartão ignora cartão de terceiro mesmo com limite maior
	cardRes, isErr, handled := srv.callExtraTool(ctx, alice, "vito_finance_best_card_today", json.RawMessage(`{"amount_cents":100000}`))
	if !handled || isErr {
		t.Fatalf("best_card_today falhou: %+v", cardRes)
	}
	rec, ok := cardRes["recommendation"].(finance.BestCardRecommendation)
	if !ok || rec.AccountID != "a_nu" {
		t.Fatalf("esperava a_nu, obteve %+v", cardRes)
	}

	// 2. Isolamento multi-usuário (Bob não vê metas nem alertas da Alice)
	bobGoalsRes, _, _ := srv.callExtraTool(ctx, bob, "vito_finance_goals", json.RawMessage(`{}`))
	if goals, _ := bobGoalsRes["goals"].([]finance.FinanceGoal); len(goals) != 0 {
		t.Fatalf("vazamento multi-tenant em goals: %+v", goals)
	}
	bobAlertsRes, _, _ := srv.callExtraTool(ctx, bob, "vito_finance_budget_alerts", json.RawMessage(`{}`))
	if alerts, _ := bobAlertsRes["alerts"].([]finance.BudgetAlert); len(alerts) != 0 {
		t.Fatalf("vazamento multi-tenant em budget_alerts: %+v", alerts)
	}

	// 3. Filtro PF vs PJ e tax_deductible na retrospectiva via MCP
	pfRes, _, _ := srv.callExtraTool(ctx, alice, "vito_finance_retrospective", json.RawMessage(`{"period":"2026-12","scope":"personal"}`))
	pjRes, _, _ := srv.callExtraTool(ctx, alice, "vito_finance_retrospective", json.RawMessage(`{"period":"2026-12","scope":"business"}`))
	pfRep := pfRes["retrospective"].(finance.RetrospectiveReport)
	pjRep := pjRes["retrospective"].(finance.RetrospectiveReport)
	if pfRep.ExpenseCents != 30000 || pfRep.TaxDeductibleCents != 30000 {
		t.Fatalf("retro PF incorreta: %+v", pfRep)
	}
	if pjRep.ExpenseCents != 90000 || pjRep.TaxDeductibleCents != 90000 {
		t.Fatalf("retro PJ incorreta: %+v", pjRep)
	}

	// 4. Undo log gravado ao editar lançamento via FinanceADKToolsV3
	v3 := finance.NewFinanceADKToolsV3(db)
	newCat := "Saúde & Bem-estar"
	if _, err := v3.EditTransaction(ctx, "alice", "tx_pf", finance.TransactionPatch{CategoryPT: &newCat}); err != nil {
		t.Fatalf("EditTransaction falhou: %v", err)
	}
	var undoCount int
	_ = db.QueryRow(`SELECT COUNT(*) FROM autonomous_action_log WHERE user_id='alice' AND undo_supported=1`).Scan(&undoCount)
	if undoCount != 1 {
		t.Fatalf("esperava 1 registro de undo em autonomous_action_log, obteve %d", undoCount)
	}
}
