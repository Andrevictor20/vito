package meow_test

import (
	"context"
	"path/filepath"
	"testing"

	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/whatsapp/meow"
)

func TestOpenStore_SQLitePragmasAndIsolation(t *testing.T) {
	dir := t.TempDir()
	vitoDBPath := filepath.Join(dir, "vito.db")
	meowDBPath := filepath.Join(dir, "whatsmeow.db")

	vitoDB, err := database.Open(vitoDBPath)
	if err != nil {
		t.Fatalf("falha ao abrir vito.db: %v", err)
	}
	defer vitoDB.Close()

	st, err := meow.OpenStore(context.Background(), meowDBPath, nil)
	if err != nil {
		t.Fatalf("OpenStore falhou: %v", err)
	}
	defer st.Close()

	if st.Container() == nil {
		t.Fatal("esperava Container não-nulo")
	}

	var journalMode string
	if err := st.DB().QueryRow(`PRAGMA journal_mode`).Scan(&journalMode); err != nil {
		t.Fatalf("PRAGMA journal_mode falhou: %v", err)
	}
	if journalMode != "wal" {
		t.Fatalf("journal_mode esperado 'wal', veio %q", journalMode)
	}

	var fk int
	if err := st.DB().QueryRow(`PRAGMA foreign_keys`).Scan(&fk); err != nil {
		t.Fatalf("PRAGMA foreign_keys falhou: %v", err)
	}
	if fk != 1 {
		t.Fatalf("foreign_keys esperado 1, veio %d", fk)
	}

	var busyTimeout int
	if err := st.DB().QueryRow(`PRAGMA busy_timeout`).Scan(&busyTimeout); err != nil {
		t.Fatalf("PRAGMA busy_timeout falhou: %v", err)
	}
	if busyTimeout != 5000 {
		t.Fatalf("busy_timeout esperado 5000, veio %d", busyTimeout)
	}

	// Garante que tabelas do whatsmeow ficaram isoladas no whatsmeow.db e não em vito.db.
	var countInVito int
	if err := vitoDB.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE name='whatsmeow_device'`).Scan(&countInVito); err != nil {
		t.Fatalf("consulta sqlite_master em vito.db falhou: %v", err)
	}
	if countInVito != 0 {
		t.Fatalf("whatsmeow_device não deve existir em vito.db, encontrado %d", countInVito)
	}

	var countInMeow int
	if err := st.DB().QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE name='whatsmeow_device'`).Scan(&countInMeow); err != nil {
		t.Fatalf("consulta sqlite_master em whatsmeow.db falhou: %v", err)
	}
	if countInMeow != 1 {
		t.Fatalf("whatsmeow_device deveria existir em whatsmeow.db, encontrado %d", countInMeow)
	}
}

func TestStore_InstanceMappingsCRUD(t *testing.T) {
	ctx := context.Background()
	st, err := meow.OpenStore(ctx, filepath.Join(t.TempDir(), "whatsmeow.db"), nil)
	if err != nil {
		t.Fatalf("OpenStore falhou: %v", err)
	}
	defer st.Close()

	if err := st.SaveMapping(ctx, meow.InstanceMapping{
		InstanceName: "vito_user_1",
		UserID:       "user-1",
		DeviceJID:    "5511999999999:1@s.whatsapp.net",
	}); err != nil {
		t.Fatalf("SaveMapping falhou: %v", err)
	}

	got, err := st.GetMapping(ctx, "vito_user_1")
	if err != nil {
		t.Fatalf("GetMapping falhou: %v", err)
	}
	if got == nil || got.UserID != "user-1" || got.DeviceJID != "5511999999999:1@s.whatsapp.net" {
		t.Fatalf("mapeamento inesperado: %+v", got)
	}

	// Atualização sem user_id preserva o user_id original.
	if err := st.SaveMapping(ctx, meow.InstanceMapping{
		InstanceName: "vito_user_1",
		DeviceJID:    "5511999999999:2@s.whatsapp.net",
	}); err != nil {
		t.Fatalf("SaveMapping update falhou: %v", err)
	}
	got2, err := st.GetMapping(ctx, "vito_user_1")
	if err != nil {
		t.Fatalf("GetMapping pós-update falhou: %v", err)
	}
	if got2.UserID != "user-1" || got2.DeviceJID != "5511999999999:2@s.whatsapp.net" {
		t.Fatalf("esperava preservar user_id e atualizar device_jid, veio %+v", got2)
	}

	list, err := st.ListMappings(ctx)
	if err != nil || len(list) != 1 {
		t.Fatalf("ListMappings inesperado (len=%d, err=%v)", len(list), err)
	}

	if err := st.DeleteMapping(ctx, "vito_user_1"); err != nil {
		t.Fatalf("DeleteMapping falhou: %v", err)
	}
	got3, err := st.GetMapping(ctx, "vito_user_1")
	if err != nil || got3 != nil {
		t.Fatalf("esperava nil após DeleteMapping, veio %+v (err=%v)", got3, err)
	}
}
