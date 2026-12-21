package finance

import (
	"context"
	"database/sql"
	"errors"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/google/uuid"
)

// FinanceRepository define o contrato de persistência financeira em SQLite.
type FinanceRepository interface {
	UpsertConnection(ctx context.Context, conn *domain.FinanceConnection) error
	GetConnection(ctx context.Context, userID, connectionID string) (*domain.FinanceConnection, error)
	GetConnectionByPluggyItemID(ctx context.Context, userID, pluggyItemID string) (*domain.FinanceConnection, error)
	FindConnectionByPluggyItemID(ctx context.Context, pluggyItemID string) (*domain.FinanceConnection, error)
	ListConnections(ctx context.Context, userID string) ([]domain.FinanceConnection, error)
	UpdateConnectionStatus(ctx context.Context, userID, connectionID string, upd domain.FinanceConnectionStatusUpdate) error
	DeleteConnection(ctx context.Context, userID, connectionID string) error

	UpsertAccountsBatch(ctx context.Context, userID string, accounts []domain.FinanceAccount) error
	ListAccounts(ctx context.Context, userID string) ([]domain.FinanceAccount, error)
	GetAccount(ctx context.Context, userID, accountID string) (*domain.FinanceAccount, error)

	UpsertTransactionsBatch(ctx context.Context, userID string, transactions []domain.FinanceTransaction) error
	ListTransactions(ctx context.Context, userID string, limit, offset int) ([]domain.FinanceTransaction, error)
	ListTransactionsByCategory(ctx context.Context, userID, category string, limit, offset int) ([]domain.FinanceTransaction, error)

	GetFinancialSummary(ctx context.Context, userID string, now time.Time) (*domain.FinancialSummary, error)
	ListBudgetsAndGoals(ctx context.Context, userID string) ([]domain.FinanceBudgetAndGoal, error)

	UpsertByokBackup(ctx context.Context, backup *domain.FinanceByokBackup) error
	GetByokBackup(ctx context.Context, userID string) (*domain.FinanceByokBackup, error)
	DeleteByokBackup(ctx context.Context, userID string) error
}

type sqliteFinanceRepo struct {
	db *sql.DB
}

// NewFinanceRepository instancia o repositório financeiro com SQLite WAL.
func NewFinanceRepository(db *sql.DB) FinanceRepository {
	return &sqliteFinanceRepo{db: db}
}

func (r *sqliteFinanceRepo) UpsertConnection(ctx context.Context, conn *domain.FinanceConnection) error {
	if conn.ID == "" {
		conn.ID = uuid.NewString()
	}
	now := time.Now().UTC()
	if conn.CreatedAt.IsZero() {
		conn.CreatedAt = now
	}
	conn.UpdatedAt = now

	query := `
		INSERT INTO finance_connections (
			id, user_id, pluggy_item_id, connector_id, institution_name, status,
			last_sync_at, last_attempt_at, last_bank_refresh_at,
			pluggy_last_updated_at, next_auto_sync_at, last_webhook_at,
			pluggy_execution_status, last_error_code, last_error_message,
			consecutive_failures, consent_expires_at, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(pluggy_item_id) DO UPDATE SET
			connector_id = CASE WHEN excluded.connector_id > 0 THEN excluded.connector_id ELSE finance_connections.connector_id END,
			institution_name = excluded.institution_name,
			status = excluded.status,
			last_sync_at = COALESCE(excluded.last_sync_at, finance_connections.last_sync_at),
			last_attempt_at = COALESCE(excluded.last_attempt_at, finance_connections.last_attempt_at),
			last_bank_refresh_at = COALESCE(excluded.last_bank_refresh_at, finance_connections.last_bank_refresh_at),
			pluggy_last_updated_at = COALESCE(excluded.pluggy_last_updated_at, finance_connections.pluggy_last_updated_at),
			next_auto_sync_at = COALESCE(excluded.next_auto_sync_at, finance_connections.next_auto_sync_at),
			last_webhook_at = COALESCE(excluded.last_webhook_at, finance_connections.last_webhook_at),
			pluggy_execution_status = excluded.pluggy_execution_status,
			last_error_code = excluded.last_error_code,
			last_error_message = excluded.last_error_message,
			consecutive_failures = excluded.consecutive_failures,
			consent_expires_at = COALESCE(excluded.consent_expires_at, finance_connections.consent_expires_at),
			updated_at = excluded.updated_at
		WHERE finance_connections.user_id = excluded.user_id
	`
	rows, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return r.db.ExecContext(ctx, query,
			conn.ID, conn.UserID, conn.PluggyItemID, conn.ConnectorID, conn.InstitutionName,
			conn.Status, conn.LastSyncAt, conn.LastAttemptAt, conn.LastBankRefreshAt,
			conn.PluggyLastUpdatedAt, conn.NextAutoSyncAt, conn.LastWebhookAt,
			conn.PluggyExecutionStatus, conn.LastErrorCode, conn.LastErrorMessage,
			conn.ConsecutiveFailures, conn.ConsentExpiresAt, conn.CreatedAt, conn.UpdatedAt,
		)
	})
	if err != nil {
		return err
	}
	if rows == 0 {
		return domain.ErrFinanceConnectionNotFound
	}
	return nil
}

