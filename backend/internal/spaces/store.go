package spaces

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/microcosm-cc/bluemonday"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// Store gerencia espaços colaborativos, membros, ops atômicas e proteção anti-injeção.
type Store struct {
	readDB    *sql.DB
	writeDB   *sql.DB
	broker    *Broker
	sanitizer *bluemonday.Policy

	rateMu  sync.Mutex
	askHits map[string][]time.Time
}

// NewStore cria o Store de Spaces com SSE Broker e sanitizador bluemonday.
func NewStore(readDB, writeDB *sql.DB, broker *Broker) *Store {
	if readDB == nil {
		readDB = writeDB
	}
	if broker == nil {
		broker = NewBroker()
	}
	return &Store{
		readDB:    readDB,
		writeDB:   writeDB,
		broker:    broker,
		sanitizer: bluemonday.StrictPolicy(),
		askHits:   make(map[string][]time.Time),
	}
}

// Broker retorna o SSE broker em memória.
func (s *Store) Broker() *Broker { return s.broker }

func (s *Store) execWrite(ctx context.Context, fn func() error) error {
	if q := database.DefaultWriterQueue(); q != nil {
		return q.Execute(ctx, fn)
	}
	return fn()
}

// CreateSpace cria uma colaboração (ou artefato privado) e o membro owner.
func (s *Store) CreateSpace(ctx context.Context, ownerID, kind, title, visibility, artifactCode string, initialState map[string]any) (*Space, error) {
	if strings.TrimSpace(ownerID) == "" {
		return nil, ErrInvalidInput
	}
	if kind == "" {
		kind = KindPoll
	}
	if visibility == "" {
		visibility = VisLinkGuest
	}
	title = strings.TrimSpace(s.sanitizer.Sanitize(title))
	if title == "" {
		title = "Nova Colaboração"
	}
	stateStr := "{}"
	if initialState != nil {
		if b, err := json.Marshal(initialState); err == nil {
			stateStr = string(b)
		}
	}
	id := uuid.NewString()
	slug := generateSlug(title)
	now := time.Now().UTC().Format(time.RFC3339)
	memberID := uuid.NewString()

	err := s.execWrite(ctx, func() error {
		tx, err := s.writeDB.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO spaces (id, slug, owner_id, kind, title, visibility, artifact_code, state_json, state_version, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
		`, id, slug, ownerID, kind, title, visibility, artifactCode, stateStr, now); err != nil {
			_ = tx.Rollback()
			return err
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO space_members (id, space_id, user_id, role, joined_at)
			VALUES (?, ?, ?, ?, ?)
		`, memberID, id, ownerID, RoleOwner, now); err != nil {
			_ = tx.Rollback()
			return err
		}
		return tx.Commit()
	})
	if err != nil {
		return nil, err
	}
	return s.GetBySlug(ctx, slug)
}

// GetBySlug carrega o espaço e seus membros públicos.
func (s *Store) GetBySlug(ctx context.Context, slug string) (*Space, error) {
	var sp Space
	var art sql.NullString
	err := s.readDB.QueryRowContext(ctx, `
		SELECT id, slug, owner_id, kind, title, visibility, artifact_code, state_json, state_version, updated_at
		FROM spaces WHERE slug = ?
	`, slug).Scan(&sp.ID, &sp.Slug, &sp.OwnerID, &sp.Kind, &sp.Title, &sp.Visibility, &art, &sp.StateJSON, &sp.StateVersion, &sp.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	sp.ArtifactCode = art.String
	sp.Members, _ = s.listMembers(ctx, sp.ID)
	return &sp, nil
}

// ListForUser retorna todas as colaborações e artefatos privados do usuário.
func (s *Store) ListForUser(ctx context.Context, userID string) ([]Space, error) {
	rows, err := s.readDB.QueryContext(ctx, `
		SELECT DISTINCT sp.id, sp.slug, sp.owner_id, sp.kind, sp.title, sp.visibility, sp.state_json, sp.state_version, sp.updated_at
		FROM spaces sp
		LEFT JOIN space_members sm ON sm.space_id = sp.id
		WHERE sp.owner_id = ? OR sm.user_id = ?
		ORDER BY sp.updated_at DESC
		LIMIT 100
	`, userID, userID)
	if err != nil {
		return nil, err
	}

	out := make([]Space, 0)
	for rows.Next() {
		var sp Space
		if err := rows.Scan(&sp.ID, &sp.Slug, &sp.OwnerID, &sp.Kind, &sp.Title, &sp.Visibility, &sp.StateJSON, &sp.StateVersion, &sp.UpdatedAt); err != nil {
			continue
		}
		out = append(out, sp)
	}
	rowsErr := rows.Err()
	_ = rows.Close()
	if rowsErr != nil {
		return nil, rowsErr
	}

	// Fecha rows antes de consultar membros para evitar deadlock em pool readDB limitado (DB_READ_CONNS).
	for i := range out {
		out[i].Members, _ = s.listMembers(ctx, out[i].ID)
	}
	return out, nil
}

func (s *Store) listMembers(ctx context.Context, spaceID string) ([]SpaceMember, error) {
	rows, err := s.readDB.QueryContext(ctx, `
		SELECT id, space_id, COALESCE(user_id,''), COALESCE(guest_name,''), role, joined_at
		FROM space_members WHERE space_id = ? ORDER BY joined_at ASC
	`, spaceID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]SpaceMember, 0)
	for rows.Next() {
		var m SpaceMember
		if err := rows.Scan(&m.ID, &m.SpaceID, &m.UserID, &m.GuestName, &m.Role, &m.JoinedAt); err == nil {
			out = append(out, m)
		}
	}
	return out, rows.Err()
}

