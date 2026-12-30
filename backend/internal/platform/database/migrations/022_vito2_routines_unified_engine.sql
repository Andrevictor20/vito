-- 022_vito2_routines_unified_engine.sql
-- Onda 2 (Lote 2A) do Plano 12: Motor Unificado de Rotinas (habits, monitors, agent_routine).

ALTER TABLE routines ADD COLUMN archetype TEXT NOT NULL DEFAULT 'agent_routine';
ALTER TABLE routines ADD COLUMN schedule_mode TEXT NOT NULL DEFAULT 'daily';
ALTER TABLE routines ADD COLUMN interval_minutes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE routines ADD COLUMN cron_expr TEXT NOT NULL DEFAULT '';
ALTER TABLE routines ADD COLUMN event_source TEXT NOT NULL DEFAULT '';
ALTER TABLE routines ADD COLUMN event_filter_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE routines ADD COLUMN condition_type TEXT NOT NULL DEFAULT 'always';
ALTER TABLE routines ADD COLUMN target_value TEXT NOT NULL DEFAULT '';
ALTER TABLE routines ADD COLUMN target_url TEXT NOT NULL DEFAULT '';
ALTER TABLE routines ADD COLUMN habit_target INTEGER NOT NULL DEFAULT 0;
ALTER TABLE routines ADD COLUMN habit_progress_today INTEGER NOT NULL DEFAULT 0;
ALTER TABLE routines ADD COLUMN habit_progress_date TEXT NOT NULL DEFAULT '';
ALTER TABLE routines ADD COLUMN legacy_trigger_id TEXT NOT NULL DEFAULT '';

ALTER TABLE routine_runs ADD COLUMN status TEXT NOT NULL DEFAULT 'completed';
ALTER TABLE routine_runs ADD COLUMN checkpoint_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE routine_runs ADD COLUMN proof_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE routine_runs ADD COLUMN tools_used_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE routine_runs ADD COLUMN tokens_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE routine_runs ADD COLUMN tokens_out INTEGER NOT NULL DEFAULT 0;
ALTER TABLE routine_runs ADD COLUMN model_used TEXT NOT NULL DEFAULT '';

ALTER TABLE routine_skills ADD COLUMN when_to_use TEXT NOT NULL DEFAULT '';
ALTER TABLE routine_skills ADD COLUMN threshold_rule TEXT NOT NULL DEFAULT '';
ALTER TABLE routine_skills ADD COLUMN exceptions_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE routine_skills ADD COLUMN proof_contract TEXT NOT NULL DEFAULT '';
ALTER TABLE routine_skills ADD COLUMN required_tools_json TEXT NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS routine_run_steps (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES routine_runs(id) ON DELETE CASCADE,
  step_index INTEGER NOT NULL,
  node_name TEXT NOT NULL,
  status TEXT NOT NULL,
  tool_name TEXT NOT NULL DEFAULT '',
  input_json TEXT NOT NULL DEFAULT '{}',
  output_json TEXT NOT NULL DEFAULT '{}',
  error_text TEXT NOT NULL DEFAULT '',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_routine_run_steps_run ON routine_run_steps(run_id, step_index);

CREATE TABLE IF NOT EXISTS routine_trigger_subscriptions (
  id TEXT PRIMARY KEY,
  routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  external_trigger_id TEXT NOT NULL DEFAULT '',
  slug TEXT NOT NULL,
  filter_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_routine_subs_event ON routine_trigger_subscriptions(user_id, provider, status);

CREATE INDEX IF NOT EXISTS idx_routines_event_dispatch ON routines(user_id, schedule_mode, event_source, enabled);
CREATE INDEX IF NOT EXISTS idx_routines_due ON routines(enabled, next_run_at);

-- Backfill idempotente de triggers legados para routines
INSERT OR IGNORE INTO routines (
  id, user_id, title, category, enabled, goal_text, schedule_label,
  delivery_channel, only_on_change, active_days,
  archetype, schedule_mode, condition_type, target_value,
  next_run_at, legacy_trigger_id, rules_json, compiled_spec_json,
  last_snapshot_json, updated_at
)
SELECT
  t.id,
  t.user_id,
  t.title,
  COALESCE(NULLIF(t.category, ''), 'geral'),
  CASE WHEN t.status = 'active' THEN 1 ELSE 0 END,
  COALESCE(NULLIF(t.goal, ''), t.query, ''),
  COALESCE(NULLIF(t.scheduled_time, ''), NULLIF(t.frequency, ''), '08:30'),
  'app',
  COALESCE(t.quiet_only_on_change, 1),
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
  t.next_check_at,
  t.id,
  COALESCE(NULLIF(t.rules_json, ''), '[]'),
  json_object('migrated_from_trigger', t.id),
  '{}',
  COALESCE(t.updated_at, datetime('now'))
FROM triggers t;
