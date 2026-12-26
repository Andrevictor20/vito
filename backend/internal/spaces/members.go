package spaces

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

func isValidShareRole(role string) bool {
	switch role {
	case RoleEditor, RoleVoter, RoleViewer:
		return true
	default:
		return false
	}
}

// AddMember adiciona ou atualiza o papel de um usuário autenticado do Vito no espaço.
// Somente o owner pode gerenciar membros, e não é permitido atribuir RoleOwner.
func (s *Store) AddMember(ctx context.Context, slug, ownerUserID, targetUserID, role string) (*SpaceMember, error) {
	ownerUserID = strings.TrimSpace(ownerUserID)
	targetUserID = strings.TrimSpace(targetUserID)
	if ownerUserID == "" || targetUserID == "" {
		return nil, ErrInvalidInput
	}
	role = strings.TrimSpace(role)
	if role == "" {
		role = RoleEditor
	}
	if !isValidShareRole(role) {
		return nil, ErrInvalidInput
	}
	sp, err := s.GetBySlug(ctx, slug)
	if err != nil {
		return nil, err
	}
	if sp.OwnerID != ownerUserID {
		return nil, ErrForbidden
	}
	if targetUserID == sp.OwnerID {
		return nil, ErrInvalidInput
	}

	now := time.Now().UTC().Format(time.RFC3339)
	var existingID, joinedAt string
	err = s.readDB.QueryRowContext(ctx, `
		SELECT id, joined_at FROM space_members
		WHERE space_id = ? AND user_id = ? LIMIT 1
	`, sp.ID, targetUserID).Scan(&existingID, &joinedAt)
	if err == nil && existingID != "" {
		err = s.execWrite(ctx, func() error {
			_, e := s.writeDB.ExecContext(ctx, `
				UPDATE space_members SET role = ? WHERE id = ?
			`, role, existingID)
			return e
		})
		if err != nil {
			return nil, err
		}
		return &SpaceMember{
			ID:       existingID,
			SpaceID:  sp.ID,
			UserID:   targetUserID,
			Role:     role,
			JoinedAt: joinedAt,
		}, nil
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	member := &SpaceMember{
		ID:       uuid.NewString(),
		SpaceID:  sp.ID,
		UserID:   targetUserID,
		Role:     role,
		JoinedAt: now,
	}
	err = s.execWrite(ctx, func() error {
		_, e := s.writeDB.ExecContext(ctx, `
			INSERT INTO space_members (id, space_id, user_id, role, joined_at)
			VALUES (?, ?, ?, ?, ?)
		`, member.ID, member.SpaceID, member.UserID, member.Role, member.JoinedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return member, nil
}

// RemoveMember remove um participante (usuário Vito ou convidado) do espaço.
// Somente o owner pode remover membros, e o próprio owner não pode ser removido.
func (s *Store) RemoveMember(ctx context.Context, slug, ownerUserID, memberID string) error {
	ownerUserID = strings.TrimSpace(ownerUserID)
	memberID = strings.TrimSpace(memberID)
	if ownerUserID == "" || memberID == "" {
		return ErrInvalidInput
	}
	sp, err := s.GetBySlug(ctx, slug)
	if err != nil {
		return err
	}
	if sp.OwnerID != ownerUserID {
		return ErrForbidden
	}

	var targetUserID string
	err = s.readDB.QueryRowContext(ctx, `
		SELECT COALESCE(user_id,'') FROM space_members
		WHERE space_id = ? AND id = ? LIMIT 1
	`, sp.ID, memberID).Scan(&targetUserID)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if targetUserID == sp.OwnerID {
		return ErrForbidden
	}

	return s.execWrite(ctx, func() error {
		_, e := s.writeDB.ExecContext(ctx, `
			DELETE FROM space_members WHERE space_id = ? AND id = ?
		`, sp.ID, memberID)
		return e
	})
}

// DeleteSpace apaga permanentemente uma colaboração/artefato e seus registros vinculados.
// Somente o owner pode executar a exclusão.
func (s *Store) DeleteSpace(ctx context.Context, slug, ownerUserID string) error {
	ownerUserID = strings.TrimSpace(ownerUserID)
	if ownerUserID == "" {
		return ErrInvalidInput
	}
	sp, err := s.GetBySlug(ctx, slug)
	if err != nil {
		return err
	}
	if sp.OwnerID != ownerUserID {
		return ErrForbidden
	}
	return s.execWrite(ctx, func() error {
		tx, err := s.writeDB.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM space_ops_log WHERE space_id = ?`, sp.ID); err != nil {
			_ = tx.Rollback()
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM space_members WHERE space_id = ?`, sp.ID); err != nil {
			_ = tx.Rollback()
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM spaces WHERE id = ?`, sp.ID); err != nil {
			_ = tx.Rollback()
			return err
		}
		return tx.Commit()
	})
}
