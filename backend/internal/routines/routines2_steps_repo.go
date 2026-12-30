package routines

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// RoutineRunStep registra cada passo/nó executado dentro de um RoutineRun.
type RoutineRunStep struct {
	ID         string         `json:"id"`
	RunID      string         `json:"run_id"`
	StepIndex  int            `json:"step_index"`
	NodeName   string         `json:"node_name"`
	Status     string         `json:"status"`
	ToolName   string         `json:"tool_name,omitempty"`
	Input      map[string]any `json:"input,omitempty"`
	Output     map[string]any `json:"output,omitempty"`
	ErrorText  string         `json:"error_text,omitempty"`
	DurationMS int64          `json:"duration_ms"`
	CreatedAt  string         `json:"created_at"`
}

// RoutineTriggerSubscription vincula uma rotina orientada a evento a um trigger externo.
type RoutineTriggerSubscription struct {
	ID                string         `json:"id"`
	RoutineID         string         `json:"routine_id"`
	UserID            string         `json:"user_id"`
	Provider          string         `json:"provider"`
	ExternalTriggerID string         `json:"external_trigger_id,omitempty"`
	Slug              string         `json:"slug"`
	Filter            map[string]any `json:"filter,omitempty"`
	Status            string         `json:"status"`
	CreatedAt         string         `json:"created_at"`
}

// ListRoutinesByUser lista todas as rotinas unificadas do usuário.
func (r *Routines2Repo) ListRoutinesByUser(ctx context.Context, userID string) ([]Routine2, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT `+routine2SelectCols+` FROM routines WHERE user_id = ? ORDER BY updated_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Routine2{}
	for rows.Next() {
		rt, err := scanRoutine2(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *rt)
	}
	return out, rows.Err()
}

// ListDueRoutines lista rotinas ativas cujo next_run_at já venceu até now.
func (r *Routines2Repo) ListDueRoutines(ctx context.Context, now time.Time) ([]Routine2, error) {
	cutoff := now.UTC().Format(time.RFC3339)
	rows, err := r.db.QueryContext(ctx, `
		SELECT `+routine2SelectCols+` FROM routines
		WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at != '' AND next_run_at <= ?
		ORDER BY next_run_at ASC
	`, cutoff)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Routine2{}
	for rows.Next() {
		rt, err := scanRoutine2(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *rt)
	}
	return out, rows.Err()
}

