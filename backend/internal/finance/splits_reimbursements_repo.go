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

// FinanceProRepository gerencia splits, reembolsos, carteiras manuais e ajustes F1-F3.
type FinanceProRepository interface {
	PatchTransaction(ctx context.Context, userID, txID string, in domain.FinanceTransactionPatchInput) error
	GetTransactionSplits(ctx context.Context, userID, txID string) ([]domain.FinanceTransactionSplit, error)
	ReplaceTransactionSplits(ctx context.Context, userID, txID string, items []domain.FinanceTransactionSplitItem) ([]domain.FinanceTransactionSplit, error)
	ListReimbursements(ctx context.Context, userID, txID string) ([]domain.FinanceReimbursementLink, error)
	AddReimbursement(ctx context.Context, userID, expenseTxID string, in domain.FinanceReimbursementInput) (*domain.FinanceReimbursementLink, error)
	DeleteReimbursement(ctx context.Context, userID, expenseTxID, linkID string) error
	ListReimbursementCandidates(ctx context.Context, userID, expenseTxID string) ([]domain.FinanceTransaction, error)
	UpsertManualAccount(ctx context.Context, userID string, in domain.ManualAccountInput) (*domain.FinanceAccount, error)
	DeleteManualAccount(ctx context.Context, userID, accountID string) error
	CreateManualTransaction(ctx context.Context, userID string, in domain.ManualTransactionInput) (*domain.FinanceTransaction, error)
	DeleteManualTransaction(ctx context.Context, userID, txID string) error
	// P2: F4, F5, F6
	UpsertInvestmentsBatch(ctx context.Context, userID, connectionID string, items []domain.FinanceInvestment) error
	UpsertLoansBatch(ctx context.Context, userID, connectionID string, items []domain.FinanceLoan) error
	GetWealthSummary(ctx context.Context, userID string, now time.Time) (*domain.FinanceWealthSummary, error)
	GetWealthHistory(ctx context.Context, userID string, months int) ([]domain.FinanceNetWorthSnapshot, error)
	ListTags(ctx context.Context, userID string) ([]domain.FinanceTag, error)
	UpsertTag(ctx context.Context, userID string, tag domain.FinanceTag) (*domain.FinanceTag, error)
	DeleteTag(ctx context.Context, userID, tagID string) error
	ListTransactionTags(ctx context.Context, userID, txID string) ([]domain.FinanceTag, error)
	SetTransactionTags(ctx context.Context, userID, txID string, tagIDs []string) error
	ApplyAutoTagsForUser(ctx context.Context, userID string) (int, error)
	GetLeaksAudit(ctx context.Context, userID string, months int) (*domain.FinanceLeaksReport, error)
	// P3: F8, F9, F12
	SaveReceipt(ctx context.Context, userID, txID, mimeType string, data []byte) (*domain.FinanceReceipt, error)
	ListReceipts(ctx context.Context, userID, txID string) ([]domain.FinanceReceipt, error)
	GetReceiptFile(ctx context.Context, userID, receiptID string) (*domain.FinanceReceipt, []byte, error)
	DeleteReceipt(ctx context.Context, userID, receiptID string) error
	GetTaxSummary(ctx context.Context, userID string, year int) (*domain.FinanceTaxSummary, error)
	ExportTaxZip(ctx context.Context, userID string, year int) ([]byte, error)
	ListPayableBills(ctx context.Context, userID, statusFilter string) ([]domain.FinancePayableBill, error)
	UpsertPayableBill(ctx context.Context, userID string, in domain.FinancePayableBill) (*domain.FinancePayableBill, error)
	DeletePayableBill(ctx context.Context, userID, billID string) error
	MarkPayableBillPaid(ctx context.Context, userID, billID, matchedTxID string) error
	ReconcilePayableBills(ctx context.Context, userID string) (int, error)
	GetCalendarSyncPrefs(ctx context.Context, userID string) (*domain.FinanceCalendarSyncPrefs, error)
	UpsertCalendarSyncPrefs(ctx context.Context, userID string, prefs domain.FinanceCalendarSyncPrefs) (*domain.FinanceCalendarSyncPrefs, error)
	BuildFinanceMilestones(ctx context.Context, userID string, from, to time.Time) ([]domain.FinanceCalendarMilestone, error)
	ProjectToAgenda(ctx context.Context, userID string, now time.Time) (int, error)
	IngestScannedBills(ctx context.Context, userID, source string, bills []domain.ScannedBill) (int, error)
}