const connectionSelectCols = `
	id, user_id, pluggy_item_id, connector_id, institution_name, status,
	last_sync_at, last_attempt_at, last_bank_refresh_at,
	pluggy_last_updated_at, next_auto_sync_at, last_webhook_at,
	COALESCE(pluggy_execution_status, ''), COALESCE(last_error_code, ''), COALESCE(last_error_message, ''),
	COALESCE(consecutive_failures, 0), consent_expires_at, created_at, updated_at
`

func (r *sqliteFinanceRepo) GetConnection(ctx context.Context, userID, connectionID string) (*domain.FinanceConnection, error) {
	query := `SELECT ` + connectionSelectCols + ` FROM finance_connections WHERE user_id = ? AND id = ?`
	row := r.db.QueryRowContext(ctx, query, userID, connectionID)
	return scanConnection(row)
}

func (r *sqliteFinanceRepo) GetConnectionByPluggyItemID(ctx context.Context, userID, pluggyItemID string) (*domain.FinanceConnection, error) {
	query := `SELECT ` + connectionSelectCols + ` FROM finance_connections WHERE user_id = ? AND pluggy_item_id = ?`
	row := r.db.QueryRowContext(ctx, query, userID, pluggyItemID)
	return scanConnection(row)
}

func (r *sqliteFinanceRepo) FindConnectionByPluggyItemID(ctx context.Context, pluggyItemID string) (*domain.FinanceConnection, error) {
	query := `SELECT ` + connectionSelectCols + ` FROM finance_connections WHERE pluggy_item_id = ? LIMIT 1`
	row := r.db.QueryRowContext(ctx, query, pluggyItemID)
	return scanConnection(row)
}

func scanConnection(scanner interface{ Scan(dest ...any) error }) (*domain.FinanceConnection, error) {
	var conn domain.FinanceConnection
	var lastSync, lastAttempt, lastRefresh, pluggyUpdated, nextAutoSync, lastWebhook, consentExp sql.NullTime
	err := scanner.Scan(
		&conn.ID, &conn.UserID, &conn.PluggyItemID, &conn.ConnectorID, &conn.InstitutionName,
		&conn.Status, &lastSync, &lastAttempt, &lastRefresh,
		&pluggyUpdated, &nextAutoSync, &lastWebhook,
		&conn.PluggyExecutionStatus, &conn.LastErrorCode, &conn.LastErrorMessage,
		&conn.ConsecutiveFailures, &consentExp, &conn.CreatedAt, &conn.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, domain.ErrFinanceConnectionNotFound
	}
	if err != nil {
		return nil, err
	}
	if lastSync.Valid {
		t := lastSync.Time.UTC()
		conn.LastSyncAt = &t
	}
	if lastAttempt.Valid {
		t := lastAttempt.Time.UTC()
		conn.LastAttemptAt = &t
	}
	if lastRefresh.Valid {
		t := lastRefresh.Time.UTC()
		conn.LastBankRefreshAt = &t
	}
	if pluggyUpdated.Valid {
		t := pluggyUpdated.Time.UTC()
		conn.PluggyLastUpdatedAt = &t
	}
	if nextAutoSync.Valid {
		t := nextAutoSync.Time.UTC()
		conn.NextAutoSyncAt = &t
	}
	if lastWebhook.Valid {
		t := lastWebhook.Time.UTC()
		conn.LastWebhookAt = &t
	}
	if consentExp.Valid {
		t := consentExp.Time.UTC()
		conn.ConsentExpiresAt = &t
	}
	return &conn, nil
}