// ListEventRoutines lista rotinas orientadas a evento ativas para um event_source.
func (r *Routines2Repo) ListEventRoutines(ctx context.Context, userID, eventSource string) ([]Routine2, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT `+routine2SelectCols+` FROM routines
		WHERE user_id = ? AND schedule_mode = 'event' AND event_source = ? AND enabled = 1
		ORDER BY updated_at DESC
	`, userID, eventSource)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Routine2{}
	for rows.Next() {
		rt, err := scanRoutine2(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *rt)
	}
	return out, rows.Err()
}

// RecordRun salva um registro de execução em routine_runs.
func (r *Routines2Repo) RecordRun(ctx context.Context, run RoutineRun) (*RoutineRun, error) {
	if run.ID == "" {
		run.ID = uuid.New().String()
	}
	if run.Diff == nil {
		run.Diff = map[string]any{}
	}
	if run.Status == "" {
		run.Status = "completed"
	}
	if run.Checkpoint == nil {
		run.Checkpoint = map[string]any{}
	}
	if run.Proof == nil {
		run.Proof = map[string]any{}
	}
	if run.ToolsUsed == nil {
		run.ToolsUsed = []string{}
	}
	if run.RanAt == "" {
		run.RanAt = time.Now().UTC().Format(time.RFC3339)
	}
	diffJSON, _ := json.Marshal(run.Diff)
	cpJSON, _ := json.Marshal(run.Checkpoint)
	proofJSON, _ := json.Marshal(run.Proof)
	toolsJSON, _ := json.Marshal(run.ToolsUsed)
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO routine_runs (
				id, routine_id, outcome, summary, diff_json, duration_ms,
				status, checkpoint_json, proof_json, tools_used_json, tokens_in, tokens_out, model_used, ran_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`, run.ID, run.RoutineID, run.Outcome, run.Summary, string(diffJSON), run.DurationMS,
			run.Status, string(cpJSON), string(proofJSON), string(toolsJSON), run.TokensIn, run.TokensOut, run.ModelUsed, run.RanAt)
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
		SELECT id, routine_id, outcome, summary, diff_json, duration_ms,
		       status, checkpoint_json, proof_json, tools_used_json, tokens_in, tokens_out, model_used, ran_at
		FROM routine_runs WHERE routine_id = ? ORDER BY ran_at DESC LIMIT ?
	`, routineID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []RoutineRun{}
	for rows.Next() {
		var run RoutineRun
		var diffJSON, cpJSON, proofJSON, toolsJSON string
		var dur sql.NullInt64
		if err := rows.Scan(
			&run.ID, &run.RoutineID, &run.Outcome, &run.Summary, &diffJSON, &dur,
			&run.Status, &cpJSON, &proofJSON, &toolsJSON, &run.TokensIn, &run.TokensOut, &run.ModelUsed, &run.RanAt,
		); err != nil {
			return nil, err
		}
		run.DurationMS = dur.Int64
		_ = json.Unmarshal([]byte(diffJSON), &run.Diff)
		_ = json.Unmarshal([]byte(cpJSON), &run.Checkpoint)
		_ = json.Unmarshal([]byte(proofJSON), &run.Proof)
		_ = json.Unmarshal([]byte(toolsJSON), &run.ToolsUsed)
		if run.Diff == nil {
			run.Diff = map[string]any{}
		}
		if run.Checkpoint == nil {
			run.Checkpoint = map[string]any{}
		}
		if run.Proof == nil {
			run.Proof = map[string]any{}
		}
		if run.ToolsUsed == nil {
			run.ToolsUsed = []string{}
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

// UpdateRunStatus atualiza status, resumo, prova, ferramentas e telemetria de tokens de um RoutineRun.
func (r *Routines2Repo) UpdateRunStatus(ctx context.Context, runID, status, summary string, proof map[string]any, toolsUsed []string, tokensIn, tokensOut int, modelUsed string) error {
	if proof == nil {
		proof = map[string]any{}
	}
	if toolsUsed == nil {
		toolsUsed = []string{}
	}
	proofJSON, _ := json.Marshal(proof)
	toolsJSON, _ := json.Marshal(toolsUsed)
	return r.execWrite(ctx, func() error {
		_, err := r.db.ExecContext(ctx, `
			UPDATE routine_runs
			SET status = ?, summary = ?, proof_json = ?, tools_used_json = ?,
			    tokens_in = ?, tokens_out = ?, model_used = ?
			WHERE id = ?
		`, status, summary, string(proofJSON), string(toolsJSON), tokensIn, tokensOut, modelUsed, runID)
		return err
	})
}

// RecordRunStep persiste um passo de execução em routine_run_steps.
func (r *Routines2Repo) RecordRunStep(ctx context.Context, step RoutineRunStep) (*RoutineRunStep, error) {
	if step.ID == "" {
		step.ID = uuid.New().String()
	}
	if step.Input == nil {
		step.Input = map[string]any{}
	}
	if step.Output == nil {
		step.Output = map[string]any{}
	}
	if step.CreatedAt == "" {
		step.CreatedAt = time.Now().UTC().Format(time.RFC3339)
	}
	inJSON, _ := json.Marshal(step.Input)
	outJSON, _ := json.Marshal(step.Output)
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO routine_run_steps (
				id, run_id, step_index, node_name, status, tool_name,
				input_json, output_json, error_text, duration_ms, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`, step.ID, step.RunID, step.StepIndex, step.NodeName, step.Status, step.ToolName,
			string(inJSON), string(outJSON), step.ErrorText, step.DurationMS, step.CreatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return &step, nil
}

