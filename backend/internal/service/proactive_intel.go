package service

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"
)

// FinancialAnomalyAlert representa uma anomalia de gasto por categoria ou reajuste recorrente detectada em SQL.
type FinancialAnomalyAlert struct {
	Kind        string  `json:"kind"` // "category_spike" | "recurring_increase"
	Title       string  `json:"title"`
	Category    string  `json:"category,omitempty"`
	CurrentAmt  float64 `json:"current_amount"`
	BaselineAmt float64 `json:"baseline_amount"`
	DeltaPct    float64 `json:"delta_pct"`
}

// FreeFocusWindow representa uma janela livre real na agenda para sugerir time-blocking.
type FreeFocusWindow struct {
	Start   time.Time `json:"start"`
	End     time.Time `json:"end"`
	Minutes int       `json:"minutes"`
}

// ScheduleOverloadReport resume blocos longos sem pausa e janelas reais livres no dia.
type ScheduleOverloadReport struct {
	Overloaded          bool              `json:"overloaded"`
	MaxConsecutiveHours float64           `json:"max_consecutive_hours"`
	FreeWindows         []FreeFocusWindow `json:"free_windows"`
}

// DeterministicBriefing consolida resumo matinal 100% SQL sem chamadas de LLM.
type DeterministicBriefing struct {
	DateLabel         string  `json:"date_label"`
	EventsCount       int     `json:"events_count"`
	PendingTodosCount int     `json:"pending_todos_count"`
	OverdueTodosCount int     `json:"overdue_todos_count"`
	MonthSpent        float64 `json:"month_spent"`
	SummaryText       string  `json:"summary_text"`
	LatencyMs         int64   `json:"latency_ms"`
}

// ProactiveIntelService executa detecção de anomalias financeiras, sobrecarga de agenda e briefing em SQL puro (0 LLM).
type ProactiveIntelService struct {
	db *sql.DB
}

// NewProactiveIntelService cria o serviço de inteligência proativa determinística.
func NewProactiveIntelService(db *sql.DB) *ProactiveIntelService {
	return &ProactiveIntelService{db: db}
}

// DetectFinancialAnomalies identifica categorias >25% acima da média de 3 meses e reajustes >= 10% em recorrências.
func (s *ProactiveIntelService) DetectFinancialAnomalies(ctx context.Context, userID string, now time.Time) ([]FinancialAnomalyAlert, error) {
	if s == nil || s.db == nil || strings.TrimSpace(userID) == "" {
		return nil, nil
	}
	curStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	prev3Start := curStart.AddDate(0, -3, 0)
	curEnd := curStart.AddDate(0, 1, 0)

	var alerts []FinancialAnomalyAlert

	// 1. Anomalia por categoria (> 25% acima da média dos últimos 3 meses)
	rows, err := s.db.QueryContext(ctx, `
		SELECT
			COALESCE(NULLIF(TRIM(category), ''), 'Outros') AS cat,
			COALESCE(SUM(CASE WHEN occurred_at >= ? AND occurred_at < ? THEN ABS(amount) ELSE 0 END), 0) AS cur_sum,
			COALESCE(SUM(CASE WHEN occurred_at >= ? AND occurred_at < ? THEN ABS(amount) ELSE 0 END), 0) / 3.0 AS prev3_avg
		FROM finance_transactions
		WHERE user_id = ?
			AND UPPER(transaction_type) IN ('DEBIT', 'EXPENSE', 'OUTFLOW')
			AND tx_status = 'POSTED'
			AND occurred_at >= ? AND occurred_at < ?
		GROUP BY cat
	`, curStart, curEnd, prev3Start, curStart, userID, prev3Start, curEnd)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var cat string
		var curSum, prevAvg float64
		if err := rows.Scan(&cat, &curSum, &prevAvg); err != nil {
			return nil, err
		}
		if prevAvg >= 20 && curSum >= 50 {
			deltaPct := ((curSum - prevAvg) / prevAvg) * 100.0
			if deltaPct > 25.0 {
				alerts = append(alerts, FinancialAnomalyAlert{
					Kind:        "category_spike",
					Title:       fmt.Sprintf("Gasto em %s subiu %.0f%% acima da média", cat, deltaPct),
					Category:    cat,
					CurrentAmt:  math.Round(curSum*100) / 100,
					BaselineAmt: math.Round(prevAvg*100) / 100,
					DeltaPct:    math.Round(deltaPct*10) / 10,
				})
			}
		}
	}

	// 2. Reajuste de cobrança recorrente (>= 10% vs mês anterior)
	prev1Start := curStart.AddDate(0, -1, 0)
	recRows, err := s.db.QueryContext(ctx, `
		SELECT
			LOWER(TRIM(COALESCE(NULLIF(clean_merchant_name, ''), description))) AS item_key,
			COALESCE(MAX(CASE WHEN occurred_at >= ? AND occurred_at < ? THEN ABS(amount) END), 0) AS cur_amt,
			COALESCE(MAX(CASE WHEN occurred_at >= ? AND occurred_at < ? THEN ABS(amount) END), 0) AS prev_amt
		FROM finance_transactions
		WHERE user_id = ?
			AND is_recurring = 1
			AND UPPER(transaction_type) IN ('DEBIT', 'EXPENSE', 'OUTFLOW')
			AND occurred_at >= ? AND occurred_at < ?
		GROUP BY item_key
		HAVING cur_amt > 0 AND prev_amt > 0
	`, curStart, curEnd, prev1Start, curStart, userID, prev1Start, curEnd)
	if err != nil {
		return nil, err
	}
	defer recRows.Close()

	for recRows.Next() {
		var key string
		var curAmt, prevAmt float64
		if err := recRows.Scan(&key, &curAmt, &prevAmt); err != nil {
			return nil, err
		}
		deltaPct := ((curAmt - prevAmt) / prevAmt) * 100.0
		if deltaPct >= 10.0 {
			alerts = append(alerts, FinancialAnomalyAlert{
				Kind:        "recurring_increase",
				Title:       fmt.Sprintf("Recorrência '%s' teve reajuste de %.0f%%", key, deltaPct),
				CurrentAmt:  math.Round(curAmt*100) / 100,
				BaselineAmt: math.Round(prevAmt*100) / 100,
				DeltaPct:    math.Round(deltaPct*10) / 10,
			})
		}
	}

	return alerts, nil
}

