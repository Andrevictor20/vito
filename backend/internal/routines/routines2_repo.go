package routines

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// RoutineSkill representa uma skill reutilizável desacoplada da agenda de execução (padrão GrokBot).
type RoutineSkill struct {
	ID           string   `json:"id"`
	UserID       string   `json:"user_id"`
	Name         string   `json:"name"`
	Description  string   `json:"description"`
	Instructions string   `json:"instructions"`
	OutputFormat string   `json:"output_format"`
	SafetyRules  []string `json:"safety_rules"`
	CreatedAt    string   `json:"created_at"`
	UpdatedAt    string   `json:"updated_at"`
}

// Routine2 representa uma rotina na tabela `routines` (Plano 03 — Rotinas 2.0).
type Routine2 struct {
	ID                     string         `json:"id"`
	UserID                 string         `json:"user_id"`
	SkillID                string         `json:"skill_id,omitempty"`
	Title                  string         `json:"title"`
	Category               string         `json:"category"`
	Enabled                bool           `json:"enabled"`
	GoalText               string         `json:"goal_text"`
	ScheduleLabel          string         `json:"schedule_label"`
	DeliveryChannel        string         `json:"delivery_channel"` // app | whatsapp | telegram | feed
	CriticalAlarm          bool           `json:"critical_alarm"`
	OnlyOnChange           bool           `json:"only_on_change"`
	MaxRunsPerDay          int            `json:"max_runs_per_day"`
	TokenBudget            int            `json:"token_budget"`
	StaleAfterHours        int            `json:"stale_after_hours"`
	StalePolicy            string         `json:"stale_policy"` // warn_and_retry | silent_retry
	ActiveHoursStart       string         `json:"active_hours_start,omitempty"`
	ActiveHoursEnd         string         `json:"active_hours_end,omitempty"`
	ActiveDays             string         `json:"active_days"`              // daily | weekdays | weekends | csv
	CalendarConflictPolicy string         `json:"calendar_conflict_policy"` // defer_until_free | skip_if_busy | deliver_normally
	SnoozedUntil           string         `json:"snoozed_until,omitempty"`
	CompiledSpec           map[string]any `json:"compiled_spec"`
	Rules                  []string       `json:"rules"`
	LastSnapshot           map[string]any `json:"last_snapshot"`
	NextRunAt              string         `json:"next_run_at,omitempty"`
	UpdatedAt              string         `json:"updated_at"`
}

// RoutineRun registra cada execução da rotina (inclusive no_change, stale_data, budget_capped, deferred_busy, skipped_window).
type RoutineRun struct {
	ID         string         `json:"id"`
	RoutineID  string         `json:"routine_id"`
	Outcome    string         `json:"outcome"`
	Summary    string         `json:"summary"`
	Diff       map[string]any `json:"diff"`
	DurationMS int64          `json:"duration_ms"`
	RanAt      string         `json:"ran_at"`
}

// Routines2Repo persiste skills, rotinas e runs da tabela v2 via DefaultWriterQueue.
type Routines2Repo struct {
	db *sql.DB
}

// NewRoutines2Repo cria um repositório para Rotinas 2.0.
func NewRoutines2Repo(db *sql.DB) *Routines2Repo {
	return &Routines2Repo{db: db}
}

