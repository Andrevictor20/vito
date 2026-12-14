package finance

import (
	"context"
	"database/sql"
	"math"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/google/uuid"
)

func (r *sqliteFinanceProRepo) UpsertInvestmentsBatch(ctx context.Context, userID, connectionID string, items []domain.FinanceInvestment) error {
	if len(items) == 0 {
		return nil
	}
	now := time.Now().UTC()
	return database.ExecuteQueuedWrite(ctx, func() error {
		tx, err := r.db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		defer tx.Rollback()

		stmt, err := tx.PrepareContext(ctx, `
			INSERT INTO finance_investments (
				id, user_id, connection_id, pluggy_investment_id, institution_name,
				name, asset_type, subtype, balance, amount_original, annual_rate,
				liquidity_type, due_date, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(pluggy_investment_id) DO UPDATE SET
				connection_id = COALESCE(excluded.connection_id, finance_investments.connection_id),
				institution_name = excluded.institution_name,
				name = excluded.name,
				asset_type = excluded.asset_type,
				subtype = excluded.subtype,
				balance = excluded.balance,
				amount_original = excluded.amount_original,
				annual_rate = excluded.annual_rate,
				liquidity_type = excluded.liquidity_type,
				due_date = excluded.due_date,
				updated_at = excluded.updated_at
			WHERE finance_investments.user_id = excluded.user_id
		`)
		if err != nil {
			return err
		}
		defer stmt.Close()

		for _, inv := range items {
			if strings.TrimSpace(inv.PluggyInvestmentID) == "" {
				continue
			}
			id := inv.ID
			if id == "" {
				id = uuid.NewString()
			}
			connRef := inv.ConnectionID
			if connRef == "" {
				connRef = connectionID
			}
			assetType := strings.TrimSpace(inv.AssetType)
			if assetType == "" {
				assetType = "FIXED_INCOME"
			}
			inst := strings.TrimSpace(inv.InstitutionName)
			if inst == "" {
				inst = "Investimentos"
			}
			if _, e := stmt.ExecContext(ctx,
				id, userID, nullIfEmpty(connRef), inv.PluggyInvestmentID, inst,
				inv.Name, assetType, inv.Subtype, inv.Balance, inv.AmountOriginal,
				inv.AnnualRate, inv.LiquidityType, nullIfEmpty(inv.DueDate), now,
			); e != nil {
				return e
			}
		}
		return tx.Commit()
	})
}

func (r *sqliteFinanceProRepo) UpsertLoansBatch(ctx context.Context, userID, connectionID string, items []domain.FinanceLoan) error {
	if len(items) == 0 {
		return nil
	}
	now := time.Now().UTC()
	return database.ExecuteQueuedWrite(ctx, func() error {
		tx, err := r.db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		defer tx.Rollback()

		stmt, err := tx.PrepareContext(ctx, `
			INSERT INTO finance_loans (
				id, user_id, connection_id, pluggy_loan_id, institution_name,
				product_name, outstanding_balance, total_amount, installment_amount,
				interest_rate, due_date, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(pluggy_loan_id) DO UPDATE SET
				connection_id = COALESCE(excluded.connection_id, finance_loans.connection_id),
				institution_name = excluded.institution_name,
				product_name = excluded.product_name,
				outstanding_balance = excluded.outstanding_balance,
				total_amount = excluded.total_amount,
				installment_amount = excluded.installment_amount,
				interest_rate = excluded.interest_rate,
				due_date = excluded.due_date,
				updated_at = excluded.updated_at
			WHERE finance_loans.user_id = excluded.user_id
		`)
		if err != nil {
			return err
		}
		defer stmt.Close()

		for _, l := range items {
			if strings.TrimSpace(l.PluggyLoanID) == "" {
				continue
			}
			id := l.ID
			if id == "" {
				id = uuid.NewString()
			}
			connRef := l.ConnectionID
			if connRef == "" {
				connRef = connectionID
			}
			inst := strings.TrimSpace(l.InstitutionName)
			if inst == "" {
				inst = "Banco"
			}
			if _, e := stmt.ExecContext(ctx,
				id, userID, nullIfEmpty(connRef), l.PluggyLoanID, inst,
				l.ProductName, math.Abs(l.OutstandingBalance), l.TotalAmount,
				l.InstallmentAmount, l.InterestRate, nullIfEmpty(l.DueDate), now,
			); e != nil {
				return e
			}
		}
		return tx.Commit()
	})
}