// ListRunSteps retorna os passos de um RoutineRun ordenados por step_index.
func (r *Routines2Repo) ListRunSteps(ctx context.Context, runID string) ([]RoutineRunStep, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, run_id, step_index, node_name, status, tool_name,
		       input_json, output_json, error_text, duration_ms, created_at
		FROM routine_run_steps WHERE run_id = ? ORDER BY step_index ASC
	`, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []RoutineRunStep{}
	for rows.Next() {
		var s RoutineRunStep
		var inJSON, outJSON string
		if err := rows.Scan(
			&s.ID, &s.RunID, &s.StepIndex, &s.NodeName, &s.Status, &s.ToolName,
			&inJSON, &outJSON, &s.ErrorText, &s.DurationMS, &s.CreatedAt,
		); err != nil {
			return nil, err
		}
		_ = json.Unmarshal([]byte(inJSON), &s.Input)
		_ = json.Unmarshal([]byte(outJSON), &s.Output)
		if s.Input == nil {
			s.Input = map[string]any{}
		}
		if s.Output == nil {
			s.Output = map[string]any{}
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// UpsertTriggerSubscription cria ou atualiza uma assinatura de trigger externo.
func (r *Routines2Repo) UpsertTriggerSubscription(ctx context.Context, sub RoutineTriggerSubscription) (*RoutineTriggerSubscription, error) {
	if sub.ID == "" {
		sub.ID = uuid.New().String()
	}
	if sub.Filter == nil {
		sub.Filter = map[string]any{}
	}
	if sub.Status == "" {
		sub.Status = "active"
	}
	if sub.CreatedAt == "" {
		sub.CreatedAt = time.Now().UTC().Format(time.RFC3339)
	}
	filterJSON, _ := json.Marshal(sub.Filter)
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO routine_trigger_subscriptions (
				id, routine_id, user_id, provider, external_trigger_id, slug, filter_json, status, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				external_trigger_id = excluded.external_trigger_id,
				slug = excluded.slug,
				filter_json = excluded.filter_json,
				status = excluded.status
		`, sub.ID, sub.RoutineID, sub.UserID, sub.Provider, sub.ExternalTriggerID, sub.Slug, string(filterJSON), sub.Status, sub.CreatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return &sub, nil
}

// ListTriggerSubscriptions lista as assinaturas de trigger de uma rotina.
func (r *Routines2Repo) ListTriggerSubscriptions(ctx context.Context, routineID string) ([]RoutineTriggerSubscription, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, routine_id, user_id, provider, external_trigger_id, slug, filter_json, status, created_at
		FROM routine_trigger_subscriptions WHERE routine_id = ? ORDER BY created_at ASC
	`, routineID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []RoutineTriggerSubscription{}
	for rows.Next() {
		var s RoutineTriggerSubscription
		var filterJSON string
		if err := rows.Scan(&s.ID, &s.RoutineID, &s.UserID, &s.Provider, &s.ExternalTriggerID, &s.Slug, &filterJSON, &s.Status, &s.CreatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal([]byte(filterJSON), &s.Filter)
		if s.Filter == nil {
			s.Filter = map[string]any{}
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// DeleteTriggerSubscriptions remove todas as assinaturas de trigger de uma rotina.
func (r *Routines2Repo) DeleteTriggerSubscriptions(ctx context.Context, routineID string) error {
	return r.execWrite(ctx, func() error {
		_, err := r.db.ExecContext(ctx, `DELETE FROM routine_trigger_subscriptions WHERE routine_id = ?`, routineID)
		return err
	})
}

// IncrementHabitProgress atualiza o progresso diário de um hábito, resetando automaticamente na virada de dia BRT.
func (r *Routines2Repo) IncrementHabitProgress(ctx context.Context, userID, routineID string, delta int, todayDateBRT string) (*Routine2, error) {
	now := time.Now().UTC().Format(time.RFC3339)
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			UPDATE routines
			SET habit_progress_today = CASE
			        WHEN habit_progress_date != ? THEN MAX(0, ?)
			        ELSE MAX(0, habit_progress_today + ?)
			    END,
			    habit_progress_date = ?,
			    updated_at = ?
			WHERE id = ? AND user_id = ?
		`, todayDateBRT, delta, delta, todayDateBRT, now, routineID, userID)
		return e
	})
	if err != nil {
		return nil, err
	}
	return r.GetRoutine(ctx, userID, routineID)
}

