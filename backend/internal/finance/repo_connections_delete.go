package finance

import (
	"context"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// DeleteConnection remove uma conexão Open Finance junto com suas contas e transações vinculadas,
// preservando carteiras manuais (connection_id NULL).
func (r *sqliteFinanceRepo) DeleteConnection(ctx context.Context, userID, connectionID string) error {
	var rows int64
	err := database.ExecuteQueuedWrite(ctx, func() error {
		tx, txErr := r.db.BeginTx(ctx, nil)
		if txErr != nil {
			return txErr
		}
		defer tx.Rollback()

		if _, e := tx.ExecContext(ctx, `
			DELETE FROM finance_transactions
			WHERE user_id = ? AND account_id IN (
				SELECT id FROM finance_accounts WHERE user_id = ? AND connection_id = ?
			)
		`, userID, userID, connectionID); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, `
			DELETE FROM finance_accounts WHERE user_id = ? AND connection_id = ?
		`, userID, connectionID); e != nil {
			return e
		}
		res, e := tx.ExecContext(ctx, `DELETE FROM finance_connections WHERE user_id = ? AND id = ?`, userID, connectionID)
		if e != nil {
			return e
		}
		rows, e = res.RowsAffected()
		if e != nil {
			return e
		}
		return tx.Commit()
	})
	if err != nil {
		return err
	}
	if rows == 0 {
		return domain.ErrFinanceConnectionNotFound
	}
	return nil
}