type sqliteFinanceProRepo struct {
	db        *sql.DB
	calPusher domain.CalendarSyncPusher
}

// NewFinanceProRepository instancia o repositório de features Pro (P1: F1, F2, F3).
func NewFinanceProRepository(db *sql.DB) FinanceProRepository {
	return &sqliteFinanceProRepo{db: db}
}

func (r *sqliteFinanceProRepo) PatchTransaction(ctx context.Context, userID, txID string, in domain.FinanceTransactionPatchInput) error {
	var exists string
	if err := r.db.QueryRowContext(ctx, `SELECT id FROM finance_transactions WHERE user_id = ? AND id = ?`, userID, txID).Scan(&exists); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return domain.ErrFinanceInvalidPayload
		}
		return err
	}

	return database.ExecuteQueuedWrite(ctx, func() error {
		if in.Category != nil && strings.TrimSpace(*in.Category) != "" {
			if _, err := r.db.ExecContext(ctx, `UPDATE finance_transactions SET category = ? WHERE user_id = ? AND id = ?`, strings.TrimSpace(*in.Category), userID, txID); err != nil {
				return err
			}
		}
		if in.ExcludeFromTotals != nil {
			if _, err := r.db.ExecContext(ctx, `UPDATE finance_transactions SET exclude_from_totals = ? WHERE user_id = ? AND id = ?`, boolToInt(*in.ExcludeFromTotals), userID, txID); err != nil {
				return err
			}
		}
		if in.IsInternalTransfer != nil {
			if _, err := r.db.ExecContext(ctx, `UPDATE finance_transactions SET is_internal_transfer = ? WHERE user_id = ? AND id = ?`, boolToInt(*in.IsInternalTransfer), userID, txID); err != nil {
				return err
			}
		}
		if in.TaxDeductibleCategory != nil {
			if _, err := r.db.ExecContext(ctx, `UPDATE finance_transactions SET tax_deductible_category = ? WHERE user_id = ? AND id = ?`, nullIfEmpty(strings.TrimSpace(*in.TaxDeductibleCategory)), userID, txID); err != nil {
				return err
			}
		}
		return nil
	})
}

