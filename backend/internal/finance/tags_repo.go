package finance

import (
	"context"
	"database/sql"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/google/uuid"
)

func (r *sqliteFinanceProRepo) ListTags(ctx context.Context, userID string) ([]domain.FinanceTag, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, name, color_token, COALESCE(icon_key,''),
		       COALESCE(auto_start_date,''), COALESCE(auto_end_date,''), is_active, created_at
		FROM finance_tags
		WHERE user_id = ?
		ORDER BY is_active DESC, name ASC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.FinanceTag
	for rows.Next() {
		var t domain.FinanceTag
		var activeInt int
		if err := rows.Scan(
			&t.ID, &t.UserID, &t.Name, &t.ColorToken, &t.IconKey,
			&t.AutoStartDate, &t.AutoEndDate, &activeInt, &t.CreatedAt,
		); err != nil {
			return nil, err
		}
		t.IsActive = activeInt != 0
		out = append(out, t)
	}
	return out, rows.Err()
}

func (r *sqliteFinanceProRepo) UpsertTag(ctx context.Context, userID string, tag domain.FinanceTag) (*domain.FinanceTag, error) {
	name := strings.TrimSpace(tag.Name)
	if strings.TrimSpace(userID) == "" || name == "" {
		return nil, domain.ErrFinanceInvalidPayload
	}
	if tag.ID == "" {
		tag.ID = uuid.NewString()
	}
	tag.UserID = userID
	tag.Name = name
	if strings.TrimSpace(tag.ColorToken) == "" {
		tag.ColorToken = "accent"
	}
	if tag.CreatedAt.IsZero() {
		tag.CreatedAt = time.Now().UTC()
	}

	err := database.ExecuteQueuedWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO finance_tags (
				id, user_id, name, color_token, icon_key, auto_start_date, auto_end_date, is_active, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				name = excluded.name,
				color_token = excluded.color_token,
				icon_key = excluded.icon_key,
				auto_start_date = excluded.auto_start_date,
				auto_end_date = excluded.auto_end_date,
				is_active = excluded.is_active
			WHERE finance_tags.user_id = excluded.user_id
		`, tag.ID, tag.UserID, tag.Name, tag.ColorToken, tag.IconKey,
			nullIfEmpty(tag.AutoStartDate), nullIfEmpty(tag.AutoEndDate), boolToInt(tag.IsActive), tag.CreatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	_, _ = r.ApplyAutoTagsForUser(ctx, userID)
	return &tag, nil
}

func (r *sqliteFinanceProRepo) DeleteTag(ctx context.Context, userID, tagID string) error {
	rows, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return r.db.ExecContext(ctx, `DELETE FROM finance_tags WHERE user_id = ? AND id = ?`, userID, tagID)
	})
	if err != nil {
		return err
	}
	if rows == 0 {
		return domain.ErrFinanceInvalidPayload
	}
	return nil
}

func (r *sqliteFinanceProRepo) ListTransactionTags(ctx context.Context, userID, txID string) ([]domain.FinanceTag, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT tg.id, tg.user_id, tg.name, tg.color_token, COALESCE(tg.icon_key,''),
		       COALESCE(tg.auto_start_date,''), COALESCE(tg.auto_end_date,''), tg.is_active, tg.created_at
		FROM finance_tags tg
		JOIN finance_transaction_tags tt ON tt.tag_id = tg.id
		WHERE tt.user_id = ? AND tt.transaction_id = ?
		ORDER BY tg.name ASC
	`, userID, txID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.FinanceTag
	for rows.Next() {
		var t domain.FinanceTag
		var activeInt int
		if err := rows.Scan(
			&t.ID, &t.UserID, &t.Name, &t.ColorToken, &t.IconKey,
			&t.AutoStartDate, &t.AutoEndDate, &activeInt, &t.CreatedAt,
		); err != nil {
			return nil, err
		}
		t.IsActive = activeInt != 0
		out = append(out, t)
	}
	return out, rows.Err()
}

func (r *sqliteFinanceProRepo) SetTransactionTags(ctx context.Context, userID, txID string, tagIDs []string) error {
	var exists string
	if err := r.db.QueryRowContext(ctx, `SELECT id FROM finance_transactions WHERE user_id = ? AND id = ?`, userID, txID).Scan(&exists); err != nil {
		return domain.ErrFinanceInvalidPayload
	}
	return database.ExecuteQueuedWrite(ctx, func() error {
		tx, txErr := r.db.BeginTx(ctx, nil)
		if txErr != nil {
			return txErr
		}
		defer tx.Rollback()

		if _, e := tx.ExecContext(ctx, `DELETE FROM finance_transaction_tags WHERE user_id = ? AND transaction_id = ?`, userID, txID); e != nil {
			return e
		}
		for _, tid := range tagIDs {
			clean := strings.TrimSpace(tid)
			if clean == "" {
				continue
			}
			if _, e := tx.ExecContext(ctx, `
				INSERT OR IGNORE INTO finance_transaction_tags (transaction_id, tag_id, user_id)
				SELECT ?, id, ? FROM finance_tags WHERE user_id = ? AND id = ?
			`, txID, userID, userID, clean); e != nil {
				return e
			}
		}
		return tx.Commit()
	})
}

// ApplyAutoTagsForUser aplica automaticamente tags com janela de datas (Modo Viagem / Projeto).
func (r *sqliteFinanceProRepo) ApplyAutoTagsForUser(ctx context.Context, userID string) (int, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, auto_start_date, auto_end_date
		FROM finance_tags
		WHERE user_id = ? AND is_active = 1
		  AND COALESCE(auto_start_date, '') <> ''
		  AND COALESCE(auto_end_date, '') <> ''
	`, userID)
	if err != nil {
		return 0, err
	}
	defer rows.Close()

	type rangeTag struct{ id, start, end string }
	var tags []rangeTag
	for rows.Next() {
		var rt rangeTag
		if sErr := rows.Scan(&rt.id, &rt.start, &rt.end); sErr == nil {
			tags = append(tags, rt)
		}
	}
	if len(tags) == 0 {
		return 0, nil
	}

	var applied int
	err = database.ExecuteQueuedWrite(ctx, func() error {
		for _, rt := range tags {
			res, e := r.db.ExecContext(ctx, `
				INSERT OR IGNORE INTO finance_transaction_tags (transaction_id, tag_id, user_id)
				SELECT id, ?, user_id
				FROM finance_transactions
				WHERE user_id = ?
				  AND substr(occurred_at, 1, 10) >= ?
				  AND substr(occurred_at, 1, 10) <= ?
			`, rt.id, userID, rt.start, rt.end)
			if e != nil {
				return e
			}
			if n, _ := res.RowsAffected(); n > 0 {
				applied += int(n)
			}
		}
		return nil
	})
	return applied, err
}
