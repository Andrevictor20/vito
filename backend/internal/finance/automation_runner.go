package finance

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/google/uuid"
)

// RunPeriodicAutomations executa rotinas determinísticas por ciclo/dia:
// F7 (Rollover de limites), F3 (Recarga mensal VR/VA) e F4 (Snapshot de Patrimônio).
func RunPeriodicAutomations(
	ctx context.Context,
	db *sql.DB,
	proRepo FinanceProRepository,
	userID string,
	now time.Time,
) error {
	if db == nil || userID == "" {
		return nil
	}
	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}

	_ = applyLimitRollovers(ctx, db, userID, now)
	_ = applyMonthlyWalletRecharges(ctx, db, userID, now)
	if proRepo != nil {
		_, _ = proRepo.GetWealthSummary(ctx, userID, now)
		_, _ = proRepo.ProjectToAgenda(ctx, userID, now)
	}
	return nil
}

func buildLimitRuleForRollover(
	id, userID, scopeType, category, accountID, tagID, periodType string,
	target float64,
	mode string,
	cap sql.NullFloat64,
	prevCarry float64,
	includePending bool,
) domain.FinanceLimitRule {
	var capPtr *float64
	if cap.Valid {
		v := cap.Float64
		capPtr = &v
	}
	return domain.FinanceLimitRule{
		ID:                  id,
		UserID:              userID,
		ScopeType:           domain.SpendingLimitScope(scopeType),
		CategoryFilter:      category,
		AccountID:           accountID,
		TagID:               tagID,
		PeriodType:          domain.LimitPeriodType(periodType),
		TargetAmount:        target,
		RolloverEnabled:     true,
		RolloverMode:        mode,
		RolloverCap:         capPtr,
		RolloverCarryAmount: prevCarry,
		IncludePending:      includePending,
		IsActive:            true,
	}
}

func applyLimitRollovers(ctx context.Context, db *sql.DB, userID string, now time.Time) error {
	rows, err := db.QueryContext(ctx, `
		SELECT id, COALESCE(scope_type, 'CATEGORY'), COALESCE(category_filter,''), COALESCE(account_id,''), COALESCE(tag_id,''),
		       COALESCE(period_type, 'MONTHLY'), target_amount, COALESCE(rollover_mode,'POSITIVE_ONLY'), rollover_cap,
		       COALESCE(rollover_carry_amount, 0), COALESCE(include_pending, 1), updated_at
		FROM finance_budgets_and_goals
		WHERE user_id = ? AND is_active = 1 AND COALESCE(rollover_enabled, 0) = 1
		  AND scope_type <> 'SAVINGS_GOAL'
	`, userID)
	if err != nil {
		return err
	}
	defer rows.Close()

	type rowRule struct {
		id, scopeType, category, accountID, tagID, periodType, mode string
		target, prevCarry                                           float64
		cap                                                         sql.NullFloat64
		includePending                                              int
		updatedAt                                                   time.Time
	}
	var list []rowRule
	for rows.Next() {
		var rr rowRule
		if sErr := rows.Scan(
			&rr.id, &rr.scopeType, &rr.category, &rr.accountID, &rr.tagID,
			&rr.periodType, &rr.target, &rr.mode, &rr.cap, &rr.prevCarry, &rr.includePending, &rr.updatedAt,
		); sErr == nil {
			list = append(list, rr)
		}
	}
	if len(list) == 0 {
		return nil
	}

	limitRepo := &sqliteFinanceLimitRepo{db: db}
	for _, rr := range list {
		rule := buildLimitRuleForRollover(rr.id, userID, rr.scopeType, rr.category, rr.accountID, rr.tagID, rr.periodType, rr.target, rr.mode, rr.cap, rr.prevCarry, rr.includePending != 0)
		curStart, _, curKey := resolveLimitWindow(db, userID, rule, now)
		_, _, updatedKey := resolveLimitWindow(db, userID, rule, rr.updatedAt)
		if updatedKey == curKey {
			continue
		}
		prevStart, prevEnd, hasPrev := previousLimitWindow(rule.PeriodType, curStart)
		if !hasPrev {
			continue
		}
		prevSpent, _, _, wErr := limitRepo.computeWindowSpend(ctx, userID, rule, prevStart, prevEnd)
		if wErr != nil {
			continue
		}
		carry := (rr.target + rr.prevCarry) - prevSpent
		if !strings.EqualFold(rr.mode, "CARRY_BOTH") {
			carry = math.Max(0, carry)
		}
		if rr.cap.Valid && rr.cap.Float64 > 0 && carry > rr.cap.Float64 {
			carry = rr.cap.Float64
		}
		carry = math.Round(carry*100) / 100
		_ = database.ExecuteQueuedWrite(ctx, func() error {
			_, e := db.ExecContext(ctx, `
				UPDATE finance_budgets_and_goals
				SET rollover_carry_amount = ?, updated_at = ?
				WHERE user_id = ? AND id = ?
			`, carry, now, userID, rr.id)
			return e
		})
	}
	return nil
}

