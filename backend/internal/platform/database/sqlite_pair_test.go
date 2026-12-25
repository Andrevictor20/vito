package database

import (
	"context"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func TestOpenPair_MemorySharesSingleConnection(t *testing.T) {
	pair, err := OpenPair(":memory:")
	if err != nil {
		t.Fatalf("OpenPair(:memory:) failed: %v", err)
	}
	defer func() {
		if closeErr := pair.Close(); closeErr != nil {
			t.Fatalf("pair.Close() failed: %v", closeErr)
		}
	}()

	if pair.Write == nil || pair.Read == nil {
		t.Fatalf("expected non-nil Write and Read DBs")
	}
	if pair.Write != pair.Read {
		t.Fatalf("expected :memory: to share Write and Read handle")
	}
}

func TestOpenPair_FileSeparatesWriteAndReadOnlyPools(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "vito_pair.db")
	pair, err := OpenPair(dbPath)
	if err != nil {
		t.Fatalf("OpenPair(file) failed: %v", err)
	}
	defer func() {
		if closeErr := pair.Close(); closeErr != nil {
			t.Fatalf("pair.Close() failed: %v", closeErr)
		}
	}()

	if pair.Write == pair.Read {
		t.Fatalf("expected file DB to have distinct Write and Read pools")
	}

	// Confirma query_only=ON no ReadDB.
	var queryOnly int
	if err := pair.Read.QueryRow("PRAGMA query_only;").Scan(&queryOnly); err != nil {
		t.Fatalf("read pragma query_only: %v", err)
	}
	if queryOnly != 1 {
		t.Fatalf("expected ReadDB query_only=1, got %d", queryOnly)
	}

	_, err = pair.Read.Exec("CREATE TABLE should_fail (id TEXT PRIMARY KEY)")
	if err == nil || !strings.Contains(strings.ToLower(err.Error()), "readonly") {
		t.Fatalf("expected readonly error on ReadDB write, got: %v", err)
	}

	// Confirma leituras concorrentes enquanto escrita acontece no WriteDB.
	if _, err := pair.Write.Exec("INSERT INTO users (id, email, name, password_hash, created_at, updated_at) VALUES ('u1', 'a@b.com', 'A', 'hash', datetime('now'), datetime('now'))"); err != nil {
		t.Fatalf("insert user via WriteDB: %v", err)
	}

	var wg sync.WaitGroup
	errCh := make(chan error, 16)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			var count int
			if qErr := pair.Read.QueryRow("SELECT COUNT(*) FROM users").Scan(&count); qErr != nil {
				errCh <- qErr
				return
			}
		}()
	}
	wg.Wait()
	close(errCh)
	for qErr := range errCh {
		t.Fatalf("concurrent read error: %v", qErr)
	}

	if err := MaintainSQLite(context.Background(), pair.Write); err != nil {
		t.Fatalf("MaintainSQLite failed: %v", err)
	}
}

func TestResolveReadConns(t *testing.T) {
	t.Setenv("DB_READ_CONNS", "")
	if got := ResolveReadConns(); got != 4 {
		t.Fatalf("default ResolveReadConns = %d, want 4", got)
	}
	t.Setenv("DB_READ_CONNS", "16")
	if got := ResolveReadConns(); got != 16 {
		t.Fatalf("ResolveReadConns(16) = %d, want 16", got)
	}
	t.Setenv("DB_READ_CONNS", "invalid")
	if got := ResolveReadConns(); got != 4 {
		t.Fatalf("ResolveReadConns(invalid) = %d, want 4", got)
	}
	t.Setenv("DB_READ_CONNS", "999")
	if got := ResolveReadConns(); got != maxReadConns {
		t.Fatalf("ResolveReadConns(999) = %d, want %d", got, maxReadConns)
	}
}