func (r *sqliteFinanceProRepo) GetWealthSummary(ctx context.Context, userID string, now time.Time) (*domain.FinanceWealthSummary, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	summary := &domain.FinanceWealthSummary{
		Investments: []domain.FinanceInvestment{},
		Loans:       []domain.FinanceLoan{},
		Allocation:  []domain.FinanceWealthAllocation{},
	}

	_ = r.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(CASE WHEN account_type = 'BANK' AND COALESCE(source,'OPEN_FINANCE') <> 'MANUAL' THEN balance ELSE 0 END), 0),
		       COALESCE(SUM(CASE WHEN COALESCE(source,'OPEN_FINANCE') = 'MANUAL' THEN balance ELSE 0 END), 0),
		       COALESCE(SUM(CASE WHEN account_type = 'CREDIT' THEN ABS(balance) ELSE 0 END), 0)
		FROM finance_accounts
		WHERE user_id = ?
	`, userID).Scan(&summary.BankBalance, &summary.CashBalance, &summary.LiabilitiesTotal)

	invRows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, COALESCE(connection_id,''), pluggy_investment_id, institution_name,
		       name, asset_type, COALESCE(subtype,''), balance, amount_original, annual_rate,
		       COALESCE(liquidity_type,''), COALESCE(due_date,''), updated_at
		FROM finance_investments
		WHERE user_id = ?
		ORDER BY balance DESC
	`, userID)
	if err == nil {
		defer invRows.Close()
		allocMap := map[string]float64{}
		for invRows.Next() {
			var inv domain.FinanceInvestment
			var orig, rate sql.NullFloat64
			if sErr := invRows.Scan(
				&inv.ID, &inv.UserID, &inv.ConnectionID, &inv.PluggyInvestmentID, &inv.InstitutionName,
				&inv.Name, &inv.AssetType, &inv.Subtype, &inv.Balance, &orig, &rate,
				&inv.LiquidityType, &inv.DueDate, &inv.UpdatedAt,
			); sErr != nil {
				continue
			}
			if orig.Valid {
				v := orig.Float64
				inv.AmountOriginal = &v
			}
			if rate.Valid {
				v := rate.Float64
				inv.AnnualRate = &v
			}
			summary.Investments = append(summary.Investments, inv)
			summary.InvestmentsTotal += inv.Balance
			allocMap[inv.AssetType] += inv.Balance
			if isLiquidInvestment(inv) {
				summary.LiquidAssets += inv.Balance
			}
		}
		for assetType, total := range allocMap {
			pct := 0.0
			if summary.InvestmentsTotal > 0 {
				pct = math.Round((total/summary.InvestmentsTotal)*1000) / 10
			}
			summary.Allocation = append(summary.Allocation, domain.FinanceWealthAllocation{
				AssetType:  assetType,
				Total:      math.Round(total*100) / 100,
				Percentage: pct,
			})
		}
	}

	loanRows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, COALESCE(connection_id,''), pluggy_loan_id, institution_name,
		       product_name, outstanding_balance, total_amount, installment_amount, interest_rate,
		       COALESCE(due_date,''), updated_at
		FROM finance_loans
		WHERE user_id = ?
		ORDER BY outstanding_balance DESC
	`, userID)
	if err == nil {
		defer loanRows.Close()
		for loanRows.Next() {
			var l domain.FinanceLoan
			var tot, instAmt, iRate sql.NullFloat64
			if sErr := loanRows.Scan(
				&l.ID, &l.UserID, &l.ConnectionID, &l.PluggyLoanID, &l.InstitutionName,
				&l.ProductName, &l.OutstandingBalance, &tot, &instAmt, &iRate,
				&l.DueDate, &l.UpdatedAt,
			); sErr != nil {
				continue
			}
			if tot.Valid {
				v := tot.Float64
				l.TotalAmount = &v
			}
			if instAmt.Valid {
				v := instAmt.Float64
				l.InstallmentAmount = &v
			}
			if iRate.Valid {
				v := iRate.Float64
				l.InterestRate = &v
			}
			summary.Loans = append(summary.Loans, l)
			summary.LiabilitiesTotal += l.OutstandingBalance
		}
	}

	summary.LiquidAssets += math.Max(0, summary.BankBalance) + math.Max(0, summary.CashBalance)
	summary.NetWorth = math.Round((summary.BankBalance+summary.CashBalance+summary.InvestmentsTotal-summary.LiabilitiesTotal)*100) / 100

	threeMonthsAgo := now.UTC().AddDate(0, -3, 0)
	var exp3M float64
	_ = r.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(MAX(0.0, ABS(t.amount) - COALESCE((SELECT SUM(rl.reimbursed_amount) FROM finance_reimbursement_links rl WHERE rl.expense_tx_id = t.id), 0.0))), 0.0)
		FROM finance_transactions t
		WHERE t.user_id = ? AND t.amount < 0 AND COALESCE(t.exclude_from_totals, 0) = 0 AND t.occurred_at >= ?
	`, userID, threeMonthsAgo).Scan(&exp3M)
	if exp3M > 0 {
		summary.AvgMonthlyExpenses3M = math.Round((exp3M/3.0)*100) / 100
		if summary.AvgMonthlyExpenses3M > 0 {
			summary.EmergencyFundMonths = math.Round((summary.LiquidAssets/summary.AvgMonthlyExpenses3M)*10) / 10
		}
	}

	snapMonth := now.UTC().Format("2006-01")
	_ = database.ExecuteQueuedWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO finance_net_worth_snapshots (
				id, user_id, snapshot_month, bank_balance, cash_balance,
				investments_total, liabilities_total, net_worth, emergency_months, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(user_id, snapshot_month) DO UPDATE SET
				bank_balance = excluded.bank_balance,
				cash_balance = excluded.cash_balance,
				investments_total = excluded.investments_total,
				liabilities_total = excluded.liabilities_total,
				net_worth = excluded.net_worth,
				emergency_months = excluded.emergency_months
		`, uuid.NewString(), userID, snapMonth, summary.BankBalance, summary.CashBalance,
			summary.InvestmentsTotal, summary.LiabilitiesTotal, summary.NetWorth, summary.EmergencyFundMonths, now.UTC())
		return e
	})

	return summary, nil
}

func (r *sqliteFinanceProRepo) GetWealthHistory(ctx context.Context, userID string, months int) ([]domain.FinanceNetWorthSnapshot, error) {
	if months <= 0 || months > 36 {
		months = 12
	}
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, snapshot_month, bank_balance, cash_balance,
		       investments_total, liabilities_total, net_worth, emergency_months, created_at
		FROM finance_net_worth_snapshots
		WHERE user_id = ?
		ORDER BY snapshot_month DESC
		LIMIT ?
	`, userID, months)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var rev []domain.FinanceNetWorthSnapshot
	for rows.Next() {
		var s domain.FinanceNetWorthSnapshot
		if err := rows.Scan(
			&s.ID, &s.UserID, &s.SnapshotMonth, &s.BankBalance, &s.CashBalance,
			&s.InvestmentsTotal, &s.LiabilitiesTotal, &s.NetWorth, &s.EmergencyMonths, &s.CreatedAt,
		); err != nil {
			return nil, err
		}
		rev = append(rev, s)
	}
	for i, j := 0, len(rev)-1; i < j; i, j = i+1, j-1 {
		rev[i], rev[j] = rev[j], rev[i]
	}
	return rev, rows.Err()
}

func isLiquidInvestment(inv domain.FinanceInvestment) bool {
	liq := strings.ToUpper(strings.TrimSpace(inv.LiquidityType))
	if strings.Contains(liq, "D+0") || strings.Contains(liq, "D+1") || strings.Contains(liq, "DAILY") || strings.Contains(liq, "IMMEDIATE") {
		return true
	}
	sub := strings.ToUpper(strings.TrimSpace(inv.Subtype) + " " + strings.TrimSpace(inv.Name))
	return strings.Contains(sub, "SELIC") || strings.Contains(sub, "LIQUIDEZ") || strings.Contains(sub, "DI")
}
