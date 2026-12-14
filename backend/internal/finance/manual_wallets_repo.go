package finance

import (
	"context"
	"database/sql"
	"errors"
	"math"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/google/uuid"
)

func (r *sqliteFinanceProRepo) UpsertManualAccount(ctx context.Context, userID string, in domain.ManualAccountInput) (*domain.FinanceAccount, error) {
	name := strings.TrimSpace(in.Name)
	if strings.TrimSpace(userID) == "" || name == "" {
		return nil, domain.ErrFinanceInvalidPayload
	}
	subtype := strings.ToUpper(strings.TrimSpace(in.AccountSubtype))
	switch subtype {
	case "CASH", "MEAL_VOUCHER", "FOOD_VOUCHER":
	default:
		subtype = "CASH"
	}

	id := strings.TrimSpace(in.ID)
	if id == "" {
		id = uuid.NewString()
	}
	now := time.Now().UTC()
	pluggyAccountID := "manual_" + id
	instName := "Carteira Manual"
	if subtype == "MEAL_VOUCHER" {
		instName = "Vale Refeição"
	} else if subtype == "FOOD_VOUCHER" {
		instName = "Vale Alimentação"
	}
	if b := strings.TrimSpace(in.BrandKey); b != "" {
		instName = b
	}

	acc := &domain.FinanceAccount{
		ID:                  id,
		UserID:              userID,
		PluggyAccountID:     pluggyAccountID,
		InstitutionName:     instName,
		AccountType:         domain.AccountTypeBank,
		AccountSubtype:      subtype,
		Name:                name,
		Balance:             in.Balance,
		CurrencyCode:        "BRL",
		Source:              "MANUAL",
		BrandKey:            strings.TrimSpace(in.BrandKey),
		MonthlyCreditAmount: in.MonthlyCreditAmount,
		MonthlyCreditDay:    in.MonthlyCreditDay,
		UpdatedAt:           now,
	}

	err := database.ExecuteQueuedWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO finance_accounts (
				id, user_id, connection_id, pluggy_account_id, institution_name,
				account_type, account_subtype, name, balance, currency_code,
				source, brand_key, monthly_credit_amount, monthly_credit_day, updated_at
			) VALUES (?, ?, NULL, ?, ?, 'BANK', ?, ?, ?, 'BRL', 'MANUAL', ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				institution_name = excluded.institution_name,
				account_subtype = excluded.account_subtype,
				name = excluded.name,
				balance = excluded.balance,
				brand_key = excluded.brand_key,
				monthly_credit_amount = excluded.monthly_credit_amount,
				monthly_credit_day = excluded.monthly_credit_day,
				updated_at = excluded.updated_at
			WHERE finance_accounts.user_id = excluded.user_id AND finance_accounts.source = 'MANUAL'
		`, acc.ID, acc.UserID, acc.PluggyAccountID, acc.InstitutionName,
			acc.AccountSubtype, acc.Name, acc.Balance, acc.BrandKey,
			acc.MonthlyCreditAmount, acc.MonthlyCreditDay, acc.UpdatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return acc, nil
}

func (r *sqliteFinanceProRepo) DeleteManualAccount(ctx context.Context, userID, accountID string) error {
	rows, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return r.db.ExecContext(ctx, `
			DELETE FROM finance_accounts WHERE user_id = ? AND id = ? AND source = 'MANUAL'
		`, userID, accountID)
	})
	if err != nil {
		return err
	}
	if rows == 0 {
		return domain.ErrFinanceAccountNotFound
	}
	return nil
}

func (r *sqliteFinanceProRepo) CreateManualTransaction(ctx context.Context, userID string, in domain.ManualTransactionInput) (*domain.FinanceTransaction, error) {
	desc := SanitizeFinancialDescription(in.Description)
	if strings.TrimSpace(userID) == "" || strings.TrimSpace(in.AccountID) == "" || desc == "" || math.Abs(in.Amount) <= 0 {
		return nil, domain.ErrFinanceInvalidPayload
	}

	var accSource string
	err := r.db.QueryRowContext(ctx, `SELECT COALESCE(source, 'OPEN_FINANCE') FROM finance_accounts WHERE user_id = ? AND id = ?`, userID, in.AccountID).Scan(&accSource)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, domain.ErrFinanceAccountNotFound
	}
	if err != nil {
		return nil, err
	}

	txType := domain.TxDebit
	signedAmt := -math.Abs(in.Amount)
	if strings.EqualFold(in.TransactionType, "CREDIT") {
		txType = domain.TxCredit
		signedAmt = math.Abs(in.Amount)
	}

	cat := strings.TrimSpace(in.Category)
	if cat == "" {
		cat = "Outros"
	}
	occAt := time.Now().UTC()
	if in.OccurredAt != nil && !in.OccurredAt.IsZero() {
		occAt = in.OccurredAt.UTC()
	}

	txID := uuid.NewString()
	now := time.Now().UTC()
	item := &domain.FinanceTransaction{
		ID:                  txID,
		UserID:              userID,
		AccountID:           in.AccountID,
		PluggyTransactionID: "manual_tx_" + txID,
		Description:         desc,
		CleanMerchantName:   desc,
		Amount:              signedAmt,
		TransactionType:     txType,
		PaymentMethod:       "MANUAL",
		Category:            cat,
		OccurredAt:          occAt,
		CreatedAt:           now,
		Status:              "POSTED",
		Source:              "MANUAL",
	}

	err = database.ExecuteQueuedWrite(ctx, func() error {
		tx, txErr := r.db.BeginTx(ctx, nil)
		if txErr != nil {
			return txErr
		}
		defer tx.Rollback()

		if _, e := tx.ExecContext(ctx, `
			INSERT INTO finance_transactions (
				id, user_id, account_id, pluggy_transaction_id, description,
				clean_merchant_name, amount, transaction_type, payment_method,
				category, is_recurring, occurred_at, created_at, tx_status, source
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'MANUAL', ?, 0, ?, ?, 'POSTED', 'MANUAL')
		`, item.ID, item.UserID, item.AccountID, item.PluggyTransactionID, item.Description,
			item.CleanMerchantName, item.Amount, item.TransactionType, item.Category,
			item.OccurredAt, item.CreatedAt); e != nil {
			return e
		}

		if accSource == "MANUAL" {
			if _, e := tx.ExecContext(ctx, `
				UPDATE finance_accounts SET balance = balance + ?, updated_at = ?
				WHERE user_id = ? AND id = ? AND source = 'MANUAL'
			`, item.Amount, now, userID, item.AccountID); e != nil {
				return e
			}
		}
		return tx.Commit()
	})
	if err != nil {
		return nil, err
	}
	return item, nil
}

func (r *sqliteFinanceProRepo) DeleteManualTransaction(ctx context.Context, userID, txID string) error {
	var accID string
	var amt float64
	var accSource string
	err := r.db.QueryRowContext(ctx, `
		SELECT t.account_id, t.amount, COALESCE(a.source, 'OPEN_FINANCE')
		FROM finance_transactions t
		LEFT JOIN finance_accounts a ON a.id = t.account_id
		WHERE t.user_id = ? AND t.id = ? AND t.source = 'MANUAL'
	`, userID, txID).Scan(&accID, &amt, &accSource)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.ErrFinanceInvalidPayload
	}
	if err != nil {
		return err
	}

	return database.ExecuteQueuedWrite(ctx, func() error {
		tx, txErr := r.db.BeginTx(ctx, nil)
		if txErr != nil {
			return txErr
		}
		defer tx.Rollback()

		if _, e := tx.ExecContext(ctx, `DELETE FROM finance_transactions WHERE user_id = ? AND id = ? AND source = 'MANUAL'`, userID, txID); e != nil {
			return e
		}
		if accSource == "MANUAL" && accID != "" {
			if _, e := tx.ExecContext(ctx, `
				UPDATE finance_accounts SET balance = balance - ?, updated_at = ?
				WHERE user_id = ? AND id = ? AND source = 'MANUAL'
			`, amt, time.Now().UTC(), userID, accID); e != nil {
				return e
			}
		}
		return tx.Commit()
	})
}
