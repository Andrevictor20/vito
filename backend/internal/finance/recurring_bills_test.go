package finance

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestSyncRecurringBills_DetectsBRCatalogWithoutIsRecurringFlag(t *testing.T) {
	db, userID := openFinanceTestDB(t)
	db.SetMaxOpenConns(1) // Simula exatamente o pool SQLite de produção.
	ctx := context.Background()
	now := time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)

	seedAccount(t, db, "acc_card_inter", userID, "Inter", "CREDIT", "Gold", -1112.00)
	_, _ = db.Exec(`UPDATE finance_accounts SET due_day = 15 WHERE id = 'acc_card_inter'`)

	// Sem is_recurring = 1 (como o Pluggy envia na prática).
	seedTx(t, db, "r1", userID, "acc_card_inter", "SPOTIFY BR", -21.90, "DEBIT", "Subscriptions", now.AddDate(0, 0, -5))
	seedTx(t, db, "r2", userID, "acc_card_inter", "CLARO RESIDENCIAL", -119.90, "DEBIT", "Telecommunications", now.AddDate(0, 0, -10))
	seedTx(t, db, "r3", userID, "acc_card_inter", "NIO INTERNET FIBRA", -99.90, "DEBIT", "Telecommunications", now.AddDate(0, 0, -12))
	seedTx(t, db, "r4", userID, "acc_card_inter", "SABESP AGUA", -85.40, "DEBIT", "Utilities", now.AddDate(0, 0, -14))
	seedTx(t, db, "r5", userID, "acc_card_inter", "ENEL ENERGIA", -164.20, "DEBIT", "Utilities", now.AddDate(0, 0, -16))

	if err := SyncRecurringBills(ctx, db, userID, now); err != nil {
		t.Fatalf("SyncRecurringBills: %v", err)
	}
	bills, err := ListRecurringBills(ctx, db, userID)
	if err != nil {
		t.Fatalf("ListRecurringBills: %v", err)
	}
	if len(bills) < 6 {
		t.Fatalf("esperava ao menos 6 contas recorrentes (cartão + spotify + claro + nio + água + energia), veio %d: %+v", len(bills), bills)
	}

	kinds := map[string]int{}
	for _, b := range bills {
		kinds[b.Kind]++
	}
	if kinds["card_bill"] < 1 || kinds["telecom"] < 2 || kinds["utility"] < 2 || kinds["subscription"] < 1 {
		t.Fatalf("agrupamento inesperado: %+v", kinds)
	}
}

func TestDedupeRecurringBills_GenericDebitVsSpecificPurchase(t *testing.T) {
	items := []RecurringBill{
		{ID: "1", Name: "Pagto Debito Automatico", Kind: "subscription", ExpectedAmountCents: 22241, DueDay: 15, Status: "suggested"},
		{ID: "2", Name: "cp parc shopping inter", Kind: "subscription", ExpectedAmountCents: 22241, DueDay: 17, Status: "suggested"},
		{ID: "3", Name: "Spotify", Kind: "subscription", ExpectedAmountCents: 2190, DueDay: 5, Status: "active"},
	}
	got := dedupeRecurringBills(items)
	if len(got) != 2 {
		t.Fatalf("esperava 2 itens após deduplicação, veio %d: %+v", len(got), got)
	}
	if got[0].Name != "cp parc shopping inter" {
		t.Fatalf("esperava manter o nome mais específico 'cp parc shopping inter', veio %q", got[0].Name)
	}
}

func TestDetectSubscriptionsAndRecurring_DeduplicatesRecurringBills(t *testing.T) {
	db, userID := openFinanceTestDB(t)
	ctx := context.Background()
	now := time.Now().UTC().Format(time.RFC3339)

	// Duplicata de mesmo valor/vencimento próximo (222,41) + uma conta distinta (452,59) => total deduplicado = 675,00.
	_, err := db.Exec(`
		INSERT INTO finance_recurring_bills (id, user_id, name, merchant_key, kind, expected_amount_cents, due_day, is_variable, source, status, confidence, created_at, updated_at)
		VALUES
			('b1', ?, 'Pagto Debito Automatico', 'pagto_deb', 'subscription', 22241, 15, 0, 'auto_detected', 'suggested', 0.9, ?, ?),
			('b2', ?, 'cp parc shopping inter', 'cp_parc', 'subscription', 22241, 17, 0, 'auto_detected', 'suggested', 0.9, ?, ?),
			('b3', ?, 'Internet Fibra', 'internet_fibra', 'telecom', 45259, 10, 0, 'auto_detected', 'active', 1.0, ?, ?),
			('b4', ?, 'Ignorada', 'ignorada', 'subscription', 9900, 20, 0, 'manual', 'dismissed', 1.0, ?, ?)
	`, userID, now, now, userID, now, now, userID, now, now, userID, now, now)
	if err != nil {
		t.Fatalf("seed finance_recurring_bills: %v", err)
	}

	repo := NewFinanceRepository(db)
	svc := NewFinanceService(repo, nil)
	ts := NewFinanceToolset(svc, repo)
	ts.SetADKToolsV2(db)

	res, err := ts.Execute(ctx, &domain.ToolExecutionContext{UserID: userID}, "detect_subscriptions_and_recurring", json.RawMessage(`{}`))
	if err != nil {
		t.Fatalf("detect_subscriptions_and_recurring falhou: %v", err)
	}
	if strings.Contains(res.SummaryForUser, "Nenhuma assinatura recorrente detectada") {
		t.Fatalf("não deve retornar vazio quando há recurring bills: %q", res.SummaryForUser)
	}
	if !strings.Contains(res.SummaryForUser, "R$ 675,00") {
		t.Fatalf("esperava total consolidado deduplicado R$ 675,00 em SummaryForUser, veio: %q", res.SummaryForUser)
	}
	if !strings.Contains(res.SummaryForLLM, "675.00") {
		t.Fatalf("esperava total consolidado deduplicado 675.00 em SummaryForLLM, veio: %q", res.SummaryForLLM)
	}
	if strings.Contains(res.SummaryForUser, "Ignorada") {
		t.Fatalf("não deve incluir conta dismissed: %q", res.SummaryForUser)
	}
	dataMap, ok := res.Data.(map[string]any)
	if !ok {
		t.Fatalf("esperava Data como map[string]any quando há recurring bills, veio %T", res.Data)
	}
	if tot, _ := dataMap["recurring_total"].(float64); tot != 675.0 {
		t.Fatalf("esperava recurring_total=675.0, veio %v", dataMap["recurring_total"])
	}
}
