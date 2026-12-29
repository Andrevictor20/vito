package database

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	_ "modernc.org/sqlite"
)

const (
	defaultReadConns = 4
	maxReadConns     = 64
	defaultCacheKB   = -16000 // ~16 MiB page cache per read pool
	defaultMmapBytes = 67108864
)

// DBPair separa o pool de escrita (serializado, 1 conexão) do pool de leitura
// (query_only, N conexões concorrentes) para eliminar contenção SQLITE_BUSY.
type DBPair struct {
	Write *sql.DB
	Read  *sql.DB
}

// Close fecha ambos os pools de conexão de forma segura e sem duplicar close em :memory:.
func (p *DBPair) Close() error {
	if p == nil {
		return nil
	}
	var errs []error
	if p.Read != nil && p.Read != p.Write {
		if err := p.Read.Close(); err != nil {
			errs = append(errs, fmt.Errorf("read pool close: %w", err))
		}
	}
	if p.Write != nil {
		if err := p.Write.Close(); err != nil {
			errs = append(errs, fmt.Errorf("write pool close: %w", err))
		}
	}
	return errors.Join(errs...)
}

// ResolveReadConns lê DB_READ_CONNS do ambiente com fallback seguro para Raspberry Pi (4).
func ResolveReadConns() int {
	raw := strings.TrimSpace(os.Getenv("DB_READ_CONNS"))
	if raw == "" {
		return defaultReadConns
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n < 1 {
		return defaultReadConns
	}
	if n > maxReadConns {
		return maxReadConns
	}
	return n
}

func buildWriteDSN(dbPath string) string {
	return fmt.Sprintf(
		"%s?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=foreign_keys(ON)&_pragma=synchronous(NORMAL)&_pragma=temp_store(MEMORY)&_pragma=cache_size(-8000)&_txlock=immediate",
		dbPath,
	)
}

func buildReadDSN(dbPath string) string {
	return fmt.Sprintf(
		"%s?_pragma=query_only(ON)&_pragma=busy_timeout(5000)&_pragma=foreign_keys(ON)&_pragma=cache_size(%d)&_pragma=temp_store(MEMORY)&_pragma=mmap_size(%d)",
		dbPath,
		defaultCacheKB,
		defaultMmapBytes,
	)
}

func ensureDBDir(dbPath string) error {
	if dbPath == ":memory:" {
		return nil
	}
	dir := filepath.Dir(dbPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return fmt.Errorf("falha ao criar diretório do banco %s: %w", dir, err)
	}
	return nil
}

// OpenPair abre pools separados WriteDB (1 conexão) e ReadDB (query_only, N conexões)
// e executa as migrações versionadas no pool de escrita.
func OpenPair(dbPath string) (*DBPair, error) {
	if err := ensureDBDir(dbPath); err != nil {
		return nil, err
	}

	writeDB, err := sql.Open("sqlite", buildWriteDSN(dbPath))
	if err != nil {
		return nil, fmt.Errorf("falha ao abrir WriteDB sqlite: %w", err)
	}

	writeDB.SetMaxOpenConns(1)
	writeDB.SetMaxIdleConns(1)

	if err := writeDB.Ping(); err != nil {
		_ = writeDB.Close()
		return nil, fmt.Errorf("falha no ping do WriteDB sqlite: %w", err)
	}

	if err := runMigrations(writeDB); err != nil {
		_ = writeDB.Close()
		return nil, fmt.Errorf("falha ao executar migrações: %w", err)
	}

	if dbPath == ":memory:" {
		return &DBPair{Write: writeDB, Read: writeDB}, nil
	}
	_, _ = writeDB.Exec("PRAGMA optimize;")

	readDB, err := sql.Open("sqlite", buildReadDSN(dbPath))
	if err != nil {
		_ = writeDB.Close()
		return nil, fmt.Errorf("falha ao abrir ReadDB sqlite: %w", err)
	}

	readConns := ResolveReadConns()
	readIdle := readConns
	if readIdle > 4 {
		readIdle = 4
	}
	readDB.SetMaxOpenConns(readConns)
	readDB.SetMaxIdleConns(readIdle)

	if err := readDB.Ping(); err != nil {
		_ = readDB.Close()
		_ = writeDB.Close()
		return nil, fmt.Errorf("falha no ping do ReadDB sqlite: %w", err)
	}

	return &DBPair{Write: writeDB, Read: readDB}, nil
}

// Open conecta ao banco SQLite com pool compatível único, pragmas otimizados e migrações.
func Open(dbPath string) (*sql.DB, error) {
	if err := ensureDBDir(dbPath); err != nil {
		return nil, err
	}

	db, err := sql.Open("sqlite", buildWriteDSN(dbPath))
	if err != nil {
		return nil, fmt.Errorf("falha ao abrir conexão sqlite: %w", err)
	}

	if dbPath == ":memory:" {
		db.SetMaxOpenConns(1)
	} else {
		db.SetMaxOpenConns(10)
		db.SetMaxIdleConns(4)
	}

	if err := db.Ping(); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("falha no ping do sqlite: %w", err)
	}

	if err := runMigrations(db); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("falha ao executar migrações: %w", err)
	}
	if dbPath != ":memory:" {
		_, _ = db.Exec("PRAGMA optimize;")
	}

	return db, nil
}

// MaintainSQLite executa otimização de estatísticas do planner e checkpoint WAL passivo.
func MaintainSQLite(ctx context.Context, db *sql.DB) error {
	if db == nil {
		return nil
	}
	if _, err := db.ExecContext(ctx, "PRAGMA optimize;"); err != nil {
		return fmt.Errorf("pragma optimize: %w", err)
	}
	if _, err := db.ExecContext(ctx, "PRAGMA wal_checkpoint(PASSIVE);"); err != nil {
		return fmt.Errorf("pragma wal_checkpoint(PASSIVE): %w", err)
	}
	return nil
}

func runMigrations(db *sql.DB) error {
	// BACK-03: migracoes versionadas em migrations/*.sql (embed) com rastreio.
	// Bases legadas sao carimbadas como migradas (schema equivalente).
	return runVersionedMigrations(db)
}
