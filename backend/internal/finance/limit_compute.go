package finance

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func resolveLimitWindow(db *sql.DB, userID string, rule domain.FinanceLimitRule, now time.Time) (start, end time.Time, periodKey string) {
	loc := now.UTC()
	switch rule.PeriodType {
	case domain.LimitPeriodDaily:
		start = time.Date(loc.Year(), loc.Month(), loc.Day(), 0, 0, 0, 0, time.UTC)
		end = start.AddDate(0, 0, 1)
		periodKey = start.Format("2006-01-02")
	case domain.LimitPeriodWeekly:
		weekday := int(loc.Weekday())
		if weekday == 0 {
			weekday = 7
		}
		start = time.Date(loc.Year(), loc.Month(), loc.Day()-(weekday-1), 0, 0, 0, 0, time.UTC)
		end = start.AddDate(0, 0, 7)
		year, week := start.ISOWeek()
		periodKey = fmt.Sprintf("%04d-W%02d", year, week)
	case domain.LimitPeriodBillingCycle:
		closingDay := 0
		if rule.AccountID != "" {
			var cd sql.NullInt64
			_ = db.QueryRow(`SELECT closing_day FROM finance_accounts WHERE user_id = ? AND id = ?`, userID, rule.AccountID).Scan(&cd)
			if cd.Valid && cd.Int64 >= 1 && cd.Int64 <= 31 {
				closingDay = int(cd.Int64)
			}
		}
		if closingDay > 0 {
			day := closingDay
			if loc.Day() >= day {
				start = time.Date(loc.Year(), loc.Month(), minInt(day, daysInMonth(loc.Year(), loc.Month())), 0, 0, 0, 0, time.UTC)
				nextM := loc.AddDate(0, 1, 0)
				end = time.Date(nextM.Year(), nextM.Month(), minInt(day, daysInMonth(nextM.Year(), nextM.Month())), 0, 0, 0, 0, time.UTC)
			} else {
				prevM := loc.AddDate(0, -1, 0)
				start = time.Date(prevM.Year(), prevM.Month(), minInt(day, daysInMonth(prevM.Year(), prevM.Month())), 0, 0, 0, 0, time.UTC)
				end = time.Date(loc.Year(), loc.Month(), minInt(day, daysInMonth(loc.Year(), loc.Month())), 0, 0, 0, 0, time.UTC)
			}
			periodKey = fmt.Sprintf("cycle:%s:%s", rule.AccountID, end.Format("2006-01-02"))
			return start, end, periodKey
		}
		fallthrough
	default:
		start = time.Date(loc.Year(), loc.Month(), 1, 0, 0, 0, 0, time.UTC)
		end = start.AddDate(0, 1, 0)
		periodKey = start.Format("2006-01")
	}
	return start, end, periodKey
}

