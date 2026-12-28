package finance

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
)

// CategoryTotal resume o gasto por categoria na retrospectiva.
type CategoryTotal struct {
	CategoryPT string `json:"category_pt"`
	TotalCents int64  `json:"total_cents"`
}

// RetrospectiveReport é o payload de GET /api/v1/finance/retrospective?period=YYYY-MM|YYYY.
type RetrospectiveReport struct {
	Period            string          `json:"period"`
	Scope             string          `json:"scope"`
	IncomeCents       int64           `json:"income_cents"`
	ExpenseCents      int64           `json:"expense_cents"`
	NetSavingsCents   int64           `json:"net_savings_cents"`
	SavingsRatePct    int             `json:"savings_rate_pct"`
	TaxDeductibleCents int64          `json:"tax_deductible_cents"`
	PrevExpenseCents  int64           `json:"prev_expense_cents"`
	ExpenseDeltaCents int64           `json:"expense_delta_cents"`
	TopCategories     []CategoryTotal `json:"top_categories"`
	Headline          string          `json:"headline"`
}

// BuildRetrospective calcula a retrospectiva mensal (YYYY-MM) ou anual (YYYY) com sobra,
// taxa de poupança, top 3 categorias, comparação com período anterior e total dedutível (IRPF/PJ).
func BuildRetrospective(ctx context.Context, db *sql.DB, userID, period, scope string, now time.Time) (RetrospectiveReport, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	EnsureEnrichedTransactions(ctx, db, userID, now)
	period = strings.TrimSpace(period)
	if period == "" {
		// Por padrão, mês anterior fechado.
		period = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -1, 0).Format("2006-01")
	}
	scope = normalizeSpaceScope(scope, true)
	rep := RetrospectiveReport{
		Period:        period,
		Scope:         scope,
		TopCategories: []CategoryTotal{},
	}

	prefix := period + "%"
	prevPrefix := previousPeriod(period) + "%"

	scopeClause := ""
	baseArgs := []any{userID, prefix}
	prevArgs := []any{userID, prevPrefix}
	if scope != "all" {
		scopeClause = " AND space_scope = ?"
		baseArgs = append(baseArgs, scope)
		prevArgs = append(prevArgs, scope)
	}

	_ = db.QueryRowContext(ctx, `
		SELECT
		  COALESCE(SUM(CASE WHEN flow_type = 'income' THEN net_amount_cents ELSE 0 END), 0),
		  COALESCE(SUM(CASE WHEN flow_type = 'expense' THEN net_amount_cents ELSE 0 END), 0),
		  COALESCE(SUM(CASE WHEN flow_type = 'expense' AND tax_deductible = 1 THEN net_amount_cents ELSE 0 END), 0)
		FROM enriched_transactions
		WHERE user_id = ? AND date LIKE ? AND is_mine = 1`+scopeClause, baseArgs...).
		Scan(&rep.IncomeCents, &rep.ExpenseCents, &rep.TaxDeductibleCents)

	_ = db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(net_amount_cents), 0)
		FROM enriched_transactions
		WHERE user_id = ? AND date LIKE ? AND flow_type = 'expense' AND is_mine = 1`+scopeClause, prevArgs...).
		Scan(&rep.PrevExpenseCents)

	// Fallback seguro se enriched_transactions ainda não tiver dados para o período (ex.: base legada).
	if rep.IncomeCents == 0 && rep.ExpenseCents == 0 && scope == "all" {
		var rawInc, rawExp float64
		_ = db.QueryRowContext(ctx, `
			SELECT
			  COALESCE(SUM(CASE WHEN UPPER(transaction_type) = 'CREDIT' THEN ABS(amount) ELSE 0 END), 0),
			  COALESCE(SUM(CASE WHEN UPPER(transaction_type) = 'DEBIT' THEN ABS(amount) ELSE 0 END), 0)
			FROM finance_transactions
			WHERE user_id = ? AND occurred_at LIKE ?
		`, userID, prefix).Scan(&rawInc, &rawExp)
		rep.IncomeCents = int64(rawInc * 100)
		rep.ExpenseCents = int64(rawExp * 100)
	}

	rep.NetSavingsCents = rep.IncomeCents - rep.ExpenseCents
	if rep.IncomeCents > 0 {
		rep.SavingsRatePct = int((rep.NetSavingsCents * 100) / rep.IncomeCents)
	}
	rep.ExpenseDeltaCents = rep.ExpenseCents - rep.PrevExpenseCents

	rows, err := db.QueryContext(ctx, `
		SELECT category_pt, COALESCE(SUM(net_amount_cents), 0) AS total
		FROM enriched_transactions
		WHERE user_id = ? AND date LIKE ? AND flow_type = 'expense' AND is_mine = 1`+scopeClause+`
		GROUP BY category_pt
		ORDER BY total DESC
		LIMIT 3
	`, baseArgs...)
	if err == nil {
		for rows.Next() {
			var ct CategoryTotal
			if err := rows.Scan(&ct.CategoryPT, &ct.TotalCents); err == nil {
				rep.TopCategories = append(rep.TopCategories, ct)
			}
		}
		_ = rows.Close()
	}

	if rep.NetSavingsCents >= 0 {
		rep.Headline = fmt.Sprintf("Em %s, sobraram %s (%d%% de poupança).", rep.Period, formatBRLCents(rep.NetSavingsCents), rep.SavingsRatePct)
	} else {
		rep.Headline = fmt.Sprintf("Em %s, os gastos superaram as entradas em %s.", rep.Period, formatBRLCents(-rep.NetSavingsCents))
	}
	return rep, nil
}

func previousPeriod(period string) string {
	if len(period) == 7 {
		if t, err := time.Parse("2006-01", period); err == nil {
			return t.AddDate(0, -1, 0).Format("2006-01")
		}
	}
	if len(period) == 4 {
		if t, err := time.Parse("2006", period); err == nil {
			return t.AddDate(-1, 0, 0).Format("2006")
		}
	}
	return period
}
