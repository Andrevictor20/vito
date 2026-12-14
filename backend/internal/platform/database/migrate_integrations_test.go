package database

import (
	"path/filepath"
	"testing"
)

func TestMigration005_IntegrationsVaultAndMCPSchema(t *testing.T) {
	db, err := Open(filepath.Join(t.TempDir(), "integrations_mig.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	if !hasTable(db, "integration_accounts") {
		t.Fatal("migration 005 deveria criar tabela integration_accounts")
	}
	for _, col := range []string{
		"id", "user_id", "provider_key", "auth_method", "label",
		"credentials_enc", "metadata_json", "health_status", "is_active",
	} {
		if !hasColumn(db, "integration_accounts", col) {
			t.Fatalf("integration_accounts deveria ter coluna %s", col)
		}
	}

	if !hasTable(db, "user_mcp_servers") {
		t.Fatal("migration 005 deveria criar tabela user_mcp_servers")
	}
	for _, col := range []string{
		"id", "user_id", "slug", "display_name", "url", "account_id", "cached_tools_json", "is_active",
	} {
		if !hasColumn(db, "user_mcp_servers", col) {
			t.Fatalf("user_mcp_servers deveria ter coluna %s", col)
		}
	}

	if !hasColumn(db, "pending_confirmations", "input_schema_json") {
		t.Fatal("migrate deveria adicionar coluna input_schema_json em pending_confirmations")
	}

	if !hasTable(db, "maps_commute_cache") || !hasTable(db, "maps_daily_quota") {
		t.Fatal("migration 006 deveria criar tabelas maps_commute_cache e maps_daily_quota")
	}

	// Reexecução idempotente
	if err := runVersionedMigrations(db); err != nil {
		t.Fatalf("reexecução idempotente falhou: %v", err)
	}
}
