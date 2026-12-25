package meeting

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/platform/timeutil"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// MeetingRepositorySQLite implementa domain.MeetingRepository sobre SQLite.
type MeetingRepositorySQLite struct {
	db *sql.DB
}

// NewMeetingRepositorySQLite instancia o repositório de reuniões.
func NewMeetingRepositorySQLite(db *sql.DB) *MeetingRepositorySQLite {
	return &MeetingRepositorySQLite{db: db}
}

func (r *MeetingRepositorySQLite) Create(ctx context.Context, m *domain.Meeting, slots []domain.MeetingSlot) error {
	return database.ExecuteQueuedWrite(ctx, func() error {
		tx, err := r.db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		defer tx.Rollback()

		now := time.Now().UTC()
		if m.CreatedAt.IsZero() {
			m.CreatedAt = now
		}
		if m.UpdatedAt.IsZero() {
			m.UpdatedAt = now
		}
		if m.Status == "" {
			m.Status = domain.MeetingStatusOpen
		}
		if m.Mode == "" {
			m.Mode = domain.MeetingModeOneOnOne
		}
		if m.DurationMinutes <= 0 {
			m.DurationMinutes = 60
		}

		queryMeeting := `
			INSERT INTO meetings (
				id, user_id, title, description, duration_minutes, mode, status,
				short_url, expires_at, confirmed_slot_id, confirmed_slot_start,
				confirmed_slot_end, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`
		_, err = tx.ExecContext(ctx, queryMeeting,
			m.ID, m.UserID, m.Title, m.Description, m.DurationMinutes, m.Mode, m.Status,
			m.ShortURL, m.ExpiresAt.UTC(), m.ConfirmedSlotID, timeutil.TimeValUTC(m.ConfirmedSlotStart),
			timeutil.TimeValUTC(m.ConfirmedSlotEnd), m.CreatedAt.UTC(), m.UpdatedAt.UTC(),
		)
		if err != nil {
			return err
		}

		if len(slots) > 0 {
			querySlot := `
				INSERT INTO meeting_slots (
					id, meeting_id, start_at, end_at, votes_count, created_at
				) VALUES (?, ?, ?, ?, ?, ?)
			`
			stmt, err := tx.PrepareContext(ctx, querySlot)
			if err != nil {
				return err
			}
			defer stmt.Close()

			for _, s := range slots {
				createdAt := s.CreatedAt
				if createdAt.IsZero() {
					createdAt = now
				}
				_, err = stmt.ExecContext(ctx, s.ID, m.ID, s.StartAt.UTC(), s.EndAt.UTC(), s.VotesCount, createdAt.UTC())
				if err != nil {
					return err
				}
			}
		}

		return tx.Commit()
	})
}

func (r *MeetingRepositorySQLite) scanMeeting(scanner interface{ Scan(dest ...any) error }) (*domain.Meeting, error) {
	var m domain.Meeting
	var expAt, crAt, upAt any
	var confSlotStart, confSlotEnd any

	err := scanner.Scan(
		&m.ID, &m.UserID, &m.Title, &m.Description, &m.DurationMinutes,
		&m.Mode, &m.Status, &m.ShortURL, &expAt, &m.ConfirmedSlotID,
		&confSlotStart, &confSlotEnd, &crAt, &upAt,
	)
	if err != nil {
		return nil, err
	}

	m.ExpiresAt = timeutil.ParseDBTimeZero(expAt)
	m.CreatedAt = timeutil.ParseDBTimeZero(crAt)
	m.UpdatedAt = timeutil.ParseDBTimeZero(upAt)

	if confSlotStart != nil {
		t := timeutil.ParseDBTimeZero(confSlotStart)
		if !t.IsZero() {
			m.ConfirmedSlotStart = &t
		}
	}
	if confSlotEnd != nil {
		t := timeutil.ParseDBTimeZero(confSlotEnd)
		if !t.IsZero() {
			m.ConfirmedSlotEnd = &t
		}
	}

	return &m, nil
}

func (r *MeetingRepositorySQLite) GetByID(ctx context.Context, id string) (*domain.Meeting, error) {
	query := `
		SELECT id, user_id, title, description, duration_minutes, mode, status,
		       short_url, expires_at, confirmed_slot_id, confirmed_slot_start,
		       confirmed_slot_end, created_at, updated_at
		FROM meetings
		WHERE id = ?
	`
	row := r.db.QueryRowContext(ctx, query, id)
	m, err := r.scanMeeting(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrMeetingNotFound
		}
		return nil, err
	}
	return m, nil
}

func (r *MeetingRepositorySQLite) GetByIDAndUser(ctx context.Context, id, userID string) (*domain.Meeting, error) {
	query := `
		SELECT id, user_id, title, description, duration_minutes, mode, status,
		       short_url, expires_at, confirmed_slot_id, confirmed_slot_start,
		       confirmed_slot_end, created_at, updated_at
		FROM meetings
		WHERE id = ? AND user_id = ?
	`
	row := r.db.QueryRowContext(ctx, query, id, userID)
	m, err := r.scanMeeting(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrMeetingNotFound
		}
		return nil, err
	}
	return m, nil
}

