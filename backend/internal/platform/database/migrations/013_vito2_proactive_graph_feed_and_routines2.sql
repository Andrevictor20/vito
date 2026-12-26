-- 013_vito2_proactive_graph_feed_and_routines2.sql
-- Plano 03 do Vito 2.0:
-- Grafo leve (people, person_identities, matters, matter_links, open_loops),
-- Feed do Vito (feed_items, feed_preferences) e
-- Rotinas 2.0 (routine_skills, routines, routine_runs).

CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  aliases_json TEXT NOT NULL DEFAULT '[]',
  relationship TEXT,
  vip_score INTEGER NOT NULL DEFAULT 0,
  preferred_channel TEXT,
  tone_profile TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_people_user ON people(user_id);

CREATE TABLE IF NOT EXISTS person_identities (
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  channel TEXT NOT NULL,             -- "gmail" | "whatsapp" | "telegram" | "slack" | "vito"
  external_id TEXT NOT NULL,
  PRIMARY KEY (user_id, channel, external_id)
);

CREATE TABLE IF NOT EXISTS matters (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  summary TEXT,
  routine_id TEXT,
  last_activity_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_matters_user ON matters(user_id, status);

CREATE TABLE IF NOT EXISTS matter_links (
  id TEXT PRIMARY KEY,
  matter_id TEXT NOT NULL REFERENCES matters(id) ON DELETE CASCADE,
  toolkit TEXT NOT NULL,
  external_ref TEXT NOT NULL,
  label TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  UNIQUE(matter_id, toolkit, external_ref)
);

CREATE TABLE IF NOT EXISTS open_loops (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  matter_id TEXT REFERENCES matters(id) ON DELETE SET NULL,
  person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
  loop_type TEXT NOT NULL,           -- "reply_needed" | "bill_due" | "approval" | "waiting_on_other" | "price_watch"
  status TEXT NOT NULL DEFAULT 'open',
  source_toolkit TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  due_at TEXT,
  payload_json TEXT NOT NULL,
  resolved_by_event_id TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_loops_open_fp ON open_loops(user_id, status, fingerprint);
CREATE INDEX IF NOT EXISTS idx_loops_due ON open_loops(user_id, status, due_at);

CREATE TABLE IF NOT EXISTS feed_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,                -- "cross_app_action" | "radar_interest" | "loop_hygiene" | "collaboration_network" | "proactive_idea"
  icon_key TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT 'geral',
  title TEXT NOT NULL,
  body_markdown TEXT NOT NULL,
  source_links_json TEXT NOT NULL DEFAULT '[]',
  media_json TEXT NOT NULL DEFAULT '{}',
  action_label TEXT NOT NULL DEFAULT '',
  action_block_id TEXT REFERENCES ui_blocks(id) ON DELETE SET NULL,
  provenance_json TEXT NOT NULL,
  score INTEGER NOT NULL,
  feedback_state TEXT NOT NULL DEFAULT 'none', -- "none" | "liked" | "muted"
  snoozed_until TEXT,
  discussed_chat_id TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_feed_user_score ON feed_items(user_id, created_at DESC, score DESC);

CREATE TABLE IF NOT EXISTS feed_preferences (
  user_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  weight REAL NOT NULL DEFAULT 1.0,
  muted INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, topic)
);

CREATE TABLE IF NOT EXISTS routine_skills (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL,
  output_format TEXT NOT NULL DEFAULT 'summary',
  safety_rules_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_routine_skills_user ON routine_skills(user_id);

CREATE TABLE IF NOT EXISTS routines (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  skill_id TEXT REFERENCES routine_skills(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  goal_text TEXT NOT NULL,
  schedule_label TEXT NOT NULL,
  delivery_channel TEXT NOT NULL DEFAULT 'feed', -- "app" | "whatsapp" | "telegram" | "feed"
  critical_alarm INTEGER NOT NULL DEFAULT 0,
  only_on_change INTEGER NOT NULL DEFAULT 1,
  max_runs_per_day INTEGER NOT NULL DEFAULT 6,
  token_budget INTEGER NOT NULL DEFAULT 0,
  stale_after_hours INTEGER NOT NULL DEFAULT 12,
  stale_policy TEXT NOT NULL DEFAULT 'warn_and_retry', -- "warn_and_retry" | "silent_retry"
  active_hours_start TEXT,           -- ex.: "08:00" (null = sem restrição além do silêncio global)
  active_hours_end TEXT,             -- ex.: "22:00"
  active_days TEXT NOT NULL DEFAULT 'daily', -- "daily" | "weekdays" | "weekends" | CSV (ex.: "mon,wed,fri")
  calendar_conflict_policy TEXT NOT NULL DEFAULT 'defer_until_free', -- "defer_until_free" | "skip_if_busy" | "deliver_normally"
  snoozed_until TEXT,
  compiled_spec_json TEXT NOT NULL DEFAULT '{}',
  rules_json TEXT NOT NULL DEFAULT '[]',
  last_snapshot_json TEXT NOT NULL DEFAULT '{}',
  next_run_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_routines_user_enabled ON routines(user_id, enabled);

CREATE TABLE IF NOT EXISTS routine_runs (
  id TEXT PRIMARY KEY,
  routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL,             -- "no_change" | "alert_sent" | "approval_requested" | "baseline_created" | "stale_data" | "budget_capped" | "deferred_busy" | "skipped_window" | "failed"
  summary TEXT NOT NULL,
  diff_json TEXT NOT NULL DEFAULT '{}',
  duration_ms INTEGER,
  ran_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_routine_runs_lookup ON routine_runs(routine_id, ran_at DESC);
