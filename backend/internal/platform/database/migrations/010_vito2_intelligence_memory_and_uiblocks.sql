-- 010_vito2_intelligence_memory_and_uiblocks.sql
-- Fundação do Vito 2.0 (Plano 01):
-- roteamento multi-canal, entidades de workspace, cache de schemas,
-- lições de erro (cicatrização), receitas aprendidas (0 CGO),
-- protocolo único de UIBlocks e turnos resilientes com SSE Last-Event-ID.

CREATE TABLE IF NOT EXISTS user_routing_prefs (
  user_id TEXT NOT NULL,
  pref_type TEXT NOT NULL,           -- "category_default" | "lexicon" | "channel_style"
  key_name TEXT NOT NULL,
  target_value TEXT NOT NULL,
  confidence TEXT NOT NULL DEFAULT 'tentative', -- "tentative" | "confirmed"
  confirm_count INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, pref_type, key_name)
);

CREATE TABLE IF NOT EXISTS workspace_entities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  toolkit TEXT NOT NULL,
  entity_type TEXT NOT NULL,         -- "database" | "channel" | "board" | "calendar"
  external_id TEXT NOT NULL,
  human_name TEXT NOT NULL,
  schema_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, toolkit, entity_type, external_id)
);
CREATE INDEX IF NOT EXISTS idx_ws_entities_lookup ON workspace_entities(user_id, toolkit, entity_type);

CREATE TABLE IF NOT EXISTS tool_schema_cache (
  toolkit TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  schema_json TEXT NOT NULL,
  usage_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (toolkit, tool_name)
);

CREATE TABLE IF NOT EXISTS tool_lessons (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,               -- "global" | user_id
  toolkit TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  rule_text TEXT NOT NULL,
  example_json TEXT,
  hit_count INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tool_lessons_lookup ON tool_lessons(scope, toolkit);

CREATE TABLE IF NOT EXISTS learned_recipes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  trigger_phrases_json TEXT NOT NULL,
  steps_json TEXT NOT NULL,
  embedding_blob BLOB,               -- vetor float32/int8 (busca pura Go, 0 CGO)
  allow_prefetch INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ui_blocks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  block_type TEXT NOT NULL,
  routine_id TEXT,
  loop_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  resolved_via TEXT,
  data_json TEXT NOT NULL,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ui_blocks_user_status ON ui_blocks(user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS chat_turns (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running', -- "running" | "completed" | "failed" | "cancelled"
  last_event_seq INTEGER NOT NULL DEFAULT 0,
  events_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_turns_conv ON chat_turns(conversation_id, created_at DESC);
