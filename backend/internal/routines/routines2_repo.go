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
	ID            string   `json:"id"`
	UserID        string   `json:"user_id"`
	Name          string   `json:"name"`
	Description   string   `json:"description"`
	Instructions  string   `json:"instructions"`
	OutputFormat  string   `json:"output_format"`
	SafetyRules   []string `json:"safety_rules"`
	WhenToUse     string   `json:"when_to_use,omitempty"`
	ThresholdRule string   `json:"threshold_rule,omitempty"`
	Exceptions    []string `json:"exceptions,omitempty"`
	ProofContract string   `json:"proof_contract,omitempty"`
	RequiredTools []string `json:"required_tools,omitempty"`
	CreatedAt     string   `json:"created_at"`
	UpdatedAt     string   `json:"updated_at"`
}

// Routine2 representa uma rotina na tabela `routines` (Plano 03 / Plano 12 — Motor Unificado).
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
	Archetype              string         `json:"archetype"` // habit | monitor | agent_routine
	ScheduleMode           string         `json:"schedule_mode"` // daily | interval | cron | event
	IntervalMinutes        int            `json:"interval_minutes"`
	CronExpr               string         `json:"cron_expr,omitempty"`
	EventSource            string         `json:"event_source,omitempty"`
	EventFilter            map[string]any `json:"event_filter,omitempty"`
	ConditionType          string         `json:"condition_type"`
	TargetValue            string         `json:"target_value,omitempty"`
	TargetURL              string         `json:"target_url,omitempty"`
	HabitTarget            int            `json:"habit_target"`
	HabitProgressToday     int            `json:"habit_progress_today"`
	HabitProgressDate      string         `json:"habit_progress_date,omitempty"`
	LegacyTriggerID        string         `json:"legacy_trigger_id,omitempty"`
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
	Status     string         `json:"status"`
	Checkpoint map[string]any `json:"checkpoint,omitempty"`
	Proof      map[string]any `json:"proof,omitempty"`
	ToolsUsed  []string       `json:"tools_used,omitempty"`
	TokensIn   int            `json:"tokens_in"`
	TokensOut  int            `json:"tokens_out"`
	ModelUsed  string         `json:"model_used,omitempty"`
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
	if s.Exceptions == nil {
		s.Exceptions = []string{}
	}
	if s.RequiredTools == nil {
		s.RequiredTools = []string{}
	}
	if s.CreatedAt == "" {
		s.CreatedAt = now
	}
	s.UpdatedAt = now
	rulesJSON, _ := json.Marshal(s.SafetyRules)
	excJSON, _ := json.Marshal(s.Exceptions)
	toolsJSON, _ := json.Marshal(s.RequiredTools)
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO routine_skills (
				id, user_id, name, description, instructions, output_format, safety_rules_json,
				when_to_use, threshold_rule, exceptions_json, proof_contract, required_tools_json,
				created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				name=excluded.name, description=excluded.description, instructions=excluded.instructions,
				output_format=excluded.output_format, safety_rules_json=excluded.safety_rules_json,
				when_to_use=excluded.when_to_use, threshold_rule=excluded.threshold_rule,
				exceptions_json=excluded.exceptions_json, proof_contract=excluded.proof_contract,
				required_tools_json=excluded.required_tools_json, updated_at=excluded.updated_at
		`, s.ID, s.UserID, s.Name, s.Description, s.Instructions, s.OutputFormat, string(rulesJSON),
			s.WhenToUse, s.ThresholdRule, string(excJSON), s.ProofContract, string(toolsJSON),
			s.CreatedAt, s.UpdatedAt)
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
		SELECT id, user_id, name, description, instructions, output_format, safety_rules_json,
		       when_to_use, threshold_rule, exceptions_json, proof_contract, required_tools_json,
		       created_at, updated_at
		FROM routine_skills WHERE user_id = ? ORDER BY updated_at DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []RoutineSkill{}
	for rows.Next() {
		var s RoutineSkill
		var rulesJSON, excJSON, toolsJSON string
		if err := rows.Scan(
			&s.ID, &s.UserID, &s.Name, &s.Description, &s.Instructions, &s.OutputFormat, &rulesJSON,
			&s.WhenToUse, &s.ThresholdRule, &excJSON, &s.ProofContract, &toolsJSON,
			&s.CreatedAt, &s.UpdatedAt,
		); err != nil {
			return nil, err
		}
		_ = json.Unmarshal([]byte(rulesJSON), &s.SafetyRules)
		_ = json.Unmarshal([]byte(excJSON), &s.Exceptions)
		_ = json.Unmarshal([]byte(toolsJSON), &s.RequiredTools)
		if s.SafetyRules == nil {
			s.SafetyRules = []string{}
		}
		if s.Exceptions == nil {
			s.Exceptions = []string{}
		}
		if s.RequiredTools == nil {
			s.RequiredTools = []string{}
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
	if rt.Archetype == "" {
		rt.Archetype = "agent_routine"
	}
	if rt.ScheduleMode == "" {
		rt.ScheduleMode = "daily"
	}
	if rt.EventFilter == nil {
		rt.EventFilter = map[string]any{}
	}
	if rt.ConditionType == "" {
		rt.ConditionType = "always"
	}
	rt.UpdatedAt = time.Now().UTC().Format(time.RFC3339)

	specJSON, _ := json.Marshal(rt.CompiledSpec)
	rulesJSON, _ := json.Marshal(rt.Rules)
	snapJSON, _ := json.Marshal(rt.LastSnapshot)
	filterJSON, _ := json.Marshal(rt.EventFilter)
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO routines (
				id, user_id, skill_id, title, category, enabled, goal_text, schedule_label,
				delivery_channel, critical_alarm, only_on_change, max_runs_per_day, token_budget,
				stale_after_hours, stale_policy, active_hours_start, active_hours_end,
				active_days, calendar_conflict_policy, snoozed_until,
				compiled_spec_json, rules_json, last_snapshot_json, next_run_at,
				archetype, schedule_mode, interval_minutes, cron_expr, event_source,
				event_filter_json, condition_type, target_value, target_url,
				habit_target, habit_progress_today, habit_progress_date, legacy_trigger_id,
				updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				skill_id=excluded.skill_id, title=excluded.title, category=excluded.category, enabled=excluded.enabled,
				goal_text=excluded.goal_text, schedule_label=excluded.schedule_label, delivery_channel=excluded.delivery_channel,
				critical_alarm=excluded.critical_alarm, only_on_change=excluded.only_on_change, max_runs_per_day=excluded.max_runs_per_day,
				token_budget=excluded.token_budget, stale_after_hours=excluded.stale_after_hours, stale_policy=excluded.stale_policy,
				active_hours_start=excluded.active_hours_start, active_hours_end=excluded.active_hours_end, active_days=excluded.active_days,
				calendar_conflict_policy=excluded.calendar_conflict_policy, snoozed_until=excluded.snoozed_until,
				compiled_spec_json=excluded.compiled_spec_json, rules_json=excluded.rules_json, last_snapshot_json=excluded.last_snapshot_json,
				next_run_at=excluded.next_run_at, archetype=excluded.archetype, schedule_mode=excluded.schedule_mode,
				interval_minutes=excluded.interval_minutes, cron_expr=excluded.cron_expr, event_source=excluded.event_source,
				event_filter_json=excluded.event_filter_json, condition_type=excluded.condition_type, target_value=excluded.target_value,
				target_url=excluded.target_url, habit_target=excluded.habit_target, habit_progress_today=excluded.habit_progress_today,
				habit_progress_date=excluded.habit_progress_date, legacy_trigger_id=excluded.legacy_trigger_id, updated_at=excluded.updated_at
		`, rt.ID, rt.UserID, nullStr(rt.SkillID), rt.Title, rt.Category, boolInt(rt.Enabled),
			rt.GoalText, rt.ScheduleLabel, rt.DeliveryChannel, boolInt(rt.CriticalAlarm),
			boolInt(rt.OnlyOnChange), rt.MaxRunsPerDay, rt.TokenBudget, rt.StaleAfterHours,
			rt.StalePolicy, nullStr(rt.ActiveHoursStart), nullStr(rt.ActiveHoursEnd),
			rt.ActiveDays, rt.CalendarConflictPolicy, nullStr(rt.SnoozedUntil),
			string(specJSON), string(rulesJSON), string(snapJSON), nullStr(rt.NextRunAt),
			rt.Archetype, rt.ScheduleMode, rt.IntervalMinutes, rt.CronExpr, rt.EventSource,
			string(filterJSON), rt.ConditionType, rt.TargetValue, rt.TargetURL,
			rt.HabitTarget, rt.HabitProgressToday, rt.HabitProgressDate, rt.LegacyTriggerID,
			rt.UpdatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return &rt, nil
}

