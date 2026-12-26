-- 014_vito2_collaborations_network_and_spaces.sql
-- Plano 04 do Vito 2.0 (numerada 014 porque 013 já pertence ao Plano 03):
-- Rede Vito (@handle), conexões assimétricas, negociações Vito <-> Vito e
-- espaços colaborativos em tempo real (com migração limpa de artifacts da 008).

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY,
  handle TEXT NOT NULL,
  handle_normalized TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  discoverable_by TEXT NOT NULL DEFAULT 'handle_only', -- "handle_only" | "contacts_hash" | "link_only"
  public_booking_enabled INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_profiles_handle ON user_profiles(handle_normalized);

CREATE TABLE IF NOT EXISTS vito_connections (
  id TEXT PRIMARY KEY,
  user_a TEXT NOT NULL,              -- invariante: user_a < user_b
  user_b TEXT NOT NULL,
  initiated_by TEXT NOT NULL,
  status TEXT NOT NULL,              -- "pending" | "accepted" | "declined" | "blocked"
  blocked_by TEXT,
  tier_a_to_b TEXT NOT NULL DEFAULT 'friend', -- "work" | "friend" | "inner_circle"
  tier_b_to_a TEXT NOT NULL DEFAULT 'friend',
  policy_a_json TEXT NOT NULL DEFAULT '{}',
  policy_b_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_a, user_b)
);
CREATE INDEX IF NOT EXISTS idx_vito_conn_user_a ON vito_connections(user_a, status);
CREATE INDEX IF NOT EXISTS idx_vito_conn_user_b ON vito_connections(user_b, status);

CREATE TABLE IF NOT EXISTS friend_invites (
  token_hash TEXT PRIMARY KEY,
  creator_user_id TEXT NOT NULL,
  default_tier TEXT NOT NULL DEFAULT 'friend',
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_friend_invites_creator ON friend_invites(creator_user_id);

CREATE TABLE IF NOT EXISTS agent_negotiations (
  id TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL REFERENCES vito_connections(id) ON DELETE CASCADE,
  initiator_user_id TEXT NOT NULL,
  responder_user_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  duration_min INTEGER NOT NULL,
  window_start TEXT NOT NULL,
  window_end TEXT NOT NULL,
  status TEXT NOT NULL,              -- "open" | "awaiting_approval" | "confirmed" | "declined" | "expired"
  round_count INTEGER NOT NULL DEFAULT 0,
  selected_slot_json TEXT,
  initiator_approved INTEGER NOT NULL DEFAULT 0,
  responder_approved INTEGER NOT NULL DEFAULT 0,
  transcript_json TEXT NOT NULL DEFAULT '[]',
  expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_neg_users ON agent_negotiations(initiator_user_id, responder_user_id, status);

CREATE TABLE IF NOT EXISTS spaces (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL,                -- "booking" | "poll" | "trip" | "goal" | "custom_artifact"
  title TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private', -- "private" | "link_guest" | "public"
  artifact_code TEXT,
  state_json TEXT NOT NULL DEFAULT '{}',
  state_version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_spaces_owner ON spaces(owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS space_members (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id TEXT,                      -- NULL para convidados web sem conta
  guest_name TEXT,
  guest_token_hash TEXT,
  role TEXT NOT NULL,                -- "owner" | "editor" | "voter" | "viewer"
  joined_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_space_members_space ON space_members(space_id);
CREATE INDEX IF NOT EXISTS idx_space_members_user ON space_members(user_id);

CREATE TABLE IF NOT EXISTS space_ops_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  actor_member_id TEXT NOT NULL,
  op_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_space_ops_space_ver ON space_ops_log(space_id, version);

-- Migração limpa dos artefatos legados (migration 008) para spaces (kind='custom_artifact').
INSERT OR IGNORE INTO spaces (id, slug, owner_id, kind, title, visibility, artifact_code, state_json, state_version, updated_at)
SELECT
  'art_' || id,
  share_token,
  user_id,
  'custom_artifact',
  title,
  CASE WHEN COALESCE(share_token, '') <> '' THEN 'link_guest' ELSE 'private' END,
  code,
  json_object('legacy_artifact_id', id, 'description', description, 'artifact_kind', kind, 'legacy_version', version),
  1,
  COALESCE(updated_at, CURRENT_TIMESTAMP)
FROM artifacts;

INSERT OR IGNORE INTO space_members (id, space_id, user_id, role, joined_at)
SELECT
  'sm_art_' || id,
  'art_' || id,
  user_id,
  'owner',
  COALESCE(created_at, CURRENT_TIMESTAMP)
FROM artifacts;