func (r *sqliteFinanceLimitRepo) ComputeLimitStatus(ctx context.Context, userID string, rule domain.FinanceLimitRule, now time.Time) (*domain.FinanceLimitStatus, error) {
	start, end, periodKey := resolveLimitWindow(r.db, userID, rule, now)
	status := &domain.FinanceLimitStatus{
		Rule:           rule,
		PeriodKey:      periodKey,
		CycleStart:     start,
		CycleEnd:       end,
		EffectiveLimit: rule.TargetAmount,
	}

	if rule.ScopeType == domain.LimitScopeSavingsGoal {
		status.SpentAmount = rule.CurrentAmount
		if rule.TargetAmount > 0 {
			status.PercentUsed = (rule.CurrentAmount / rule.TargetAmount) * 100
			status.RemainingAmount = rule.TargetAmount - rule.CurrentAmount
		}
		status.StatusLabel = "OK"
		return status, nil
	}

	spent, where, args, err := r.computeWindowSpend(ctx, userID, rule, start, end)
	if err != nil {
		return nil, err
	}
	status.SpentAmount = spent

	effectiveTarget := rule.TargetAmount
	if rule.RolloverEnabled && rule.TargetAmount > 0 {
		carry := rule.RolloverCarryAmount
		if prevStart, prevEnd, hasPrev := previousLimitWindow(rule.PeriodType, start); hasPrev {
			prevSpent, _, _, pErr := r.computeWindowSpend(ctx, userID, rule, prevStart, prevEnd)
			if pErr == nil {
				diff := rule.TargetAmount - prevSpent
				if strings.EqualFold(rule.RolloverMode, "CARRY_BOTH") {
					carry = diff
				} else {
					carry = math.Max(0, diff)
				}
				if rule.RolloverCap != nil && *rule.RolloverCap > 0 && carry > *rule.RolloverCap {
					carry = *rule.RolloverCap
				}
			}
		}
		carry = math.Round(carry*100) / 100
		status.RolloverCarry = carry
		status.Rule.RolloverCarryAmount = carry
		effectiveTarget = math.Max(0, rule.TargetAmount+carry)
	}
	status.EffectiveLimit = effectiveTarget

	if effectiveTarget > 0 {
		status.PercentUsed = (status.SpentAmount / effectiveTarget) * 100
		status.RemainingAmount = effectiveTarget - status.SpentAmount
	}

	totalDays := end.Sub(start).Hours() / 24
	elapsedDays := now.UTC().Sub(start).Hours() / 24
	if elapsedDays < 1 {
		elapsedDays = 1
	}
	if totalDays > 0 && elapsedDays <= totalDays {
		status.ProjectedAmount = (status.SpentAmount / elapsedDays) * totalDays
	} else {
		status.ProjectedAmount = status.SpentAmount
	}

	status.StatusLabel = "OK"
	if effectiveTarget > 0 && status.PercentUsed >= 100 {
		status.StatusLabel = "EXCEEDED"
	} else if len(rule.AlertThresholds) > 0 && status.PercentUsed >= float64(rule.AlertThresholds[0]) {
		status.StatusLabel = "WARNING"
	} else if rule.PaceAlertEnabled && totalDays > 0 && (elapsedDays/totalDays) >= 0.25 && status.ProjectedAmount > effectiveTarget && effectiveTarget > 0 {
		status.StatusLabel = "PACE_RISK"
	}

	topQuery := `
		SELECT t.id, t.user_id, COALESCE(t.account_id,''), t.pluggy_transaction_id,
		       t.description, COALESCE(t.clean_merchant_name,''), t.amount, t.transaction_type,
		       COALESCE(t.payment_method,''), COALESCE(t.category,'Outros'), t.is_recurring,
		       t.occurred_at, t.created_at
		FROM finance_transactions t
		WHERE ` + strings.Join(where, " AND ") + `
		ORDER BY ABS(t.amount) DESC
		LIMIT 3
	`
	rows, err := r.db.QueryContext(ctx, topQuery, args...)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var tx domain.FinanceTransaction
			var rec int
			if scanErr := rows.Scan(
				&tx.ID, &tx.UserID, &tx.AccountID, &tx.PluggyTransactionID,
				&tx.Description, &tx.CleanMerchantName, &tx.Amount, &tx.TransactionType,
				&tx.PaymentMethod, &tx.Category, &rec, &tx.OccurredAt, &tx.CreatedAt,
			); scanErr == nil {
				tx.IsRecurring = rec != 0
				status.TopContributors = append(status.TopContributors, tx)
			}
		}
	}

	return status, nil
}