func applyMonthlyWalletRecharges(ctx context.Context, db *sql.DB, userID string, now time.Time) error {
	rows, err := db.QueryContext(ctx, `
		SELECT id, name, COALESCE(monthly_credit_amount, 0), COALESCE(monthly_credit_day, 0)
		FROM finance_accounts
		WHERE user_id = ? AND COALESCE(source, 'OPEN_FINANCE') = 'MANUAL'
		  AND COALESCE(monthly_credit_amount, 0) > 0 AND COALESCE(monthly_credit_day, 0) > 0
	`, userID)
	if err != nil {
		return err
	}
	defer rows.Close()

	type walletRule struct {
		id, name string
		amount   float64
		day      int
	}
	var rules []walletRule
	for rows.Next() {
		var w walletRule
		if sErr := rows.Scan(&w.id, &w.name, &w.amount, &w.day); sErr == nil {
			rules = append(rules, w)
		}
	}
	monthKey := now.Format("2006-01")
	maxDay := daysInMonth(now.Year(), now.Month())

	for _, w := range rules {
		effDay := minInt(w.day, maxDay)
		if now.Day() < effDay {
			continue
		}
		extID := fmt.Sprintf("auto_topup:%s:%s", w.id, monthKey)
		var existing string
		if db.QueryRowContext(ctx, `
			SELECT id FROM finance_transactions WHERE user_id = ? AND pluggy_transaction_id = ?
		`, userID, extID).Scan(&existing) == nil && existing != "" {
			continue
		}
		occurred := time.Date(now.Year(), now.Month(), effDay, 9, 0, 0, 0, time.UTC)
		desc := "Recarga mensal · " + w.name
		_ = database.ExecuteQueuedWrite(ctx, func() error {
			tx, txErr := db.BeginTx(ctx, nil)
			if txErr != nil {
				return txErr
			}
			defer tx.Rollback()

			if _, e := tx.ExecContext(ctx, `
				INSERT INTO finance_transactions (
					id, user_id, account_id, pluggy_transaction_id, description, amount, transaction_type,
					category, occurred_at, tx_status, source, created_at
				) VALUES (?, ?, ?, ?, ?, ?, 'CREDIT', 'Benefício / Recarga', ?, 'POSTED', 'MANUAL', ?)
			`, uuid.NewString(), userID, w.id, extID, desc, w.amount, occurred, now); e != nil {
				return e
			}
			if _, e := tx.ExecContext(ctx, `
				UPDATE finance_accounts
				SET balance = balance + ?, updated_at = ?
				WHERE user_id = ? AND id = ?
			`, w.amount, now, userID, w.id); e != nil {
				return e
			}
			return tx.Commit()
		})
	}
	return nil
}