func (r *MeetingRepositorySQLite) ListByUser(ctx context.Context, userID string, status string) ([]domain.Meeting, error) {
	var query string
	var args []any

	if status != "" {
		query = `
			SELECT id, user_id, title, description, duration_minutes, mode, status,
			       short_url, expires_at, confirmed_slot_id, confirmed_slot_start,
			       confirmed_slot_end, created_at, updated_at
			FROM meetings
			WHERE user_id = ? AND status = ?
			ORDER BY created_at DESC
		`
		args = []any{userID, status}
	} else {
		query = `
			SELECT id, user_id, title, description, duration_minutes, mode, status,
			       short_url, expires_at, confirmed_slot_id, confirmed_slot_start,
			       confirmed_slot_end, created_at, updated_at
			FROM meetings
			WHERE user_id = ?
			ORDER BY created_at DESC
		`
		args = []any{userID}
	}

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []domain.Meeting
	for rows.Next() {
		m, err := r.scanMeeting(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, *m)
	}
	return list, rows.Err()
}

func (r *MeetingRepositorySQLite) Update(ctx context.Context, m *domain.Meeting) error {
	m.UpdatedAt = time.Now().UTC()
	query := `
		UPDATE meetings SET
			title = ?, description = ?, duration_minutes = ?, mode = ?, status = ?,
			short_url = ?, expires_at = ?, confirmed_slot_id = ?, confirmed_slot_start = ?,
			confirmed_slot_end = ?, updated_at = ?
		WHERE id = ? AND user_id = ?
	`
	rows, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return r.db.ExecContext(ctx, query,
			m.Title, m.Description, m.DurationMinutes, m.Mode, m.Status,
			m.ShortURL, m.ExpiresAt.UTC(), m.ConfirmedSlotID, timeutil.TimeValUTC(m.ConfirmedSlotStart),
			timeutil.TimeValUTC(m.ConfirmedSlotEnd), m.UpdatedAt.UTC(), m.ID, m.UserID,
		)
	})
	if err != nil {
		return err
	}
	if rows == 0 {
		return domain.ErrMeetingNotFound
	}
	return nil
}

func (r *MeetingRepositorySQLite) UpdateWithSlots(ctx context.Context, m *domain.Meeting, newSlots []domain.MeetingSlot) error {
	existingSlots, err := r.ListSlots(ctx, m.ID)
	if err != nil {
		return err
	}

	return database.ExecuteQueuedWrite(ctx, func() error {
		tx, err := r.db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		defer tx.Rollback()

		m.UpdatedAt = time.Now().UTC()
		queryUpdate := `
			UPDATE meetings SET
				title = ?, description = ?, duration_minutes = ?, mode = ?, status = ?,
				short_url = ?, expires_at = ?, confirmed_slot_id = ?, confirmed_slot_start = ?,
				confirmed_slot_end = ?, updated_at = ?
			WHERE id = ? AND user_id = ?
		`
		res, err := tx.ExecContext(ctx, queryUpdate,
			m.Title, m.Description, m.DurationMinutes, m.Mode, m.Status,
			m.ShortURL, m.ExpiresAt.UTC(), m.ConfirmedSlotID, timeutil.TimeValUTC(m.ConfirmedSlotStart),
			timeutil.TimeValUTC(m.ConfirmedSlotEnd), m.UpdatedAt.UTC(), m.ID, m.UserID,
		)
		if err != nil {
			return err
		}
		rows, err := res.RowsAffected()
		if err != nil {
			return err
		}
		if rows == 0 {
			return domain.ErrMeetingNotFound
		}

		// Mapa de slots existentes por timestamp de início (em segundos UTC) para preservar ID e votos
		existingByStart := make(map[int64]domain.MeetingSlot, len(existingSlots))
		for _, es := range existingSlots {
			existingByStart[es.StartAt.UTC().Unix()] = es
		}

		keptIDs := make(map[string]bool)
		var toInsert []domain.MeetingSlot

		for _, ns := range newSlots {
			startKey := ns.StartAt.UTC().Unix()
			if ex, ok := existingByStart[startKey]; ok {
				keptIDs[ex.ID] = true
				if _, err := tx.ExecContext(ctx, `UPDATE meeting_slots SET end_at = ? WHERE id = ?`, ns.EndAt.UTC(), ex.ID); err != nil {
					return err
				}
			} else {
				toInsert = append(toInsert, ns)
			}
		}

		for _, es := range existingSlots {
			if !keptIDs[es.ID] {
				if _, err := tx.ExecContext(ctx, `DELETE FROM meeting_votes WHERE slot_id = ?`, es.ID); err != nil {
					return err
				}
				if _, err := tx.ExecContext(ctx, `DELETE FROM meeting_slots WHERE id = ?`, es.ID); err != nil {
					return err
				}
			}
		}

		if len(toInsert) > 0 {
			queryInsert := `
				INSERT INTO meeting_slots (
					id, meeting_id, start_at, end_at, votes_count, created_at
				) VALUES (?, ?, ?, ?, ?, ?)
			`
			stmt, err := tx.PrepareContext(ctx, queryInsert)
			if err != nil {
				return err
			}
			defer stmt.Close()

			now := time.Now().UTC()
			for _, s := range toInsert {
				createdAt := s.CreatedAt
				if createdAt.IsZero() {
					createdAt = now
				}
				if _, err := stmt.ExecContext(ctx, s.ID, m.ID, s.StartAt.UTC(), s.EndAt.UTC(), 0, createdAt.UTC()); err != nil {
					return err
				}
			}
		}

		return tx.Commit()
	})
}

func (r *MeetingRepositorySQLite) Delete(ctx context.Context, id, userID string) error {
	query := `DELETE FROM meetings WHERE id = ? AND user_id = ?`
	rows, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return r.db.ExecContext(ctx, query, id, userID)
	})
	if err != nil {
		return err
	}
	if rows == 0 {
		return domain.ErrMeetingNotFound
	}
	return nil
}