func (r *sqliteFinanceLimitRepo) computeWindowSpend(
	ctx context.Context,
	userID string,
	rule domain.FinanceLimitRule,
	start, end time.Time,
) (float64, []string, []any, error) {
	where := []string{
		"t.user_id = ?",
		"t.amount < 0",
		"COALESCE(t.exclude_from_totals, 0) = 0",
		"t.occurred_at >= ?",
		"t.occurred_at < ?",
	}
	args := []any{userID, start, end}

	if !rule.IncludePending {
		where = append(where, "COALESCE(t.tx_status, 'POSTED') <> 'PENDING'")
	}

	switch rule.ScopeType {
	case domain.LimitScopeCard:
		if rule.AccountID != "" {
			where = append(where, "t.account_id = ?")
			args = append(args, rule.AccountID)
		} else {
			where = append(where, "EXISTS (SELECT 1 FROM finance_accounts a WHERE a.id = t.account_id AND a.account_type = 'CREDIT')")
		}
	case domain.LimitScopeCategory:
		if rule.CategoryFilter != "" {
			where = append(where, "(LOWER(t.category) = LOWER(?) OR EXISTS (SELECT 1 FROM finance_transaction_splits sp WHERE sp.transaction_id = t.id AND LOWER(sp.category) = LOWER(?)))")
			args = append(args, rule.CategoryFilter, rule.CategoryFilter)
		}
	case domain.LimitScopeTag:
		if rule.TagID != "" {
			where = append(where, "EXISTS (SELECT 1 FROM finance_transaction_tags tt WHERE tt.transaction_id = t.id AND tt.tag_id = ?)")
			args = append(args, rule.TagID)
		}
	case domain.LimitScopeSubscriptions:
		where = append(where, "t.is_recurring = 1")
		if rule.MerchantID != "" {
			where = append(where, "t.merchant_id = ?")
			args = append(args, rule.MerchantID)
		} else if rule.MerchantPattern != "" {
			where = append(where, "(LOWER(t.description) LIKE ? OR LOWER(COALESCE(t.clean_merchant_name,'')) LIKE ?)")
			pat := "%" + strings.ToLower(strings.TrimSpace(rule.MerchantPattern)) + "%"
			args = append(args, pat, pat)
		}
	case domain.LimitScopeMerchant:
		if rule.MerchantID != "" {
			where = append(where, "t.merchant_id = ?")
			args = append(args, rule.MerchantID)
		} else if rule.MerchantPattern != "" {
			where = append(where, "(LOWER(t.description) LIKE ? OR LOWER(COALESCE(t.clean_merchant_name,'')) LIKE ?)")
			pat := "%" + strings.ToLower(strings.TrimSpace(rule.MerchantPattern)) + "%"
			args = append(args, pat, pat)
		}
	}

	amtExpr := `MAX(0.0, ABS(t.amount) - COALESCE((SELECT SUM(rl.reimbursed_amount) FROM finance_reimbursement_links rl WHERE rl.expense_tx_id = t.id), 0.0))`
	if rule.ScopeType == domain.LimitScopeCategory && rule.CategoryFilter != "" {
		amtExpr = `CASE
			WHEN EXISTS (SELECT 1 FROM finance_transaction_splits sp WHERE sp.transaction_id = t.id)
			THEN COALESCE((SELECT SUM(ABS(sp.amount)) FROM finance_transaction_splits sp WHERE sp.transaction_id = t.id AND LOWER(sp.category) = LOWER(?)), 0.0)
			ELSE MAX(0.0, ABS(t.amount) - COALESCE((SELECT SUM(rl.reimbursed_amount) FROM finance_reimbursement_links rl WHERE rl.expense_tx_id = t.id), 0.0))
		END`
		args = append([]any{rule.CategoryFilter}, args...)
	}

	sumQuery := `SELECT COALESCE(SUM(` + amtExpr + `), 0) FROM finance_transactions t WHERE ` + strings.Join(where, " AND ")
	var spent float64
	if err := r.db.QueryRowContext(ctx, sumQuery, args...).Scan(&spent); err != nil {
		return 0, nil, nil, err
	}
	whereArgs := args
	if rule.ScopeType == domain.LimitScopeCategory && rule.CategoryFilter != "" {
		whereArgs = args[1:]
	}
	return spent, where, whereArgs, nil
}

func previousLimitWindow(period domain.LimitPeriodType, currentStart time.Time) (time.Time, time.Time, bool) {
	switch period {
	case domain.LimitPeriodDaily:
		return currentStart.AddDate(0, 0, -1), currentStart, true
	case domain.LimitPeriodWeekly:
		return currentStart.AddDate(0, 0, -7), currentStart, true
	case domain.LimitPeriodMonthly, domain.LimitPeriodBillingCycle, "":
		return currentStart.AddDate(0, -1, 0), currentStart, true
	default:
		return time.Time{}, time.Time{}, false
	}
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func daysInMonth(year int, month time.Month) int {
	return time.Date(year, month+1, 0, 0, 0, 0, 0, time.UTC).Day()
}