func (r *sqliteFinanceProRepo) GetTransactionSplits(ctx context.Context, userID, txID string) ([]domain.FinanceTransactionSplit, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, transaction_id, category, amount, COALESCE(tag_id,''), COALESCE(note,''), created_at
		FROM finance_transaction_splits
		WHERE user_id = ? AND transaction_id = ?
		ORDER BY created_at ASC
	`, userID, txID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.FinanceTransactionSplit
	for rows.Next() {
		var s domain.FinanceTransactionSplit
		if err := rows.Scan(&s.ID, &s.UserID, &s.TransactionID, &s.Category, &s.Amount, &s.TagID, &s.Note, &s.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *sqliteFinanceProRepo) ReplaceTransactionSplits(ctx context.Context, userID, txID string, items []domain.FinanceTransactionSplitItem) ([]domain.FinanceTransactionSplit, error) {
	var parentAmount float64
	err := r.db.QueryRowContext(ctx, `SELECT amount FROM finance_transactions WHERE user_id = ? AND id = ?`, userID, txID).Scan(&parentAmount)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, domain.ErrFinanceInvalidPayload
	}
	if err != nil {
		return nil, err
	}

	if len(items) > 0 {
		sum := 0.0
		for _, it := range items {
			if strings.TrimSpace(it.Category) == "" || math.Abs(it.Amount) <= 0 {
				return nil, domain.ErrFinanceInvalidPayload
			}
			sum += math.Abs(it.Amount)
		}
		if math.Abs(sum-math.Abs(parentAmount)) > 0.01 {
			return nil, domain.ErrFinanceInvalidPayload
		}
	}

	now := time.Now().UTC()
	out := make([]domain.FinanceTransactionSplit, 0, len(items))
	err = database.ExecuteQueuedWrite(ctx, func() error {
		tx, txErr := r.db.BeginTx(ctx, nil)
		if txErr != nil {
			return txErr
		}
		defer tx.Rollback()

		if _, e := tx.ExecContext(ctx, `DELETE FROM finance_transaction_splits WHERE user_id = ? AND transaction_id = ?`, userID, txID); e != nil {
			return e
		}
		for _, it := range items {
			amt := math.Abs(it.Amount)
			if parentAmount < 0 {
				amt = -amt
			}
			s := domain.FinanceTransactionSplit{
				ID:            uuid.NewString(),
				UserID:        userID,
				TransactionID: txID,
				Category:      strings.TrimSpace(it.Category),
				Amount:        amt,
				TagID:         strings.TrimSpace(it.TagID),
				Note:          strings.TrimSpace(it.Note),
				CreatedAt:     now,
			}
			if _, e := tx.ExecContext(ctx, `
				INSERT INTO finance_transaction_splits (id, user_id, transaction_id, category, amount, tag_id, note, created_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			`, s.ID, s.UserID, s.TransactionID, s.Category, s.Amount, nullIfEmpty(s.TagID), s.Note, s.CreatedAt); e != nil {
				return e
			}
			out = append(out, s)
		}
		return tx.Commit()
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func (r *sqliteFinanceProRepo) ListReimbursements(ctx context.Context, userID, txID string) ([]domain.FinanceReimbursementLink, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, expense_tx_id, COALESCE(credit_tx_id,''), reimbursed_amount, COALESCE(note,''), created_at
		FROM finance_reimbursement_links
		WHERE user_id = ? AND expense_tx_id = ?
		ORDER BY created_at DESC
	`, userID, txID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.FinanceReimbursementLink
	for rows.Next() {
		var l domain.FinanceReimbursementLink
		if err := rows.Scan(&l.ID, &l.UserID, &l.ExpenseTxID, &l.CreditTxID, &l.ReimbursedAmount, &l.Note, &l.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

func (r *sqliteFinanceProRepo) AddReimbursement(ctx context.Context, userID, expenseTxID string, in domain.FinanceReimbursementInput) (*domain.FinanceReimbursementLink, error) {
	var expAmt float64
	if err := r.db.QueryRowContext(ctx, `SELECT amount FROM finance_transactions WHERE user_id = ? AND id = ?`, userID, expenseTxID).Scan(&expAmt); err != nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	reimbAmt := math.Abs(in.ReimbursedAmount)
	if in.CreditTxID != "" {
		var creditAmt float64
		if err := r.db.QueryRowContext(ctx, `SELECT amount FROM finance_transactions WHERE user_id = ? AND id = ? AND amount > 0`, userID, in.CreditTxID).Scan(&creditAmt); err != nil {
			return nil, domain.ErrFinanceInvalidPayload
		}
		if reimbAmt <= 0 {
			reimbAmt = math.Min(math.Abs(expAmt), creditAmt)
		}
	}
	if reimbAmt <= 0 {
		return nil, domain.ErrFinanceInvalidPayload
	}

	link := &domain.FinanceReimbursementLink{
		ID:               uuid.NewString(),
		UserID:           userID,
		ExpenseTxID:      expenseTxID,
		CreditTxID:       strings.TrimSpace(in.CreditTxID),
		ReimbursedAmount: reimbAmt,
		Note:             strings.TrimSpace(in.Note),
		CreatedAt:        time.Now().UTC(),
	}

	err := database.ExecuteQueuedWrite(ctx, func() error {
		tx, txErr := r.db.BeginTx(ctx, nil)
		if txErr != nil {
			return txErr
		}
		defer tx.Rollback()

		if _, e := tx.ExecContext(ctx, `
			INSERT INTO finance_reimbursement_links (id, user_id, expense_tx_id, credit_tx_id, reimbursed_amount, note, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?)
		`, link.ID, link.UserID, link.ExpenseTxID, nullIfEmpty(link.CreditTxID), link.ReimbursedAmount, link.Note, link.CreatedAt); e != nil {
			return e
		}
		if link.CreditTxID != "" {
			if _, e := tx.ExecContext(ctx, `
				UPDATE finance_transactions
				SET exclude_from_totals = 1, linked_transaction_id = ?
				WHERE user_id = ? AND id = ?
			`, link.ExpenseTxID, userID, link.CreditTxID); e != nil {
				return e
			}
		}
		return tx.Commit()
	})
	if err != nil {
		return nil, err
	}
	return link, nil
}

func (r *sqliteFinanceProRepo) DeleteReimbursement(ctx context.Context, userID, expenseTxID, linkID string) error {
	var creditTxID sql.NullString
	err := r.db.QueryRowContext(ctx, `
		SELECT credit_tx_id FROM finance_reimbursement_links WHERE user_id = ? AND expense_tx_id = ? AND id = ?
	`, userID, expenseTxID, linkID).Scan(&creditTxID)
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

		if _, e := tx.ExecContext(ctx, `DELETE FROM finance_reimbursement_links WHERE user_id = ? AND id = ?`, userID, linkID); e != nil {
			return e
		}
		if creditTxID.Valid && creditTxID.String != "" {
			if _, e := tx.ExecContext(ctx, `
				UPDATE finance_transactions
				SET exclude_from_totals = 0, linked_transaction_id = NULL
				WHERE user_id = ? AND id = ?
			`, userID, creditTxID.String); e != nil {
				return e
			}
		}
		return tx.Commit()
	})
}

func (r *sqliteFinanceProRepo) ListReimbursementCandidates(ctx context.Context, userID, expenseTxID string) ([]domain.FinanceTransaction, error) {
	var occurredAt time.Time
	err := r.db.QueryRowContext(ctx, `SELECT occurred_at FROM finance_transactions WHERE user_id = ? AND id = ?`, userID, expenseTxID).Scan(&occurredAt)
	if err != nil {
		return nil, domain.ErrFinanceInvalidPayload
	}
	from := occurredAt.AddDate(0, 0, -14).UTC()
	to := occurredAt.AddDate(0, 0, 14).UTC()

	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, COALESCE(account_id,''), pluggy_transaction_id, description,
		       COALESCE(clean_merchant_name,''), amount, transaction_type,
		       COALESCE(payment_method,''), COALESCE(category,'Outros'), is_recurring,
		       occurred_at, created_at
		FROM finance_transactions
		WHERE user_id = ? AND amount > 0
		  AND COALESCE(exclude_from_totals, 0) = 0
		  AND occurred_at >= ? AND occurred_at <= ?
		ORDER BY occurred_at DESC
		LIMIT 20
	`, userID, from, to)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.FinanceTransaction
	for rows.Next() {
		var t domain.FinanceTransaction
		var rec int
		if sErr := rows.Scan(
			&t.ID, &t.UserID, &t.AccountID, &t.PluggyTransactionID, &t.Description,
			&t.CleanMerchantName, &t.Amount, &t.TransactionType,
			&t.PaymentMethod, &t.Category, &rec, &t.OccurredAt, &t.CreatedAt,
		); sErr != nil {
			return nil, sErr
		}
		t.IsRecurring = rec != 0
		out = append(out, t)
	}
	return out, rows.Err()
}
