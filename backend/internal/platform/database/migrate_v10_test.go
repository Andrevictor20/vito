package database

import (
	"path/filepath"
	"testing"
)

func TestMigration010_Vito2TablesAndIndexes(t *testing.T) {
	db, err := Open(filepath.Join(t.TempDir(), "vito2.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	tables := []string{
		"user_routing_prefs",
		"workspace_entities",
		"tool_schema_cache",
		"tool_lessons",
		"learned_recipes",
		"ui_blocks",
		"chat_turns",
	}
	for _, tbl := range tables {
		if !hasTable(db, tbl) {
			t.Fatalf("migration 010 deveria criar a tabela %s", tbl)
		}
	}

	checks := []struct {
		table string
		col   string
	}{
		{"user_routing_prefs", "confidence"},
		{"user_routing_prefs", "confirm_count"},
		{"workspace_entities", "external_id"},
		{"workspace_entities", "schema_json"},
		{"tool_schema_cache", "usage_count"},
		{"tool_lessons", "rule_text"},
		{"learned_recipes", "embedding_blob"},
		{"learned_recipes", "allow_prefetch"},
		{"ui_blocks", "block_type"},
		{"ui_blocks", "resolved_via"},
		{"chat_turns", "last_event_seq"},
		{"chat_turns", "events_json"},
	}
	for _, c := range checks {
		if !hasColumn(db, c.table, c.col) {
			t.Fatalf("tabela %s deveria conter coluna %s", c.table, c.col)
		}
	}
}
