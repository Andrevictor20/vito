package meow

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"go.mau.fi/whatsmeow/store/sqlstore"
	waLog "go.mau.fi/whatsmeow/util/log"
	_ "modernc.org/sqlite"
)

// InstanceMapping associa o instance_name do Vito ao JID pareado no whatsmeow_device.
type InstanceMapping struct {
	InstanceName string
	UserID       string
	DeviceJID    string
	UpdatedAt    int64
}

// Store encapsula o banco SQLite dedicado do whatsmeow (/app/data/whatsmeow.db),
// completamente isolado do vito.db e da DefaultWriterQueue().
type Store struct {
	db        *sql.DB
	container *sqlstore.Container
	log       waLog.Logger
}

// OpenStore abre (ou cria) o banco SQLite dedicado do whatsmeow com 0 CGO,
// modo WAL, foreign_keys=1, busy_timeout=5000 e pool de escrita única (MaxOpenConns=1).
func OpenStore(ctx context.Context, dbPath string, logger waLog.Logger) (*Store, error) {
	if logger == nil {
		logger = waLog.Noop
	}
	trimmed := strings.TrimSpace(dbPath)
	if trimmed == "" {
		trimmed = "./data/whatsmeow.db"
	}

	dsn := buildSQLiteDSN(trimmed)
	if trimmed != ":memory:" && !strings.HasPrefix(trimmed, "file::memory:") {
		dir := filepath.Dir(trimmed)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return nil, fmt.Errorf("falha ao criar diretório do whatsmeow.db (%s): %w", dir, err)
		}
	}

	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("falha ao abrir whatsmeow.db: %w", err)
	}
	// Mitigação WM-04: pool único serializa escritas do LID map / Signal sessions no Pi.
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)

	if err := db.PingContext(ctx); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("falha no ping do whatsmeow.db: %w", err)
	}

	container := sqlstore.NewWithDB(db, "sqlite", logger)
	if err := container.Upgrade(ctx); err != nil {
		_ = container.Close()
		return nil, fmt.Errorf("falha ao migrar schema do whatsmeow.db: %w", err)
	}

	s := &Store{
		db:        db,
		container: container,
		log:       logger,
	}
	if err := s.ensureMappingSchema(ctx); err != nil {
		_ = s.Close()
		return nil, err
	}
	return s, nil
}

func buildSQLiteDSN(dbPath string) string {
	if dbPath == ":memory:" {
		return ":memory:?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)"
	}
	if strings.HasPrefix(dbPath, "file:") {
		if strings.Contains(dbPath, "_pragma=") {
			return dbPath
		}
		sep := "?"
		if strings.Contains(dbPath, "?") {
			sep = "&"
		}
		return dbPath + sep + "_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=synchronous(NORMAL)"
	}
	return fmt.Sprintf("file:%s?_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=synchronous(NORMAL)", dbPath)
}

func (s *Store) ensureMappingSchema(ctx context.Context) error {
	const ddl = `
	CREATE TABLE IF NOT EXISTS vito_whatsapp_instances (
		instance_name TEXT PRIMARY KEY,
		user_id       TEXT NOT NULL DEFAULT '',
		device_jid    TEXT NOT NULL DEFAULT '',
		updated_at    INTEGER NOT NULL DEFAULT 0
	);
	`
	if _, err := s.db.ExecContext(ctx, ddl); err != nil {
		return fmt.Errorf("falha ao criar tabela vito_whatsapp_instances: %w", err)
	}
	return nil
}

// Container retorna o *sqlstore.Container subjacente do whatsmeow.
func (s *Store) Container() *sqlstore.Container {
	if s == nil {
		return nil
	}
	return s.container
}

// DB retorna a conexão *sql.DB dedicada ao whatsmeow.db.
func (s *Store) DB() *sql.DB {
	if s == nil {
		return nil
	}
	return s.db
}

// SaveMapping persiste ou atualiza o vínculo instance_name <-> device_jid.
func (s *Store) SaveMapping(ctx context.Context, m InstanceMapping) error {
	if s == nil || s.db == nil {
		return fmt.Errorf("store whatsmeow não inicializado")
	}
	if strings.TrimSpace(m.InstanceName) == "" {
		return fmt.Errorf("instance_name obrigatório")
	}
	updatedAt := m.UpdatedAt
	if updatedAt == 0 {
		updatedAt = time.Now().UTC().Unix()
	}
	const q = `
	INSERT INTO vito_whatsapp_instances (instance_name, user_id, device_jid, updated_at)
	VALUES (?, ?, ?, ?)
	ON CONFLICT(instance_name) DO UPDATE SET
		user_id    = CASE WHEN excluded.user_id <> '' THEN excluded.user_id ELSE vito_whatsapp_instances.user_id END,
		device_jid = excluded.device_jid,
		updated_at = excluded.updated_at;
	`
	_, err := s.db.ExecContext(ctx, q, m.InstanceName, m.UserID, m.DeviceJID, updatedAt)
	return err
}

// GetMapping busca o vínculo de uma instância pelo nome.
func (s *Store) GetMapping(ctx context.Context, instanceName string) (*InstanceMapping, error) {
	if s == nil || s.db == nil {
		return nil, fmt.Errorf("store whatsmeow não inicializado")
	}
	const q = `SELECT instance_name, user_id, device_jid, updated_at FROM vito_whatsapp_instances WHERE instance_name = ? LIMIT 1`
	var m InstanceMapping
	err := s.db.QueryRowContext(ctx, q, instanceName).Scan(&m.InstanceName, &m.UserID, &m.DeviceJID, &m.UpdatedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return &m, nil
}

// DeleteMapping remove o vínculo de uma instância.
func (s *Store) DeleteMapping(ctx context.Context, instanceName string) error {
	if s == nil || s.db == nil {
		return nil
	}
	_, err := s.db.ExecContext(ctx, `DELETE FROM vito_whatsapp_instances WHERE instance_name = ?`, instanceName)
	return err
}

// ListMappings lista todos os vínculos salvos no whatsmeow.db.
func (s *Store) ListMappings(ctx context.Context) ([]InstanceMapping, error) {
	if s == nil || s.db == nil {
		return nil, fmt.Errorf("store whatsmeow não inicializado")
	}
	rows, err := s.db.QueryContext(ctx, `SELECT instance_name, user_id, device_jid, updated_at FROM vito_whatsapp_instances ORDER BY updated_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []InstanceMapping
	for rows.Next() {
		var m InstanceMapping
		if err := rows.Scan(&m.InstanceName, &m.UserID, &m.DeviceJID, &m.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

// Close fecha o container e o banco SQLite dedicado do whatsmeow.
func (s *Store) Close() error {
	if s == nil {
		return nil
	}
	if s.container != nil {
		return s.container.Close()
	}
	if s.db != nil {
		return s.db.Close()
	}
	return nil
}
