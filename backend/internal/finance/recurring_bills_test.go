package finance

import (
	"context"
	"testing"
	"time"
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
