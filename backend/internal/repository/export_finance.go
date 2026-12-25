package repository

import (
	"context"
	"database/sql"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func buildTimeClause(col string, filter domain.ExportFilter) (string, []any) {
	var clause string
	var args []any
	if filter.From != nil {
		clause += " AND " + col + " >= ?"
		args = append(args, filter.From.UTC())
	}
	if filter.To != nil {
		clause += " AND " + col + " <= ?"
		args = append(args, filter.To.UTC())
	}
	return clause, args
}

func buildDateTextClause(col string, filter domain.ExportFilter) (string, []any) {
	var clause string
	var args []any
	if filter.From != nil {
		clause += " AND " + col + " >= ?"
		args = append(args, filter.From.UTC().Format("2006-01-02"))
	}
	if filter.To != nil {
		clause += " AND " + col + " <= ?"
		args = append(args, filter.To.UTC().Format("2006-01-02"))
	}
	return clause, args
}

func collectFinanceExport(ctx context.Context, db *sql.DB, userID string, filter domain.ExportFilter, data *domain.LGPDExportData) {
	data.FinanceAccounts = []domain.ExportedFinanceAccount{}
	data.FinanceTransactions = []domain.ExportedFinanceTransaction{}
	data.FinanceGoals = []domain.ExportedFinanceGoal{}
	data.FinanceCreditBills = []domain.ExportedFinanceCreditBill{}
	data.FinancePayableBills = []domain.ExportedFinancePayableBill{}
	data.FinanceInvestments = []domain.ExportedFinanceInvestment{}
	data.FinanceLoans = []domain.ExportedFinanceLoan{}
	data.FinanceNetWorth = []domain.ExportedFinanceNetWorthSnapshot{}

	// Estado atual (sempre incluído independentemente do período).
	if rows, err := db.QueryContext(ctx, `
		SELECT id, institution_name, account_type, COALESCE(account_subtype, ''), name,
		       balance, COALESCE(credit_limit, 0), COALESCE(available_credit_limit, 0), COALESCE(currency_code, 'BRL')
		FROM finance_accounts WHERE user_id = ? ORDER BY institution_name, name
	`, userID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var a domain.ExportedFinanceAccount
			if rows.Scan(&a.ID, &a.InstitutionName, &a.AccountType, &a.AccountSubtype, &a.Name,
				&a.Balance, &a.CreditLimit, &a.AvailableCreditLimit, &a.CurrencyCode) == nil {
				data.FinanceAccounts = append(data.FinanceAccounts, a)
			}
		}
	}

	if rows, err := db.QueryContext(ctx, `
		SELECT id, kind, title, COALESCE(category_filter, ''), target_amount, current_amount, COALESCE(deadline_date, '')
		FROM finance_budgets_and_goals WHERE user_id = ? ORDER BY created_at DESC
	`, userID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var g domain.ExportedFinanceGoal
			if rows.Scan(&g.ID, &g.Kind, &g.Title, &g.CategoryFilter, &g.TargetAmount, &g.CurrentAmount, &g.DeadlineDate) == nil {
				data.FinanceGoals = append(data.FinanceGoals, g)
			}
		}
	}

	if rows, err := db.QueryContext(ctx, `
		SELECT id, institution_name, name, asset_type, balance, COALESCE(amount_original, 0), COALESCE(annual_rate, 0), COALESCE(due_date, '')
		FROM finance_investments WHERE user_id = ? ORDER BY balance DESC
	`, userID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var inv domain.ExportedFinanceInvestment
			if rows.Scan(&inv.ID, &inv.InstitutionName, &inv.Name, &inv.AssetType, &inv.Balance, &inv.AmountOriginal, &inv.AnnualRate, &inv.DueDate) == nil {
				data.FinanceInvestments = append(data.FinanceInvestments, inv)
			}
		}
	}

	if rows, err := db.QueryContext(ctx, `
		SELECT id, institution_name, product_name, outstanding_balance, COALESCE(total_amount, 0), COALESCE(installment_amount, 0), COALESCE(due_date, '')
		FROM finance_loans WHERE user_id = ? ORDER BY outstanding_balance DESC
	`, userID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var l domain.ExportedFinanceLoan
			if rows.Scan(&l.ID, &l.InstitutionName, &l.ProductName, &l.OutstandingBalance, &l.TotalAmount, &l.InstallmentAmount, &l.DueDate) == nil {
				data.FinanceLoans = append(data.FinanceLoans, l)
			}
		}
	}

	// Histórico filtrado por data.
	txClause, txArgs := buildTimeClause("occurred_at", filter)
	args := append([]any{userID}, txArgs...)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, description, COALESCE(clean_merchant_name, ''), amount, transaction_type,
		       COALESCE(payment_method, ''), COALESCE(category, ''), COALESCE(is_recurring, 0),
		       COALESCE(tx_status, ''), occurred_at
		FROM finance_transactions WHERE user_id = ?`+txClause+` ORDER BY occurred_at DESC
	`, args...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var tx domain.ExportedFinanceTransaction
			var recInt int
			var occ sql.NullTime
			if rows.Scan(&tx.ID, &tx.Description, &tx.CleanMerchantName, &tx.Amount, &tx.TransactionType,
				&tx.PaymentMethod, &tx.Category, &recInt, &tx.Status, &occ) == nil {
				tx.IsRecurring = recInt != 0
				if occ.Valid {
					tx.OccurredAt = occ.Time.UTC()
				}
				data.FinanceTransactions = append(data.FinanceTransactions, tx)
			}
		}
	}

	billClause, billArgs := buildDateTextClause("due_date", filter)
	bArgs := append([]any{userID}, billArgs...)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, COALESCE(closing_date, ''), COALESCE(due_date, ''), total_amount, COALESCE(minimum_payment, 0), status
		FROM finance_credit_bills WHERE user_id = ?`+billClause+` ORDER BY due_date DESC
	`, bArgs...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var b domain.ExportedFinanceCreditBill
			if rows.Scan(&b.ID, &b.ClosingDate, &b.DueDate, &b.TotalAmount, &b.MinimumPayment, &b.Status) == nil {
				data.FinanceCreditBills = append(data.FinanceCreditBills, b)
			}
		}
	}

	payClause, payArgs := buildDateTextClause("due_date", filter)
	pArgs := append([]any{userID}, payArgs...)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, title, COALESCE(issuer_name, ''), amount, COALESCE(due_date, ''), COALESCE(category, ''), status
		FROM finance_payable_bills WHERE user_id = ?`+payClause+` ORDER BY due_date DESC
	`, pArgs...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var p domain.ExportedFinancePayableBill
			if rows.Scan(&p.ID, &p.Title, &p.IssuerName, &p.Amount, &p.DueDate, &p.Category, &p.Status) == nil {
				data.FinancePayableBills = append(data.FinancePayableBills, p)
			}
		}
	}

	nwClause, nwArgs := buildTimeClause("created_at", filter)
	nArgs := append([]any{userID}, nwArgs...)
	if rows, err := db.QueryContext(ctx, `
		SELECT snapshot_month, bank_balance, cash_balance, investments_total, liabilities_total, net_worth
		FROM finance_net_worth_snapshots WHERE user_id = ?`+nwClause+` ORDER BY snapshot_month DESC
	`, nArgs...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var nw domain.ExportedFinanceNetWorthSnapshot
			if rows.Scan(&nw.SnapshotMonth, &nw.BankBalance, &nw.CashBalance, &nw.InvestmentsTotal, &nw.LiabilitiesTotal, &nw.NetWorth) == nil {
				data.FinanceNetWorth = append(data.FinanceNetWorth, nw)
			}
		}
	}
}

func filterTimeMatches(t time.Time, filter domain.ExportFilter) bool {
	if filter.From != nil && t.Before(*filter.From) {
		return false
	}
	if filter.To != nil && t.After(*filter.To) {
		return false
	}
	return true
}
