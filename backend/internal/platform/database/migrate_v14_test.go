package database

import (
	"path/filepath"
	"testing"
)

func TestMigration014CollaborationsNetworkAndSpaces(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "v14.db")
	db, err := Open(dbPath)
	if err != nil {
		t.Fatalf("falha ao inicializar SQLite: %v", err)
	}
	defer db.Close()

	tables := []string{
		"user_profiles",
		"vito_connections",
		"friend_invites",
		"agent_negotiations",
		"spaces",
		"space_members",
		"space_ops_log",
	}
	for _, tbl := range tables {
		if !hasTable(db, tbl) {
			t.Fatalf("tabela esperada ausente após migration 014: %s", tbl)
		}
	}

	// Verifica migração limpa de artifacts legados (008 -> 014).
	if _, err := db.Exec(`
		INSERT INTO artifacts (id, user_id, thread_id, share_token, title, kind, code, description, version)
		VALUES ('legacy1', 'u1', 't1', 'tok_legacy_1', 'Calculadora Teste', 'html', '<div>ok</div>', 'desc', 2)
	`); err != nil {
		t.Fatalf("falha ao inserir artefato legado: %v", err)
	}
	if _, err := db.Exec(`DELETE FROM schema_migrations WHERE version = '014_vito2_collaborations_network_and_spaces.sql'`); err != nil {
		t.Fatalf("falha ao resetar versão 014: %v", err)
	}
	if err := runVersionedMigrations(db); err != nil {
		t.Fatalf("falha ao reaplicar migration 014: %v", err)
	}

	var gotKind, gotVis, gotTitle string
	if err := db.QueryRow(`SELECT kind, visibility, title FROM spaces WHERE id = 'art_legacy1'`).Scan(&gotKind, &gotVis, &gotTitle); err != nil {
		t.Fatalf("artefato legado não foi migrado para spaces: %v", err)
	}
	if gotKind != "custom_artifact" || gotVis != "link_guest" || gotTitle != "Calculadora Teste" {
		t.Fatalf("dados migrados inesperados: kind=%s vis=%s title=%s", gotKind, gotVis, gotTitle)
	}

	var ownerRole string
	if err := db.QueryRow(`SELECT role FROM space_members WHERE space_id = 'art_legacy1' AND user_id = 'u1'`).Scan(&ownerRole); err != nil {
		t.Fatalf("owner não foi criado em space_members: %v", err)
	}
	if ownerRole != "owner" {
		t.Fatalf("role esperado owner, veio %s", ownerRole)
	}
}