// GuestJoin cria um convidado web sem conta com role voter e retorna o token bruto (salva apenas SHA-256).
func (s *Store) GuestJoin(ctx context.Context, slug, guestName string) (*SpaceMember, string, error) {
	sp, err := s.GetBySlug(ctx, slug)
	if err != nil {
		return nil, "", err
	}
	if sp.Visibility == VisPrivate {
		return nil, "", ErrForbidden
	}
	name := strings.TrimSpace(s.sanitizer.Sanitize(guestName))
	if name == "" || len([]rune(name)) > 60 {
		return nil, "", ErrInvalidInput
	}
	rawBytes := make([]byte, 24)
	if _, err := rand.Read(rawBytes); err != nil {
		return nil, "", err
	}
	rawToken := hex.EncodeToString(rawBytes)
	hash := sha256Hex(rawToken)
	member := &SpaceMember{
		ID:        uuid.NewString(),
		SpaceID:   sp.ID,
		GuestName: name,
		Role:      RoleVoter,
		JoinedAt:  time.Now().UTC().Format(time.RFC3339),
	}
	err = s.execWrite(ctx, func() error {
		_, err := s.writeDB.ExecContext(ctx, `
			INSERT INTO space_members (id, space_id, guest_name, guest_token_hash, role, joined_at)
			VALUES (?, ?, ?, ?, ?, ?)
		`, member.ID, member.SpaceID, member.GuestName, hash, member.Role, member.JoinedAt)
		return err
	})
	if err != nil {
		return nil, "", err
	}
	return member, rawToken, nil
}

// ResolveActor resolve o membro autenticado (Bearer userID ou cookie guest token).
func (s *Store) ResolveActor(ctx context.Context, space *Space, userID, guestToken string) (*SpaceMember, error) {
	if userID != "" {
		if userID == space.OwnerID {
			return &SpaceMember{ID: "owner_" + userID, SpaceID: space.ID, UserID: userID, Role: RoleOwner}, nil
		}
		var m SpaceMember
		err := s.readDB.QueryRowContext(ctx, `
			SELECT id, space_id, COALESCE(user_id,''), COALESCE(guest_name,''), role, joined_at
			FROM space_members WHERE space_id = ? AND user_id = ? LIMIT 1
		`, space.ID, userID).Scan(&m.ID, &m.SpaceID, &m.UserID, &m.GuestName, &m.Role, &m.JoinedAt)
		if err == nil {
			return &m, nil
		}
	}
	if guestToken != "" {
		hash := sha256Hex(guestToken)
		var m SpaceMember
		err := s.readDB.QueryRowContext(ctx, `
			SELECT id, space_id, COALESCE(user_id,''), COALESCE(guest_name,''), role, joined_at
			FROM space_members WHERE space_id = ? AND guest_token_hash = ? LIMIT 1
		`, space.ID, hash).Scan(&m.ID, &m.SpaceID, &m.UserID, &m.GuestName, &m.Role, &m.JoinedAt)
		if err == nil {
			return &m, nil
		}
	}
	return nil, ErrForbidden
}
