package repository

import (
	"context"
	"database/sql"
	"errors"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// MemoryRepositorySQLite implementa domain.MemoryRepository usando SQLite.
type MemoryRepositorySQLite struct {
	db       *sql.DB
	embedder EmbedderFunc
	vecOnce  sync.Once
	vecCache *memoryVectorLRU
}

func (r *MemoryRepositorySQLite) getVecCache() *memoryVectorLRU {
	r.vecOnce.Do(func() {
		r.vecCache = newMemoryVectorLRU(defaultMemoryVecLRUCap)
	})
	return r.vecCache
}

// InvalidateUserVecCache limpa os vetores em memória do usuário (ex.: após reset de memórias).
func (r *MemoryRepositorySQLite) InvalidateUserVecCache(userID string) {
	if r != nil && r.vecCache != nil {
		r.vecCache.InvalidateUser(userID)
	}
}

// NewMemoryRepository instancia um repositório de memórias de longo prazo.
func NewMemoryRepository(db *sql.DB) *MemoryRepositorySQLite {
	return &MemoryRepositorySQLite{db: db}
}

func (r *MemoryRepositorySQLite) Create(m *domain.Memory) error {
	imp := m.Importance
	if imp <= 0 {
		imp = 3
	}
	conf := m.Confidence
	if conf <= 0 {
		conf = 1.0
	}
	validFrom := m.ValidFrom
	if validFrom == "" {
		created := m.CreatedAt
		if created.IsZero() {
			created = time.Now().UTC()
		}
		validFrom = created.UTC().Format(time.RFC3339)
		m.ValidFrom = validFrom
	}
	query := `
		INSERT INTO memories (id, user_id, category, content, importance, confidence, valid_from, valid_to, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`
	err := database.ExecuteQueuedWrite(context.Background(), func() error {
		_, err := r.db.Exec(query, m.ID, m.UserID, m.Category, m.Content, imp, conf, validFrom, m.ValidTo, m.CreatedAt, m.UpdatedAt)
		return err
	})
	if err == nil {
		r.getVecCache().InvalidateUser(m.UserID)
	}
	return err
}

func (r *MemoryRepositorySQLite) GetByID(id, userID string) (*domain.Memory, error) {
	query := `
		SELECT id, user_id, category, content,
		       COALESCE(importance, 3), COALESCE(confidence, 1.0),
		       COALESCE(access_count, 0), last_accessed_at, COALESCE(superseded_by, ''),
		       COALESCE(valid_from, ''), COALESCE(valid_to, ''),
		       created_at, updated_at
		FROM memories
		WHERE id = ? AND user_id = ?
	`
	var m domain.Memory
	var lastAcc sql.NullTime
	err := r.db.QueryRow(query, id, userID).Scan(
		&m.ID, &m.UserID, &m.Category, &m.Content,
		&m.Importance, &m.Confidence, &m.AccessCount, &lastAcc, &m.SupersededBy,
		&m.ValidFrom, &m.ValidTo,
		&m.CreatedAt, &m.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrMemoryNotFound
		}
		return nil, err
	}
	if lastAcc.Valid {
		m.LastAccessedAt = &lastAcc.Time
	}
	return &m, nil
}

func (r *MemoryRepositorySQLite) ListByUser(userID string, limit int) ([]domain.Memory, error) {
	if limit <= 0 || limit > 50 {
		limit = 20
	}
	query := `
		SELECT id, user_id, category, content,
		       COALESCE(importance, 3), COALESCE(confidence, 1.0),
		       created_at, updated_at
		FROM memories
		WHERE user_id = ?
		ORDER BY created_at DESC
		LIMIT ?
	`
	rows, err := r.db.Query(query, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var memories []domain.Memory
	for rows.Next() {
		var m domain.Memory
		if err := rows.Scan(&m.ID, &m.UserID, &m.Category, &m.Content, &m.Importance, &m.Confidence, &m.CreatedAt, &m.UpdatedAt); err != nil {
			return nil, err
		}
		memories = append(memories, m)
	}

	return memories, rows.Err()
}

func (r *MemoryRepositorySQLite) Delete(id, userID string) error {
	query := `DELETE FROM memories WHERE id = ? AND user_id = ?`
	rows, err := database.ExecuteQueuedWriteRows(context.Background(), func() (sql.Result, error) {
		return r.db.Exec(query, id, userID)
	})
	if err != nil {
		return err
	}
	if rows == 0 {
		return domain.ErrMemoryNotFound
	}
	r.getVecCache().InvalidateUser(userID)
	return nil
}