func (r *sqliteFinanceRepo) ListConnections(ctx context.Context, userID string) ([]domain.FinanceConnection, error) {
	query := `SELECT ` + connectionSelectCols + ` FROM finance_connections WHERE user_id = ? ORDER BY created_at DESC`
	rows, err := r.db.QueryContext(ctx, query, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []domain.FinanceConnection
	for rows.Next() {
		c, err := scanConnection(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, *c)
	}
	return list, rows.Err()
}

func (r *sqliteFinanceRepo) UpdateConnectionStatus(ctx context.Context, userID, connectionID string, upd domain.FinanceConnectionStatusUpdate) error {
	now := time.Now().UTC()
	attemptAt := now
	if upd.LastAttemptAt != nil {
		attemptAt = upd.LastAttemptAt.UTC()
	}
	query := `
		UPDATE finance_connections
		SET status = ?,
		    pluggy_execution_status = COALESCE(NULLIF(?, ''), pluggy_execution_status),
		    last_error_code = ?,
		    last_error_message = ?,
		    last_attempt_at = ?,
		    last_bank_refresh_at = COALESCE(?, last_bank_refresh_at),
		    pluggy_last_updated_at = COALESCE(?, pluggy_last_updated_at),
		    next_auto_sync_at = COALESCE(?, next_auto_sync_at),
		    last_webhook_at = COALESCE(?, last_webhook_at),
		    consent_expires_at = COALESCE(?, consent_expires_at),
		    consecutive_failures = CASE WHEN ? THEN 0 ELSE consecutive_failures + 1 END,
		    updated_at = ?
		WHERE user_id = ? AND id = ?
	`
	rows, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return r.db.ExecContext(ctx, query,
			upd.Status, upd.PluggyExecutionStatus,
			upd.LastErrorCode, upd.LastErrorMessage,
			attemptAt, upd.LastBankRefreshAt,
			upd.PluggyLastUpdatedAt, upd.NextAutoSyncAt, upd.LastWebhookAt,
			upd.ConsentExpiresAt,
			upd.ResetFailures, now,
			userID, connectionID,
		)
	})
	if err != nil {
		return err
	}
	if rows == 0 {
		return domain.ErrFinanceConnectionNotFound
	}
	return nil
}

