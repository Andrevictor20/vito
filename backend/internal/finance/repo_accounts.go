package finance

import (
	"context"
	"database/sql"
	"errors"

	"github.com/andrevmp/vito/backend/internal/domain"
)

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
		a.InstitutionName = decryptFinanceField(r.encKey, a.InstitutionName)
		a.Name = decryptFinanceField(r.encKey, a.Name)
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
	a.InstitutionName = decryptFinanceField(r.encKey, a.InstitutionName)
	a.Name = decryptFinanceField(r.encKey, a.Name)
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
