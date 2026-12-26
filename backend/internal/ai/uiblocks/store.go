package uiblocks

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// Status canônicos de um UIBlock (sincronizados entre App, Voz, WhatsApp e Telegram).
const (
	StatusPending   = "pending"
	StatusExecuting = "executing"
	StatusCompleted = "completed"
	StatusDismissed = "dismissed"
	StatusExpired   = "expired"
	StatusFailed    = "failed"
)

// ErrAlreadyResolved indica que outro canal ou requisição concorrente já assumiu/resolveu o bloco.
var ErrAlreadyResolved = errors.New("uiblock já foi resolvido ou está em execução")

// Block representa um registro tipado na tabela ui_blocks.
type Block struct {
	ID          string          `json:"id"`
	UserID      string          `json:"user_id"`
	BlockType   string          `json:"block_type"`
	RoutineID   string          `json:"routine_id,omitempty"`
	LoopID      string          `json:"loop_id,omitempty"`
	Status      string          `json:"status"`
	ResolvedVia string          `json:"resolved_via,omitempty"`
	Data        json.RawMessage `json:"data"`
	ExpiresAt   string          `json:"expires_at,omitempty"`
	CreatedAt   string          `json:"created_at"`
	UpdatedAt   string          `json:"updated_at"`
}

// HomeAttentionResponse é o payload de GET /api/v1/home/attention.
type HomeAttentionResponse struct {
	Pulse string  `json:"pulse"`
	Cards []Block `json:"cards"`
}

// Store gerencia ui_blocks com escrita serializada e lock otimista atômico.
type Store struct {
	readDB  *sql.DB
	writeDB *sql.DB

	mu        sync.RWMutex
	listeners map[chan Block]struct{}
}

// NewStore cria o repositório de UIBlocks.
func NewStore(readDB, writeDB *sql.DB) *Store {
	if writeDB == nil {
		writeDB = readDB
	}
	return &Store{
		readDB:    readDB,
		writeDB:   writeDB,
		listeners: make(map[chan Block]struct{}),
	}
}

// Subscribe permite que SSE/WebSocket receba block.updated em tempo real.
func (s *Store) Subscribe() (<-chan Block, func()) {
	ch := make(chan Block, 16)
	s.mu.Lock()
	s.listeners[ch] = struct{}{}
	s.mu.Unlock()
	return ch, func() {
		s.mu.Lock()
		if _, ok := s.listeners[ch]; ok {
			delete(s.listeners, ch)
			close(ch)
		}
		s.mu.Unlock()
	}
}

func (s *Store) broadcast(b Block) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for ch := range s.listeners {
		select {
		case ch <- b:
		default:
		}
	}
}

// Create persiste um novo UIBlock em status pending.
func (s *Store) Create(ctx context.Context, b Block) (Block, error) {
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if b.Status == "" {
		b.Status = StatusPending
	}
	if len(b.Data) == 0 {
		b.Data = json.RawMessage(`{}`)
	}
	b.CreatedAt = now
	b.UpdatedAt = now

	err := database.ExecuteQueuedWrite(ctx, func() error {
		_, e := s.writeDB.ExecContext(ctx, `
			INSERT INTO ui_blocks (id, user_id, block_type, routine_id, loop_id, status, resolved_via, data_json, expires_at, created_at, updated_at)
			VALUES (?, ?, ?, NULLIF(?, ''), NULLIF(?, ''), ?, NULLIF(?, ''), ?, NULLIF(?, ''), ?, ?)`,
			b.ID, b.UserID, b.BlockType, b.RoutineID, b.LoopID, b.Status, b.ResolvedVia, string(b.Data), b.ExpiresAt, b.CreatedAt, b.UpdatedAt,
		)
		return e
	})
	if err != nil {
		return Block{}, err
	}
	s.broadcast(b)
	return b, nil
}