const routine2SelectCols = `
	id, user_id, skill_id, title, category, enabled, goal_text, schedule_label,
	delivery_channel, critical_alarm, only_on_change, max_runs_per_day, token_budget,
	stale_after_hours, stale_policy, active_hours_start, active_hours_end,
	active_days, calendar_conflict_policy, snoozed_until,
	compiled_spec_json, rules_json, last_snapshot_json, next_run_at,
	archetype, schedule_mode, interval_minutes, cron_expr, event_source,
	event_filter_json, condition_type, target_value, target_url,
	habit_target, habit_progress_today, habit_progress_date, legacy_trigger_id,
	updated_at`

func scanRoutine2(sc interface{ Scan(...any) error }) (*Routine2, error) {
	var rt Routine2
	var skillID, winStart, winEnd, snoozed, nextRun sql.NullString
	var enabled, alarm, onlyChange int
	var specJSON, rulesJSON, snapJSON, filterJSON string
	err := sc.Scan(
		&rt.ID, &rt.UserID, &skillID, &rt.Title, &rt.Category, &enabled, &rt.GoalText, &rt.ScheduleLabel,
		&rt.DeliveryChannel, &alarm, &onlyChange, &rt.MaxRunsPerDay, &rt.TokenBudget,
		&rt.StaleAfterHours, &rt.StalePolicy, &winStart, &winEnd,
		&rt.ActiveDays, &rt.CalendarConflictPolicy, &snoozed,
		&specJSON, &rulesJSON, &snapJSON, &nextRun,
		&rt.Archetype, &rt.ScheduleMode, &rt.IntervalMinutes, &rt.CronExpr, &rt.EventSource,
		&filterJSON, &rt.ConditionType, &rt.TargetValue, &rt.TargetURL,
		&rt.HabitTarget, &rt.HabitProgressToday, &rt.HabitProgressDate, &rt.LegacyTriggerID,
		&rt.UpdatedAt,
	)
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
	_ = json.Unmarshal([]byte(filterJSON), &rt.EventFilter)
	if rt.CompiledSpec == nil {
		rt.CompiledSpec = map[string]any{}
	}
	if rt.Rules == nil {
		rt.Rules = []string{}
	}
	if rt.LastSnapshot == nil {
		rt.LastSnapshot = map[string]any{}
	}
	if rt.EventFilter == nil {
		rt.EventFilter = map[string]any{}
	}
	return &rt, nil
}

// GetRoutine busca uma rotina v2 por ID e userID.
func (r *Routines2Repo) GetRoutine(ctx context.Context, userID, id string) (*Routine2, error) {
	row := r.db.QueryRowContext(ctx, `SELECT `+routine2SelectCols+` FROM routines WHERE id = ? AND user_id = ? LIMIT 1`, id, userID)
	rt, err := scanRoutine2(row)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	return rt, err
}

// DeleteRoutine remove uma rotina da tabela unificada `routines` pertencente ao usuário.
func (r *Routines2Repo) DeleteRoutine(ctx context.Context, userID, id string) error {
	if r == nil || r.db == nil || id == "" {
		return nil
	}
	return r.execWrite(ctx, func() error {
		_, err := r.db.ExecContext(ctx, `DELETE FROM routines WHERE id = ? AND user_id = ?`, id, userID)
		return err
	})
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