func (r *Routines2Repo) execWrite(ctx context.Context, fn func() error) error {
	if r == nil || r.db == nil {
		return nil
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if q := database.DefaultWriterQueue(); q != nil {
		return q.Execute(ctx, fn)
	}
	return fn()
}

// UpsertSkill cria ou atualiza uma skill reutilizável.
func (r *Routines2Repo) UpsertSkill(ctx context.Context, s RoutineSkill) (*RoutineSkill, error) {
	now := time.Now().UTC().Format(time.RFC3339)
	if s.ID == "" {
		s.ID = uuid.New().String()
	}
	if s.OutputFormat == "" {
		s.OutputFormat = "summary"
	}
	if s.SafetyRules == nil {
		s.SafetyRules = []string{}
	}
	if s.CreatedAt == "" {
		s.CreatedAt = now
	}
	s.UpdatedAt = now
	rulesJSON, _ := json.Marshal(s.SafetyRules)
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO routine_skills (id, user_id, name, description, instructions, output_format, safety_rules_json, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				name = excluded.name,
				description = excluded.description,
				instructions = excluded.instructions,
				output_format = excluded.output_format,
				safety_rules_json = excluded.safety_rules_json,
				updated_at = excluded.updated_at
		`, s.ID, s.UserID, s.Name, s.Description, s.Instructions, s.OutputFormat, string(rulesJSON), s.CreatedAt, s.UpdatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return &s, nil
}

// ListSkills lista as skills do usuário.
func (r *Routines2Repo) ListSkills(ctx context.Context, userID string) ([]RoutineSkill, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, name, description, instructions, output_format, safety_rules_json, created_at, updated_at
		FROM routine_skills WHERE user_id = ? ORDER BY updated_at DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []RoutineSkill{}
	for rows.Next() {
		var s RoutineSkill
		var rulesJSON string
		if err := rows.Scan(&s.ID, &s.UserID, &s.Name, &s.Description, &s.Instructions, &s.OutputFormat, &rulesJSON, &s.CreatedAt, &s.UpdatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal([]byte(rulesJSON), &s.SafetyRules)
		if s.SafetyRules == nil {
			s.SafetyRules = []string{}
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// UpsertRoutine cria ou atualiza uma rotina v2.
func (r *Routines2Repo) UpsertRoutine(ctx context.Context, rt Routine2) (*Routine2, error) {
	if rt.ID == "" {
		rt.ID = uuid.New().String()
	}
	if rt.DeliveryChannel == "" {
		rt.DeliveryChannel = "feed"
	}
	if rt.MaxRunsPerDay <= 0 {
		rt.MaxRunsPerDay = 6
	}
	if rt.StaleAfterHours <= 0 {
		rt.StaleAfterHours = 12
	}
	if rt.StalePolicy == "" {
		rt.StalePolicy = "warn_and_retry"
	}
	if rt.ActiveDays == "" {
		rt.ActiveDays = "daily"
	}
	if rt.CalendarConflictPolicy == "" {
		rt.CalendarConflictPolicy = "defer_until_free"
	}
	if rt.CompiledSpec == nil {
		rt.CompiledSpec = map[string]any{}
	}
	if rt.Rules == nil {
		rt.Rules = []string{}
	}
	if rt.LastSnapshot == nil {
		rt.LastSnapshot = map[string]any{}
	}
	rt.UpdatedAt = time.Now().UTC().Format(time.RFC3339)

	specJSON, _ := json.Marshal(rt.CompiledSpec)
	rulesJSON, _ := json.Marshal(rt.Rules)
	snapJSON, _ := json.Marshal(rt.LastSnapshot)
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO routines (
				id, user_id, skill_id, title, category, enabled, goal_text, schedule_label,
				delivery_channel, critical_alarm, only_on_change, max_runs_per_day, token_budget,
				stale_after_hours, stale_policy, active_hours_start, active_hours_end,
				active_days, calendar_conflict_policy, snoozed_until,
				compiled_spec_json, rules_json, last_snapshot_json, next_run_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				skill_id = excluded.skill_id,
				title = excluded.title,
				category = excluded.category,
				enabled = excluded.enabled,
				goal_text = excluded.goal_text,
				schedule_label = excluded.schedule_label,
				delivery_channel = excluded.delivery_channel,
				critical_alarm = excluded.critical_alarm,
				only_on_change = excluded.only_on_change,
				max_runs_per_day = excluded.max_runs_per_day,
				token_budget = excluded.token_budget,
				stale_after_hours = excluded.stale_after_hours,
				stale_policy = excluded.stale_policy,
				active_hours_start = excluded.active_hours_start,
				active_hours_end = excluded.active_hours_end,
				active_days = excluded.active_days,
				calendar_conflict_policy = excluded.calendar_conflict_policy,
				snoozed_until = excluded.snoozed_until,
				compiled_spec_json = excluded.compiled_spec_json,
				rules_json = excluded.rules_json,
				last_snapshot_json = excluded.last_snapshot_json,
				next_run_at = excluded.next_run_at,
				updated_at = excluded.updated_at
		`, rt.ID, rt.UserID, nullStr(rt.SkillID), rt.Title, rt.Category, boolInt(rt.Enabled),
			rt.GoalText, rt.ScheduleLabel, rt.DeliveryChannel, boolInt(rt.CriticalAlarm),
			boolInt(rt.OnlyOnChange), rt.MaxRunsPerDay, rt.TokenBudget, rt.StaleAfterHours,
			rt.StalePolicy, nullStr(rt.ActiveHoursStart), nullStr(rt.ActiveHoursEnd),
			rt.ActiveDays, rt.CalendarConflictPolicy, nullStr(rt.SnoozedUntil),
			string(specJSON), string(rulesJSON), string(snapJSON), nullStr(rt.NextRunAt), rt.UpdatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return &rt, nil
}

// GetRoutine busca uma rotina v2 por ID e userID.
func (r *Routines2Repo) GetRoutine(ctx context.Context, userID, id string) (*Routine2, error) {
	row := r.db.QueryRowContext(ctx, `
		SELECT id, user_id, skill_id, title, category, enabled, goal_text, schedule_label,
		       delivery_channel, critical_alarm, only_on_change, max_runs_per_day, token_budget,
		       stale_after_hours, stale_policy, active_hours_start, active_hours_end,
		       active_days, calendar_conflict_policy, snoozed_until,
		       compiled_spec_json, rules_json, last_snapshot_json, next_run_at, updated_at
		FROM routines WHERE id = ? AND user_id = ? LIMIT 1
	`, id, userID)
	var rt Routine2
	var skillID, winStart, winEnd, snoozed, nextRun sql.NullString
	var enabled, alarm, onlyChange int
	var specJSON, rulesJSON, snapJSON string
	err := row.Scan(
		&rt.ID, &rt.UserID, &skillID, &rt.Title, &rt.Category, &enabled, &rt.GoalText, &rt.ScheduleLabel,
		&rt.DeliveryChannel, &alarm, &onlyChange, &rt.MaxRunsPerDay, &rt.TokenBudget,
		&rt.StaleAfterHours, &rt.StalePolicy, &winStart, &winEnd,
		&rt.ActiveDays, &rt.CalendarConflictPolicy, &snoozed,
		&specJSON, &rulesJSON, &snapJSON, &nextRun, &rt.UpdatedAt,
	)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	rt.SkillID = skillID.String
	rt.Enabled = enabled != 0
	rt.CriticalAlarm = alarm != 0
	rt.OnlyOnChange = onlyChange != 0
	rt.ActiveHoursStart = winStart.String
	rt.ActiveHoursEnd = winEnd.String
	rt.SnoozedUntil = snoozed.String
	rt.NextRunAt = nextRun.String
	_ = json.Unmarshal([]byte(specJSON), &rt.CompiledSpec)
	_ = json.Unmarshal([]byte(rulesJSON), &rt.Rules)
	_ = json.Unmarshal([]byte(snapJSON), &rt.LastSnapshot)
	if rt.CompiledSpec == nil {
		rt.CompiledSpec = map[string]any{}
	}
	if rt.Rules == nil {
		rt.Rules = []string{}
	}
	if rt.LastSnapshot == nil {
		rt.LastSnapshot = map[string]any{}
	}
	return &rt, nil
}

// SeedFromLegacyTrigger migra sob demanda uma rotina legada da tabela `triggers` para `routines`,
// garantindo que o Bottom Sheet de ajuste (Rotinas 2.0) funcione em qualquer rotina existente.
func (r *Routines2Repo) SeedFromLegacyTrigger(ctx context.Context, userID, id string) (*Routine2, error) {
	if r == nil || r.db == nil {
		return nil, nil
	}
	var title, category, query, goal, status, schedTime, daysOfWeek sql.NullString
	err := r.db.QueryRowContext(ctx, `
		SELECT title, category, query, goal, status, scheduled_time, days_of_week
		FROM triggers WHERE id = ? AND user_id = ? LIMIT 1
	`, id, userID).Scan(&title, &category, &query, &goal, &status, &schedTime, &daysOfWeek)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	goalText := goal.String
	if goalText == "" {
		goalText = query.String
	}
	cat := category.String
	if cat == "" {
		cat = "geral"
	}
	sched := schedTime.String
	if sched == "" {
		sched = "08:30"
	}
	days := "daily"
	if daysOfWeek.String == "WEEKDAYS" {
		days = "weekdays"
	} else if daysOfWeek.String == "WEEKENDS" {
		days = "weekends"
	}
	return r.UpsertRoutine(ctx, Routine2{
		ID:              id,
		UserID:          userID,
		Title:           title.String,
		Category:        cat,
		Enabled:         status.String == "active",
		GoalText:        goalText,
		ScheduleLabel:   sched,
		DeliveryChannel: "app",
		OnlyOnChange:    true,
		ActiveDays:      days,
		CompiledSpec:    map[string]any{"seeded_from_trigger": id},
	})
}

// RecordRun salva um registro de execução em routine_runs.
func (r *Routines2Repo) RecordRun(ctx context.Context, run RoutineRun) (*RoutineRun, error) {
	if run.ID == "" {
		run.ID = uuid.New().String()
	}
	if run.Diff == nil {
		run.Diff = map[string]any{}
	}
	if run.RanAt == "" {
		run.RanAt = time.Now().UTC().Format(time.RFC3339)
	}
	diffJSON, _ := json.Marshal(run.Diff)
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO routine_runs (id, routine_id, outcome, summary, diff_json, duration_ms, ran_at)
			VALUES (?, ?, ?, ?, ?, ?, ?)
		`, run.ID, run.RoutineID, run.Outcome, run.Summary, string(diffJSON), run.DurationMS, run.RanAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return &run, nil
}

// ListRuns retorna o histórico unificado de execuções (mais recentes primeiro).
func (r *Routines2Repo) ListRuns(ctx context.Context, routineID string, limit int) ([]RoutineRun, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, routine_id, outcome, summary, diff_json, duration_ms, ran_at
		FROM routine_runs WHERE routine_id = ? ORDER BY ran_at DESC LIMIT ?
	`, routineID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []RoutineRun{}
	for rows.Next() {
		var run RoutineRun
		var diffJSON string
		var dur sql.NullInt64
		if err := rows.Scan(&run.ID, &run.RoutineID, &run.Outcome, &run.Summary, &diffJSON, &dur, &run.RanAt); err != nil {
			return nil, err
		}
		run.DurationMS = dur.Int64
		_ = json.Unmarshal([]byte(diffJSON), &run.Diff)
		if run.Diff == nil {
			run.Diff = map[string]any{}
		}
		out = append(out, run)
	}
	return out, rows.Err()
}

// CountRunsToday conta quantas execuções foram realizadas hoje para aplicar max_runs_per_day.
func (r *Routines2Repo) CountRunsToday(ctx context.Context, routineID string, now time.Time) (int, error) {
	startOfDay := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC).Format(time.RFC3339)
	var count int
	err := r.db.QueryRowContext(ctx, `
		SELECT COUNT(1) FROM routine_runs
		WHERE routine_id = ? AND ran_at >= ? AND outcome NOT IN ('skipped_window','deferred_busy')
	`, routineID, startOfDay).Scan(&count)
	return count, err
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func nullStr(s string) any {
	if s == "" {
		return nil
	}
	return s
}
