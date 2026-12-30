package finance

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

// BudgetAlert define um alerta de teto mensal por categoria PT-BR.
type BudgetAlert struct {
	ID                string `json:"id"`
	UserID            string `json:"user_id"`
	CategoryPT        string `json:"category_pt"`
	MonthlyLimitCents int64  `json:"monthly_limit_cents"`
	WarnAtPct         int    `json:"warn_at_pct"`
	Enabled           bool   `json:"enabled"`
	LastNotifiedMonth string `json:"last_notified_month,omitempty"`
	LastNotifiedLevel int    `json:"last_notified_level"`
	SpentCents        int64  `json:"spent_cents"`
	ProgressPct       int    `json:"progress_pct"`
	CreatedAt         string `json:"created_at"`
}

// BudgetAlertTrigger representa um alerta disparado ao cruzar warn_at_pct (80%) ou 100%.
type BudgetAlertTrigger struct {
	AlertID    string `json:"alert_id"`
	CategoryPT string `json:"category_pt"`
	Level      int    `json:"level"` // 80 | 100
	SpentCents int64  `json:"spent_cents"`
	LimitCents int64  `json:"limit_cents"`
	Message    string `json:"message"`
}

// UpsertBudgetAlert cria ou atualiza um alerta de teto mensal por categoria.
func UpsertBudgetAlert(ctx context.Context, db *sql.DB, userID, categoryPT string, limitCents int64, warnAtPct int) (BudgetAlert, error) {
	cat := strings.TrimSpace(categoryPT)
	if cat == "" {
		return BudgetAlert{}, fmt.Errorf("category_pt obrigatória")
	}
	if limitCents <= 0 {
		return BudgetAlert{}, fmt.Errorf("monthly_limit_cents deve ser maior que zero")
	}
	if warnAtPct <= 0 || warnAtPct >= 100 {
		warnAtPct = 80
	}
	nowStr := time.Now().UTC().Format(time.RFC3339)
	id := "bal_" + uuid.NewString()
	_, err := db.ExecContext(ctx, `
		INSERT INTO finance_budget_alerts (id, user_id, category_pt, monthly_limit_cents, warn_at_pct, enabled, last_notified_level, created_at)
		VALUES (?, ?, ?, ?, ?, 1, 0, ?)
		ON CONFLICT(user_id, category_pt) DO UPDATE SET
			monthly_limit_cents = excluded.monthly_limit_cents,
			warn_at_pct = excluded.warn_at_pct,
			enabled = 1
	`, id, userID, cat, limitCents, warnAtPct, nowStr)
	if err != nil {
		return BudgetAlert{}, err
	}
	return BudgetAlert{
		ID:                id,
		UserID:            userID,
		CategoryPT:        cat,
		MonthlyLimitCents: limitCents,
		WarnAtPct:         warnAtPct,
		Enabled:           true,
		CreatedAt:         nowStr,
	}, nil
}

