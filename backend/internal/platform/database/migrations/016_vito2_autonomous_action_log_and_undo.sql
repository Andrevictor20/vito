-- 016_vito2_autonomous_action_log_and_undo.sql
-- Plano 05 do Vito 2.0:
-- Registro auditável de ações autônomas com suporte a desfazer idempotente (10s toast + histórico).
-- (As migrations 014 e 015 já foram reservadas para Colaborações e Plano 4.5.)

CREATE TABLE IF NOT EXISTS autonomous_action_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  action_type TEXT NOT NULL,         -- "event_created" | "task_archived" | "routine_updated" | "finance_rule_applied" | "loop_closed"
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  source_toolkit TEXT,
  source_routine_id TEXT,
  undo_supported INTEGER NOT NULL DEFAULT 0,
  undo_payload_json TEXT NOT NULL DEFAULT '{}',
  undo_expires_at TEXT,
  undone_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_autonomous_log_user ON autonomous_action_log(user_id, created_at DESC);
