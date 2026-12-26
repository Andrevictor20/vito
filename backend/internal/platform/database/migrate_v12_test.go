package database

import (
	"path/filepath"
	"testing"
)

func TestMigration012_FinanceRecurringBills(t *testing.T) {
	db, err := Open(filepath.Join(t.TempDir(), "vito2_m12.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	if !hasTable(db, "finance_recurring_bills") {
		t.Fatalf("migration 012 deveria criar finance_recurring_bills")
	}
	for _, col := range []string{"id", "user_id", "name", "merchant_key", "kind", "expected_amount_cents", "due_day", "is_variable", "source", "status", "confidence"} {
		if !hasColumn(db, "finance_recurring_bills", col) {
			t.Fatalf("finance_recurring_bills deveria ter coluna %s", col)
		}
	}
}