// BackfillFromLegacyTriggers executa backfill idempotente de triggers para routines.
func (r *Routines2Repo) BackfillFromLegacyTriggers(ctx context.Context) (int64, error) {
	var affected int64
	err := r.execWrite(ctx, func() error {
		res, e := r.db.ExecContext(ctx, `
			INSERT OR IGNORE INTO routines (
				id, user_id, title, category, enabled, goal_text, schedule_label,
				delivery_channel, only_on_change, active_days,
				archetype, schedule_mode, condition_type, target_value,
				next_run_at, legacy_trigger_id, rules_json, compiled_spec_json,
				last_snapshot_json, updated_at
			)
			SELECT
				t.id, t.user_id, t.title, COALESCE(NULLIF(t.category, ''), 'geral'),
				CASE WHEN t.status = 'active' THEN 1 ELSE 0 END,
				COALESCE(NULLIF(t.goal, ''), t.query, ''),
				COALESCE(NULLIF(t.scheduled_time, ''), NULLIF(t.frequency, ''), '08:30'),
				'app', COALESCE(t.quiet_only_on_change, 1),
				CASE
					WHEN UPPER(COALESCE(t.days_of_week, '')) = 'WEEKDAYS' THEN 'weekdays'
					WHEN UPPER(COALESCE(t.days_of_week, '')) = 'WEEKENDS' THEN 'weekends'
					ELSE 'daily'
				END,
				CASE
					WHEN lower(t.title || ' ' || COALESCE(t.goal, '') || ' ' || COALESCE(t.query, '')) LIKE '%água%'
					  OR lower(t.title || ' ' || COALESCE(t.goal, '') || ' ' || COALESCE(t.query, '')) LIKE '%agua%'
					  OR lower(t.title || ' ' || COALESCE(t.goal, '') || ' ' || COALESCE(t.query, '')) LIKE '%hidrata%'
					  OR lower(t.title || ' ' || COALESCE(t.goal, '') || ' ' || COALESCE(t.query, '')) LIKE '%copo%'
					  OR ((lower(COALESCE(t.frequency, '')) LIKE '%min%' OR lower(COALESCE(t.frequency, '')) LIKE '%hourly%')
					      AND (lower(COALESCE(t.condition_type, '')) LIKE '%remind%' OR lower(COALESCE(t.title, '')) LIKE '%lembrete%'))
					THEN 'habit'
					WHEN lower(COALESCE(t.condition_type, '')) IN ('price_above', 'price_below', 'change_detected')
					  OR lower(COALESCE(t.category, '')) IN ('compras', 'viagens', 'concursos', 'noticias', 'notícias')
					THEN 'monitor'
					ELSE 'agent_routine'
				END,
				CASE
					WHEN lower(COALESCE(t.frequency, '')) LIKE '%min%' OR lower(COALESCE(t.frequency, '')) LIKE '%hourly%' THEN 'interval'
					ELSE 'daily'
				END,
				COALESCE(NULLIF(t.condition_type, ''), 'always'),
				COALESCE(t.target_value, ''),
				t.next_check_at, t.id, COALESCE(NULLIF(t.rules_json, ''), '[]'),
				json_object('migrated_from_trigger', t.id), '{}',
				COALESCE(t.updated_at, datetime('now'))
			FROM triggers t
		`)
		if e != nil {
			return e
		}
		affected, _ = res.RowsAffected()
		return nil
	})
	return affected, err
}
