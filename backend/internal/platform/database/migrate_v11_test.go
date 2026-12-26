package database

import (
	"path/filepath"
	"testing"
)

func TestMigration011_FinanceReconcilerTablesAndColumns(t *testing.T) {
	db, err := Open(filepath.Join(t.TempDir(), "vito2_m11.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	for _, tbl := range []string{"finance_rules", "enriched_transactions"} {
		if !hasTable(db, tbl) {
			t.Fatalf("migration 011 deveria criar a tabela %s", tbl)
		}
	}

	checks := []struct {
		table string
		col   string
	}{
		{"finance_rules", "match_type"},
		{"finance_rules", "match_value"},
		{"finance_rules", "set_flow_type"},
		{"finance_rules", "set_category_pt"},
		{"finance_rules", "set_is_recurring"},
		{"enriched_transactions", "pluggy_tx_id"},
		{"enriched_transactions", "account_type"},
		{"enriched_transactions", "amount_cents"},
		{"enriched_transactions", "flow_type"},
		{"enriched_transactions", "net_amount_cents"},
		{"enriched_transactions", "merchant_clean"},
		{"enriched_transactions", "category_pt"},
		{"enriched_transactions", "receipt_summary"},
		{"enriched_transactions", "is_recurring"},
		{"enriched_transactions", "linked_tx_id"},
		{"enriched_transactions", "rule_id"},
	}
	for _, c := range checks {
		if !hasColumn(db, c.table, c.col) {
			t.Fatalf("tabela %s deveria conter coluna %s", c.table, c.col)
		}
	}
}
