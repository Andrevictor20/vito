package finance

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
)

// FinanceGoal representa uma meta financeira com cálculo de ritmo e data prevista.
type FinanceGoal struct {
	ID                  string `json:"id"`
	UserID              string `json:"user_id"`
	Title               string `json:"title"`
	TargetCents         int64  `json:"target_cents"`
	CurrentCents        int64  `json:"current_cents"`
	TargetDate          string `json:"target_date,omitempty"`
	ColorToken          string `json:"color_token,omitempty"`
	Status              string `json:"status"` // "active" | "completed" | "archived"
	ProgressPct         int    `json:"progress_pct"`
	RequiredMonthlyCents int64 `json:"required_monthly_cents"`
	ProjectedDate       string `json:"projected_date,omitempty"`
	UpdatedAt           string `json:"updated_at"`
}

// CreateGoal cria uma nova meta financeira.
func CreateGoal(ctx context.Context, db *sql.DB, userID string, g FinanceGoal) (FinanceGoal, error) {
	g.Title = strings.TrimSpace(g.Title)
	if g.Title == "" {
		return g, fmt.Errorf("title obrigatório")
	}
	if g.TargetCents <= 0 {
		return g, fmt.Errorf("target_cents deve ser maior que zero")
	}
	g.ID = "gol_" + uuid.NewString()
	g.UserID = userID
	g.Status = "active"
	if g.CurrentCents >= g.TargetCents {
		g.Status = "completed"
	}
	g.UpdatedAt = time.Now().UTC().Format(time.RFC3339)

	_, err := db.ExecContext(ctx, `
		INSERT INTO finance_goals (id, user_id, title, target_cents, current_cents, target_date, color_token, status, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, g.ID, g.UserID, g.Title, g.TargetCents, g.CurrentCents, g.TargetDate, g.ColorToken, g.Status, g.UpdatedAt)
	if err != nil {
		return g, err
	}
	monthlySave := computeAvgMonthlySavings(ctx, db, userID, time.Now().UTC())
	enrichGoalProjection(&g, monthlySave, time.Now().UTC())
	return g, nil
}

// ListGoals lista as metas do usuário com previsão pela taxa média de poupança (últimos 3 meses).
func ListGoals(ctx context.Context, db *sql.DB, userID string, now time.Time) ([]FinanceGoal, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	monthlySave := computeAvgMonthlySavings(ctx, db, userID, now)
	rows, err := db.QueryContext(ctx, `
		SELECT id, user_id, title, target_cents, current_cents,
		       COALESCE(target_date, ''), COALESCE(color_token, ''), status, updated_at
		FROM finance_goals
		WHERE user_id = ? AND status != 'archived'
		ORDER BY status ASC, updated_at DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []FinanceGoal{}
	for rows.Next() {
		var g FinanceGoal
		if err := rows.Scan(
			&g.ID, &g.UserID, &g.Title, &g.TargetCents, &g.CurrentCents,
			&g.TargetDate, &g.ColorToken, &g.Status, &g.UpdatedAt,
		); err != nil {
			continue
		}
		enrichGoalProjection(&g, monthlySave, now)
		out = append(out, g)
	}
	return out, rows.Err()
}

// UpdateGoal atualiza valor acumulado, título, prazo ou status de uma meta.
func UpdateGoal(ctx context.Context, db *sql.DB, userID, id string, patch map[string]any) error {
	sets := []string{"updated_at = ?"}
	args := []any{time.Now().UTC().Format(time.RFC3339)}
	if v, ok := patch["title"].(string); ok && strings.TrimSpace(v) != "" {
		sets = append(sets, "title = ?")
		args = append(args, strings.TrimSpace(v))
	}
	if v, ok := patch["target_cents"].(int64); ok && v > 0 {
		sets = append(sets, "target_cents = ?")
		args = append(args, v)
	}
	if v, ok := patch["current_cents"].(int64); ok && v >= 0 {
		sets = append(sets, "current_cents = ?")
		args = append(args, v)
	}
	if v, ok := patch["target_date"].(string); ok {
		sets = append(sets, "target_date = ?")
		args = append(args, strings.TrimSpace(v))
	}
	if v, ok := patch["status"].(string); ok && (v == "active" || v == "completed" || v == "archived") {
		sets = append(sets, "status = ?")
		args = append(args, v)
	}
	args = append(args, userID, id)
	_, err := db.ExecContext(ctx, fmt.Sprintf(`UPDATE finance_goals SET %s WHERE user_id = ? AND id = ?`, strings.Join(sets, ", ")), args...)
	return err
}

// DeleteGoal remove uma meta financeira do usuário.
func DeleteGoal(ctx context.Context, db *sql.DB, userID, id string) error {
	_, err := db.ExecContext(ctx, `DELETE FROM finance_goals WHERE user_id = ? AND id = ?`, userID, id)
	return err
}

// EmergencyFundSuggestion calcula a meta sugerida como 6× média de gastos essenciais (últimos 3 meses).
type EmergencyFundSuggestion struct {
	AvgEssentialMonthlyCents int64  `json:"avg_essential_monthly_cents"`
	SuggestedTargetCents     int64  `json:"suggested_target_cents"`
	MonthsCovered            int    `json:"months_covered"`
	Message                  string `json:"message"`
}

// SuggestEmergencyFund calcula automaticamente uma reserva de 6 meses de gastos essenciais.
func SuggestEmergencyFund(ctx context.Context, db *sql.DB, userID string, now time.Time) (EmergencyFundSuggestion, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	start := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -3, 0).Format("2006-01-02")
	var totalEssential int64
	_ = db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(net_amount_cents), 0)
		FROM enriched_transactions
		WHERE user_id = ? AND date >= ? AND flow_type = 'expense' AND is_mine = 1 AND space_scope = 'personal'
		  AND LOWER(category_pt) IN ('moradia', 'alimentação', 'alimentacao', 'mercado', 'saúde', 'saude', 'transporte', 'contas', 'educação', 'educacao')
	`, userID, start).Scan(&totalEssential)

	// Fallback se ainda não houver categorias essenciais suficientes: usa média total de despesas pessoais.
	if totalEssential == 0 {
		_ = db.QueryRowContext(ctx, `
			SELECT COALESCE(SUM(net_amount_cents), 0)
			FROM enriched_transactions
			WHERE user_id = ? AND date >= ? AND flow_type = 'expense' AND is_mine = 1 AND space_scope = 'personal'
		`, userID, start).Scan(&totalEssential)
	}
	avg := totalEssential / 3
	target := avg * 6
	return EmergencyFundSuggestion{
		AvgEssentialMonthlyCents: avg,
		SuggestedTargetCents:     target,
		MonthsCovered:            6,
		Message:                  fmt.Sprintf("Sua média essencial é %s/mês — 6 meses = %s", formatBRLCents(avg), formatBRLCents(target)),
	}, nil
}

func computeAvgMonthlySavings(ctx context.Context, db *sql.DB, userID string, now time.Time) int64 {
	start := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -3, 0).Format("2006-01-02")
	var inc, exp int64
	_ = db.QueryRowContext(ctx, `SELECT COALESCE(SUM(net_amount_cents), 0) FROM enriched_transactions WHERE user_id = ? AND date >= ? AND flow_type = 'income' AND is_mine = 1`, userID, start).Scan(&inc)
	_ = db.QueryRowContext(ctx, `SELECT COALESCE(SUM(net_amount_cents), 0) FROM enriched_transactions WHERE user_id = ? AND date >= ? AND flow_type = 'expense' AND is_mine = 1`, userID, start).Scan(&exp)
	if inc <= exp {
		return 0
	}
	return (inc - exp) / 3
}

func enrichGoalProjection(g *FinanceGoal, avgMonthlySavings int64, now time.Time) {
	if g.TargetCents > 0 {
		g.ProgressPct = int((g.CurrentCents * 100) / g.TargetCents)
		if g.ProgressPct > 100 {
			g.ProgressPct = 100
		}
	}
	remaining := g.TargetCents - g.CurrentCents
	if remaining <= 0 {
		return
	}
	if avgMonthlySavings > 0 {
		monthsNeeded := int(math.Ceil(float64(remaining) / float64(avgMonthlySavings)))
		g.ProjectedDate = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, monthsNeeded, 0).Format("2006-01-02")
	}
	if g.TargetDate != "" {
		if t, err := time.Parse("2006-01-02", g.TargetDate); err == nil && t.After(now) {
			months := int(math.Ceil(t.Sub(now).Hours() / (24 * 30.0)))
			if months < 1 {
				months = 1
			}
			g.RequiredMonthlyCents = int64(math.Ceil(float64(remaining) / float64(months)))
		}
	}
}
