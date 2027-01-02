package finance

import (
	"context"
	"database/sql"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func deleteAccountsCascadeTx(ctx context.Context, tx *sql.Tx, userID string, accountIDs []string) error {
	if len(accountIDs) == 0 {
		return nil
	}
	placeholders := strings.Repeat("?,", len(accountIDs))
	placeholders = placeholders[:len(placeholders)-1]

	accArgs := make([]any, 0, len(accountIDs)+1)
	accArgs = append(accArgs, userID)
	for _, id := range accountIDs {
		accArgs = append(accArgs, id)
	}

	// 1. Sub-entidades de transações das contas removidas
	if _, e := tx.ExecContext(ctx, `
		DELETE FROM finance_transaction_splits
		WHERE transaction_id IN (
			SELECT id FROM finance_transactions WHERE user_id = ? AND account_id IN (`+placeholders+`)
		)
	`, accArgs...); e != nil {
		return e
	}
	reimbArgs := make([]any, 0, len(accArgs)*2+1)
	reimbArgs = append(reimbArgs, userID)
	reimbArgs = append(reimbArgs, accArgs...)
	reimbArgs = append(reimbArgs, accArgs...)
	if _, e := tx.ExecContext(ctx, `
		DELETE FROM finance_reimbursement_links
		WHERE user_id = ? AND (
			expense_tx_id IN (SELECT id FROM finance_transactions WHERE user_id = ? AND account_id IN (`+placeholders+`))
			OR credit_tx_id IN (SELECT id FROM finance_transactions WHERE user_id = ? AND account_id IN (`+placeholders+`))
		)
	`, reimbArgs...); e != nil {
		return e
	}
	if _, e := tx.ExecContext(ctx, `
		DELETE FROM finance_transaction_tags
		WHERE transaction_id IN (
			SELECT id FROM finance_transactions WHERE user_id = ? AND account_id IN (`+placeholders+`)
		)
	`, accArgs...); e != nil {
		return e
	}

	// 2. Transações enriquecidas e transações brutas
	enrArgs := make([]any, 0, len(accArgs)*2+1)
	enrArgs = append(enrArgs, userID)
	for _, id := range accountIDs {
		enrArgs = append(enrArgs, id)
	}
	enrArgs = append(enrArgs, accArgs...)
	if _, e := tx.ExecContext(ctx, `
		DELETE FROM enriched_transactions
		WHERE user_id = ? AND (
			account_id IN (`+placeholders+`)
			OR pluggy_tx_id IN (
				SELECT COALESCE(pluggy_transaction_id, '') FROM finance_transactions WHERE user_id = ? AND account_id IN (`+placeholders+`)
			)
		)
	`, enrArgs...); e != nil {
		return e
	}
	if _, e := tx.ExecContext(ctx, `
		DELETE FROM finance_transactions WHERE user_id = ? AND account_id IN (`+placeholders+`)
	`, accArgs...); e != nil {
		return e
	}

	// 3. Faturas, parcelamentos, preferências de cartão e recorrentes das contas
	if _, e := tx.ExecContext(ctx, `
		DELETE FROM finance_credit_bills WHERE user_id = ? AND account_id IN (`+placeholders+`)
	`, accArgs...); e != nil {
		return e
	}
	if _, e := tx.ExecContext(ctx, `
		DELETE FROM finance_installment_plans WHERE user_id = ? AND account_id IN (`+placeholders+`)
	`, accArgs...); e != nil {
		return e
	}
	if _, e := tx.ExecContext(ctx, `
		DELETE FROM finance_card_prefs WHERE user_id = ? AND account_id IN (`+placeholders+`)
	`, accArgs...); e != nil {
		return e
	}
	if _, e := tx.ExecContext(ctx, `
		DELETE FROM finance_recurring_bills WHERE user_id = ? AND account_id IN (`+placeholders+`)
	`, accArgs...); e != nil {
		return e
	}

	// 4. Contas propriamente ditas
	if _, e := tx.ExecContext(ctx, `
		DELETE FROM finance_accounts WHERE user_id = ? AND id IN (`+placeholders+`)
	`, accArgs...); e != nil {
		return e
	}
	return nil
}

// DeleteConnection remove uma conexão Open Finance junto com todas as suas contas, transações,
// investimentos, empréstimos, faturas, recorrentes e contas Open Finance órfãs, preservando carteiras manuais.
func (r *sqliteFinanceRepo) DeleteConnection(ctx context.Context, userID, connectionID string) error {
	var rows int64
	err := database.ExecuteQueuedWrite(ctx, func() error {
		tx, txErr := r.db.BeginTx(ctx, nil)
		if txErr != nil {
			return txErr
		}
		defer tx.Rollback()

		res, e := tx.ExecContext(ctx, `DELETE FROM finance_connections WHERE user_id = ? AND id = ?`, userID, connectionID)
		if e != nil {
			return e
		}
		rows, e = res.RowsAffected()
		if e != nil {
			return e
		}
		if rows == 0 {
			return nil
		}

		// Coleta contas desta conexão + quaisquer contas OPEN_FINANCE órfãs (sem conexão válida restante).
		accRows, qErr := tx.QueryContext(ctx, `
			SELECT id FROM finance_accounts
			WHERE user_id = ?
			  AND COALESCE(source, 'OPEN_FINANCE') <> 'MANUAL'
			  AND (
			    connection_id = ?
			    OR connection_id IS NULL
			    OR connection_id = ''
			    OR connection_id NOT IN (SELECT id FROM finance_connections WHERE user_id = ?)
			  )
		`, userID, connectionID, userID)
		if qErr != nil {
			return qErr
		}
		var accountIDs []string
		for accRows.Next() {
			var id string
			if err := accRows.Scan(&id); err == nil && id != "" {
				accountIDs = append(accountIDs, id)
			}
		}
		_ = accRows.Close()

		if e := deleteAccountsCascadeTx(ctx, tx, userID, accountIDs); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, `
			DELETE FROM finance_investments
			WHERE user_id = ? AND (
				connection_id = ?
				OR connection_id IS NULL
				OR connection_id = ''
				OR connection_id NOT IN (SELECT id FROM finance_connections WHERE user_id = ?)
			)
		`, userID, connectionID, userID); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, `
			DELETE FROM finance_loans
			WHERE user_id = ? AND (
				connection_id = ?
				OR connection_id IS NULL
				OR connection_id = ''
				OR connection_id NOT IN (SELECT id FROM finance_connections WHERE user_id = ?)
			)
		`, userID, connectionID, userID); e != nil {
			return e
		}
		// Limpa enriched_transactions órfãs e auto_detected recorrentes se não houver mais transações Open Finance.
		if _, e := tx.ExecContext(ctx, `
			DELETE FROM enriched_transactions
			WHERE user_id = ? AND pluggy_tx_id NOT IN (
				SELECT COALESCE(pluggy_transaction_id, '') FROM finance_transactions WHERE user_id = ?
			)
		`, userID, userID); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, `
			DELETE FROM finance_recurring_bills
			WHERE user_id = ? AND source = 'auto_detected'
			  AND NOT EXISTS (SELECT 1 FROM finance_transactions t WHERE t.user_id = ?)
		`, userID, userID); e != nil {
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

// DeleteAllConnections desconecta todos os bancos Open Finance e expurga 100% dos dados sincronizados
// da Pluggy + backup BYOK, preservando estritamente carteiras e lançamentos manuais.
func (r *sqliteFinanceRepo) DeleteAllConnections(ctx context.Context, userID string) error {
	return database.ExecuteQueuedWrite(ctx, func() error {
		tx, txErr := r.db.BeginTx(ctx, nil)
		if txErr != nil {
			return txErr
		}
		defer tx.Rollback()

		accRows, qErr := tx.QueryContext(ctx, `
			SELECT id FROM finance_accounts
			WHERE user_id = ? AND COALESCE(source, 'OPEN_FINANCE') <> 'MANUAL'
		`, userID)
		if qErr != nil {
			return qErr
		}
		var accountIDs []string
		for accRows.Next() {
			var id string
			if err := accRows.Scan(&id); err == nil && id != "" {
				accountIDs = append(accountIDs, id)
			}
		}
		_ = accRows.Close()

		if e := deleteAccountsCascadeTx(ctx, tx, userID, accountIDs); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, `DELETE FROM finance_connections WHERE user_id = ?`, userID); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, `DELETE FROM finance_investments WHERE user_id = ?`, userID); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, `DELETE FROM finance_loans WHERE user_id = ?`, userID); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, `DELETE FROM finance_byok_backup WHERE user_id = ?`, userID); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, `
			DELETE FROM finance_recurring_bills WHERE user_id = ? AND source = 'auto_detected'
		`, userID); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, `
			DELETE FROM enriched_transactions
			WHERE user_id = ? AND pluggy_tx_id NOT IN (
				SELECT COALESCE(pluggy_transaction_id, '') FROM finance_transactions WHERE user_id = ?
			)
		`, userID, userID); e != nil {
			return e
		}
		return tx.Commit()
	})
}