// ListBudgetAlerts retorna os alertas de teto com o gasto atual do mês.
func ListBudgetAlerts(ctx context.Context, db *sql.DB, userID string, now time.Time) ([]BudgetAlert, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	monthPrefix := now.Format("2006-01") + "%"
	rows, err := db.QueryContext(ctx, `
		SELECT a.id, a.user_id, a.category_pt, a.monthly_limit_cents, a.warn_at_pct,
		       a.enabled, COALESCE(a.last_notified_month, ''), a.last_notified_level, a.created_at,
		       COALESCE(SUM(t.net_amount_cents), 0) AS spent_cents
		FROM finance_budget_alerts a
		LEFT JOIN enriched_transactions t
		  ON t.user_id = a.user_id
		 AND LOWER(t.category_pt) = LOWER(a.category_pt)
		 AND t.date LIKE ?
		 AND t.flow_type = 'expense'
		 AND t.is_mine = 1
		WHERE a.user_id = ?
		GROUP BY a.id
		ORDER BY a.category_pt ASC
	`, monthPrefix, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []BudgetAlert{}
	for rows.Next() {
		var a BudgetAlert
		var enabled int
		if err := rows.Scan(
			&a.ID, &a.UserID, &a.CategoryPT, &a.MonthlyLimitCents, &a.WarnAtPct,
			&enabled, &a.LastNotifiedMonth, &a.LastNotifiedLevel, &a.CreatedAt, &a.SpentCents,
		); err != nil {
			continue
		}
		a.CategoryPT = TranslateCategoryPTBR(a.CategoryPT)
		a.Enabled = enabled == 1
		if a.MonthlyLimitCents > 0 {
			a.ProgressPct = int((a.SpentCents * 100) / a.MonthlyLimitCents)
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// EvaluateBudgetAlerts verifica limites cruzados (warn_at_pct / 100%) e deduplica por mês e nível.
func EvaluateBudgetAlerts(ctx context.Context, db *sql.DB, userID string, now time.Time) ([]BudgetAlertTrigger, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	month := now.Format("2006-01")
	alerts, err := ListBudgetAlerts(ctx, db, userID, now)
	if err != nil {
		return nil, err
	}
	var triggers []BudgetAlertTrigger
	for _, a := range alerts {
		if !a.Enabled || a.MonthlyLimitCents <= 0 {
			continue
		}
		level := 0
		if a.ProgressPct >= 100 {
			level = 100
		} else if a.ProgressPct >= a.WarnAtPct {
			level = a.WarnAtPct
		}
		if level == 0 {
			continue
		}
		prevLevel := a.LastNotifiedLevel
		if a.LastNotifiedMonth != month {
			prevLevel = 0
		}
		if level <= prevLevel {
			continue
		}
		_, _ = db.ExecContext(ctx, `
			UPDATE finance_budget_alerts
			SET last_notified_month = ?, last_notified_level = ?
			WHERE user_id = ? AND id = ?
		`, month, level, userID, a.ID)

		verb := fmt.Sprintf("chegou a %d%%", a.ProgressPct)
		if level >= 100 {
			verb = "passou do teto"
		}
		triggers = append(triggers, BudgetAlertTrigger{
			AlertID:    a.ID,
			CategoryPT: a.CategoryPT,
			Level:      level,
			SpentCents: a.SpentCents,
			LimitCents: a.MonthlyLimitCents,
			Message:    fmt.Sprintf("%s %s: %s / %s", a.CategoryPT, verb, formatBRLCents(a.SpentCents), formatBRLCents(a.MonthlyLimitCents)),
		})
	}
	return triggers, nil
}

// RecurringPriceHike descreve um reajuste detectado em conta fixa/assinatura.
type RecurringPriceHike struct {
	Label         string `json:"label"`
	PreviousCents int64  `json:"previous_cents"`
	CurrentCents  int64  `json:"current_cents"`
	DeltaCents    int64  `json:"delta_cents"`
	Message       string `json:"message"`
}

// DetectRecurringPriceHikes compara o gasto do mês atual com o mês anterior para contas recorrentes.
func DetectRecurringPriceHikes(ctx context.Context, db *sql.DB, userID string, now time.Time) ([]RecurringPriceHike, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	curMonth := now.Format("2006-01") + "%"
	prevMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -1, 0).Format("2006-01") + "%"

	rows, err := db.QueryContext(ctx, `
		SELECT merchant_clean,
		       COALESCE(SUM(CASE WHEN date LIKE ? THEN net_amount_cents ELSE 0 END), 0) AS prev_cents,
		       COALESCE(SUM(CASE WHEN date LIKE ? THEN net_amount_cents ELSE 0 END), 0) AS cur_cents
		FROM enriched_transactions
		WHERE user_id = ? AND is_recurring = 1 AND flow_type = 'expense' AND is_mine = 1
		  AND (date LIKE ? OR date LIKE ?)
		GROUP BY merchant_clean
		HAVING prev_cents > 0 AND cur_cents > prev_cents
	`, prevMonth, curMonth, userID, prevMonth, curMonth)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []RecurringPriceHike
	for rows.Next() {
		var label string
		var prev, cur int64
		if err := rows.Scan(&label, &prev, &cur); err != nil {
			continue
		}
		delta := cur - prev
		// Ignora variações irrelevantes (< R$ 1,00)
		if delta < 100 {
			continue
		}
		out = append(out, RecurringPriceHike{
			Label:         label,
			PreviousCents: prev,
			CurrentCents:  cur,
			DeltaCents:    delta,
			Message:       fmt.Sprintf("%s subiu de %s para %s", label, formatBRLCents(prev), formatBRLCents(cur)),
		})
	}
	return out, rows.Err()
}