// DetectScheduleOverload detecta blocos >= 4h sem pausa e calcula janelas livres reais para time-blocking.
func (s *ProactiveIntelService) DetectScheduleOverload(ctx context.Context, userID string, day time.Time) (*ScheduleOverloadReport, error) {
	if s == nil || s.db == nil || strings.TrimSpace(userID) == "" {
		return &ScheduleOverloadReport{}, nil
	}
	dayStart := time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, day.Location())
	dayEnd := dayStart.Add(24 * time.Hour)

	rows, err := s.db.QueryContext(ctx, `
		SELECT start_at, end_at
		FROM events
		WHERE user_id = ? AND start_at < ? AND end_at > ?
		ORDER BY start_at ASC
	`, userID, dayEnd, dayStart)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	type slot struct{ s, e time.Time }
	var busy []slot
	for rows.Next() {
		var st, en time.Time
		if err := rows.Scan(&st, &en); err != nil {
			return nil, err
		}
		if en.After(st) {
			busy = append(busy, slot{s: st, e: en})
		}
	}
	sort.Slice(busy, func(i, j int) bool { return busy[i].s.Before(busy[j].s) })

	// Mescla eventos com intervalo < 15 min para medir duração consecutiva real
	var merged []slot
	for _, b := range busy {
		if len(merged) == 0 || b.s.Sub(merged[len(merged)-1].e) >= 15*time.Minute {
			merged = append(merged, b)
		} else if b.e.After(merged[len(merged)-1].e) {
			merged[len(merged)-1].e = b.e
		}
	}

	var maxHours float64
	for _, m := range merged {
		if h := m.e.Sub(m.s).Hours(); h > maxHours {
			maxHours = h
		}
	}

	workStart := time.Date(day.Year(), day.Month(), day.Day(), 8, 0, 0, 0, day.Location())
	workEnd := time.Date(day.Year(), day.Month(), day.Day(), 19, 0, 0, 0, day.Location())
	cursor := workStart
	var free []FreeFocusWindow
	for _, m := range merged {
		if m.e.Before(workStart) || !m.s.Before(workEnd) {
			continue
		}
		if m.s.After(cursor) {
			if mins := int(m.s.Sub(cursor).Minutes()); mins >= 45 {
				free = append(free, FreeFocusWindow{Start: cursor, End: m.s, Minutes: mins})
			}
		}
		if m.e.After(cursor) {
			cursor = m.e
		}
	}
	if workEnd.After(cursor) {
		if mins := int(workEnd.Sub(cursor).Minutes()); mins >= 45 {
			free = append(free, FreeFocusWindow{Start: cursor, End: workEnd, Minutes: mins})
		}
	}

	return &ScheduleOverloadReport{
		Overloaded:          maxHours >= 4.0,
		MaxConsecutiveHours: math.Round(maxHours*100) / 100,
		FreeWindows:         free,
	}, nil
}

// BuildDeterministicMorningBriefing monta o resumo diário via SQL puro (< 50ms, 0 LLM).
func (s *ProactiveIntelService) BuildDeterministicMorningBriefing(ctx context.Context, userID string, now time.Time) (*DeterministicBriefing, error) {
	started := time.Now()
	out := &DeterministicBriefing{DateLabel: now.Format("02/01/2006")}
	if s == nil || s.db == nil || strings.TrimSpace(userID) == "" {
		return out, nil
	}

	dayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	dayEnd := dayStart.Add(24 * time.Hour)
	_ = s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM events WHERE user_id = ? AND start_at < ? AND end_at > ?`, userID, dayEnd, dayStart).Scan(&out.EventsCount)
	_ = s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM todos WHERE user_id = ? AND status = 'pending'`, userID).Scan(&out.PendingTodosCount)
	_ = s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM todos WHERE user_id = ? AND status = 'pending' AND due_date IS NOT NULL AND due_date < ?`, userID, dayStart).Scan(&out.OverdueTodosCount)

	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	monthEnd := monthStart.AddDate(0, 1, 0)
	_ = s.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(ABS(amount)), 0)
		FROM finance_transactions
		WHERE user_id = ? AND UPPER(transaction_type) IN ('DEBIT', 'EXPENSE', 'OUTFLOW') AND occurred_at >= ? AND occurred_at < ?
	`, userID, monthStart, monthEnd).Scan(&out.MonthSpent)

	out.MonthSpent = math.Round(out.MonthSpent*100) / 100
	out.SummaryText = fmt.Sprintf(
		"Resumo de %s: %d compromissos hoje, %d tarefas pendentes (%d atrasadas) e R$ %.2f gastos no mês.",
		out.DateLabel, out.EventsCount, out.PendingTodosCount, out.OverdueTodosCount, out.MonthSpent,
	)
	out.LatencyMs = time.Since(started).Milliseconds()
	return out, nil
}