// HomeAttention retorna até 3 blocos pendentes mais recentes para a faixa "Atenção agora".
func (s *Store) HomeAttention(ctx context.Context, userID string, activeRoutines int) (HomeAttentionResponse, error) {
	rows, err := s.readDB.QueryContext(ctx, `
		SELECT id, user_id, block_type, COALESCE(routine_id,''), COALESCE(loop_id,''), status, COALESCE(resolved_via,''), data_json, COALESCE(expires_at,''), created_at, updated_at
		FROM ui_blocks
		WHERE user_id = ? AND status = 'pending'
		ORDER BY created_at DESC
		LIMIT 3`, userID)
	if err != nil {
		return HomeAttentionResponse{}, err
	}
	defer rows.Close()

	cards := make([]Block, 0, 3)
	for rows.Next() {
		var b Block
		var dataStr string
		if err := rows.Scan(&b.ID, &b.UserID, &b.BlockType, &b.RoutineID, &b.LoopID, &b.Status, &b.ResolvedVia, &dataStr, &b.ExpiresAt, &b.CreatedAt, &b.UpdatedAt); err != nil {
			return HomeAttentionResponse{}, err
		}
		b.Data = json.RawMessage(dataStr)
		cards = append(cards, b)
	}
	pulse := fmt.Sprintf("%d rotinas ativas · tudo em dia", activeRoutines)
	if len(cards) > 0 {
		pulse = fmt.Sprintf("%d pendência(s) aguardando você", len(cards))
	}
	return HomeAttentionResponse{Pulse: pulse, Cards: cards}, rows.Err()
}

// ExecuteAction executa fn exatamente 1 vez usando transição atômica WHERE status = 'pending'.
func (s *Store) ExecuteAction(ctx context.Context, userID, blockID, resolvedVia, finalStatus string, fn func(Block) error) (Block, error) {
	if finalStatus == "" {
		finalStatus = StatusCompleted
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	var claimed int64
	err := database.ExecuteQueuedWrite(ctx, func() error {
		res, e := s.writeDB.ExecContext(ctx, `
			UPDATE ui_blocks
			SET status = ?, resolved_via = ?, updated_at = ?
			WHERE id = ? AND user_id = ? AND status = 'pending'`,
			StatusExecuting, resolvedVia, now, blockID, userID,
		)
		if e != nil {
			return e
		}
		claimed, e = res.RowsAffected()
		return e
	})
	if err != nil {
		return Block{}, err
	}
	if claimed == 0 {
		return Block{}, ErrAlreadyResolved
	}

	b, err := s.Get(ctx, userID, blockID)
	if err != nil {
		return Block{}, err
	}
	if fn != nil {
		if runErr := fn(b); runErr != nil {
			finalStatus = StatusFailed
			_ = s.updateFinalStatus(ctx, userID, blockID, resolvedVia, finalStatus)
			b.Status = finalStatus
			s.broadcast(b)
			return b, runErr
		}
	}
	if err := s.updateFinalStatus(ctx, userID, blockID, resolvedVia, finalStatus); err != nil {
		return Block{}, err
	}
	b.Status = finalStatus
	b.ResolvedVia = resolvedVia
	b.UpdatedAt = time.Now().UTC().Format(time.RFC3339Nano)
	s.broadcast(b)
	return b, nil
}

func (s *Store) updateFinalStatus(ctx context.Context, userID, blockID, resolvedVia, status string) error {
	now := time.Now().UTC().Format(time.RFC3339Nano)
	return database.ExecuteQueuedWrite(ctx, func() error {
		_, e := s.writeDB.ExecContext(ctx, `
			UPDATE ui_blocks SET status = ?, resolved_via = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
			status, resolvedVia, now, blockID, userID,
		)
		return e
	})
}

// Get busca um único UIBlock do usuário.
func (s *Store) Get(ctx context.Context, userID, blockID string) (Block, error) {
	var b Block
	var dataStr string
	err := s.readDB.QueryRowContext(ctx, `
		SELECT id, user_id, block_type, COALESCE(routine_id,''), COALESCE(loop_id,''), status, COALESCE(resolved_via,''), data_json, COALESCE(expires_at,''), created_at, updated_at
		FROM ui_blocks WHERE id = ? AND user_id = ?`, blockID, userID).
		Scan(&b.ID, &b.UserID, &b.BlockType, &b.RoutineID, &b.LoopID, &b.Status, &b.ResolvedVia, &dataStr, &b.ExpiresAt, &b.CreatedAt, &b.UpdatedAt)
	if err != nil {
		return Block{}, err
	}
	b.Data = json.RawMessage(dataStr)
	return b, nil
}