func (r *sqliteFinanceRepo) DeleteConnection(ctx context.Context, userID, connectionID string) error {
	var rows int64
	err := database.ExecuteQueuedWrite(ctx, func() error {
		tx, txErr := r.db.BeginTx(ctx, nil)
		if txErr != nil {
			return txErr
		}
		defer tx.Rollback()

		// Remove transações das contas vinculadas à conexão (evita deixar extrato/saldos órfãos).
		if _, e := tx.ExecContext(ctx, `
			DELETE FROM finance_transactions
			WHERE user_id = ? AND account_id IN (
				SELECT id FROM finance_accounts WHERE user_id = ? AND connection_id = ?
			)
		`, userID, userID, connectionID); e != nil {
			return e
		}
		// Remove contas Open Finance da conexão; carteiras manuais (connection_id NULL) são preservadas.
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

func (r *sqliteFinanceRepo) UpsertAccountsBatch(ctx context.Context, userID string, accounts []domain.FinanceAccount) error {
	if len(accounts) == 0 {
		return nil
	}
	return database.ExecuteQueuedWrite(ctx, func() error {
		tx, err := r.db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		defer tx.Rollback()

		stmt, err := tx.PrepareContext(ctx, `
			INSERT INTO finance_accounts (
				id, user_id, connection_id, pluggy_account_id, institution_name,
				account_type, account_subtype, name, balance, credit_limit,
				available_credit_limit, currency_code, closing_day, due_day, minimum_payment, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(pluggy_account_id) DO UPDATE SET
				institution_name = excluded.institution_name,
				account_type = excluded.account_type,
				account_subtype = excluded.account_subtype,
				name = excluded.name,
				balance = excluded.balance,
				credit_limit = excluded.credit_limit,
				available_credit_limit = excluded.available_credit_limit,
				currency_code = excluded.currency_code,
				closing_day = COALESCE(excluded.closing_day, finance_accounts.closing_day),
				due_day = COALESCE(excluded.due_day, finance_accounts.due_day),
				minimum_payment = COALESCE(excluded.minimum_payment, finance_accounts.minimum_payment),
				updated_at = excluded.updated_at
			WHERE finance_accounts.user_id = excluded.user_id
		`)
		if err != nil {
			return err
		}
		defer stmt.Close()

		now := time.Now().UTC()
		for _, a := range accounts {
			id := a.ID
			if id == "" {
				id = uuid.NewString()
			}
			currency := a.CurrencyCode
			if currency == "" {
				currency = "BRL"
			}
			var connID any = a.ConnectionID
			if a.ConnectionID == "" {
				connID = nil
			}
			_, err := stmt.ExecContext(ctx,
				id, userID, connID, a.PluggyAccountID, a.InstitutionName,
				a.AccountType, a.AccountSubtype, a.Name, a.Balance, a.CreditLimit,
				a.AvailableCreditLimit, currency, a.ClosingDay, a.DueDay, a.MinimumPayment, now,
			)
			if err != nil {
				return err
			}
		}
		return tx.Commit()
	})
}

func (r *sqliteFinanceRepo) ListAccounts(ctx context.Context, userID string) ([]domain.FinanceAccount, error) {
	query := `
		SELECT id, user_id, connection_id, pluggy_account_id, institution_name,
		       account_type, account_subtype, name, balance, credit_limit,
		       available_credit_limit, currency_code, closing_day, due_day, minimum_payment,
		       COALESCE(source, 'OPEN_FINANCE'), COALESCE(brand_key, ''),
		       monthly_credit_amount, monthly_credit_day, updated_at
		FROM finance_accounts
		WHERE user_id = ?
		ORDER BY institution_name ASC, name ASC
	`
	rows, err := r.db.QueryContext(ctx, query, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var accounts []domain.FinanceAccount
	for rows.Next() {
		var a domain.FinanceAccount
		var connID, sub sql.NullString
		var credLimit, availLimit, minPay, mCreditAmt sql.NullFloat64
		var closing, due, mCreditDay sql.NullInt64
		err := rows.Scan(
			&a.ID, &a.UserID, &connID, &a.PluggyAccountID, &a.InstitutionName,
			&a.AccountType, &sub, &a.Name, &a.Balance, &credLimit,
			&availLimit, &a.CurrencyCode, &closing, &due, &minPay,
			&a.Source, &a.BrandKey, &mCreditAmt, &mCreditDay, &a.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		applyAccountCycle(&a, closing, due, minPay)
		if connID.Valid {
			a.ConnectionID = connID.String
		}
		if sub.Valid {
			a.AccountSubtype = sub.String
		}
		if credLimit.Valid {
			v := credLimit.Float64
			a.CreditLimit = &v
		}
		if availLimit.Valid {
			v := availLimit.Float64
			a.AvailableCreditLimit = &v
		}
		if mCreditAmt.Valid {
			v := mCreditAmt.Float64
			a.MonthlyCreditAmount = &v
		}
		if mCreditDay.Valid {
			v := int(mCreditDay.Int64)
			a.MonthlyCreditDay = &v
		}
		accounts = append(accounts, a)
	}
	return accounts, rows.Err()
}

func (r *sqliteFinanceRepo) GetAccount(ctx context.Context, userID, accountID string) (*domain.FinanceAccount, error) {
	query := `
		SELECT id, user_id, connection_id, pluggy_account_id, institution_name,
		       account_type, account_subtype, name, balance, credit_limit,
		       available_credit_limit, currency_code, closing_day, due_day, minimum_payment,
		       COALESCE(source, 'OPEN_FINANCE'), COALESCE(brand_key, ''),
		       monthly_credit_amount, monthly_credit_day, updated_at
		FROM finance_accounts
		WHERE user_id = ? AND id = ?
	`
	row := r.db.QueryRowContext(ctx, query, userID, accountID)
	var a domain.FinanceAccount
	var connID, sub sql.NullString
	var credLimit, availLimit, minPay, mCreditAmt sql.NullFloat64
	var closing, due, mCreditDay sql.NullInt64
	err := row.Scan(
		&a.ID, &a.UserID, &connID, &a.PluggyAccountID, &a.InstitutionName,
		&a.AccountType, &sub, &a.Name, &a.Balance, &credLimit,
		&availLimit, &a.CurrencyCode, &closing, &due, &minPay,
		&a.Source, &a.BrandKey, &mCreditAmt, &mCreditDay, &a.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, domain.ErrFinanceAccountNotFound
	}
	if err != nil {
		return nil, err
	}
	applyAccountCycle(&a, closing, due, minPay)
	if connID.Valid {
		a.ConnectionID = connID.String
	}
	if sub.Valid {
		a.AccountSubtype = sub.String
	}
	if credLimit.Valid {
		v := credLimit.Float64
		a.CreditLimit = &v
	}
	if availLimit.Valid {
		v := availLimit.Float64
		a.AvailableCreditLimit = &v
	}
	if mCreditAmt.Valid {
		v := mCreditAmt.Float64
		a.MonthlyCreditAmount = &v
	}
	if mCreditDay.Valid {
		v := int(mCreditDay.Int64)
		a.MonthlyCreditDay = &v
	}
	return &a, nil
}

func (r *sqliteFinanceRepo) ListBudgetsAndGoals(ctx context.Context, userID string) ([]domain.FinanceBudgetAndGoal, error) {
	query := `
		SELECT id, user_id, kind, title, category_filter, target_amount,
		       current_amount, deadline_date, auto_alert_threshold, created_at, updated_at
		FROM finance_budgets_and_goals
		WHERE user_id = ?
		ORDER BY created_at DESC
	`
	rows, err := r.db.QueryContext(ctx, query, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []domain.FinanceBudgetAndGoal
	for rows.Next() {
		var item domain.FinanceBudgetAndGoal
		var catFilter, deadline sql.NullString
		err := rows.Scan(
			&item.ID, &item.UserID, &item.Kind, &item.Title, &catFilter,
			&item.TargetAmount, &item.CurrentAmount, &deadline,
			&item.AutoAlertThreshold, &item.CreatedAt, &item.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		if catFilter.Valid {
			item.CategoryFilter = catFilter.String
		}
		if deadline.Valid {
			item.DeadlineDate = deadline.String
		}
		list = append(list, item)
	}
	return list, rows.Err()
}

// applyAccountCycle copia os campos opcionais do ciclo do cartão (fechamento, vencimento, mínimo).
func applyAccountCycle(a *domain.FinanceAccount, closing, due sql.NullInt64, minPay sql.NullFloat64) {
	if closing.Valid {
		v := int(closing.Int64)
		a.ClosingDay = &v
	}
	if due.Valid {
		v := int(due.Int64)
		a.DueDay = &v
	}
	if minPay.Valid {
		v := minPay.Float64
		a.MinimumPayment = &v
	}
}
