-- Plano 4.5: ciclo de vida de notificações no Feed, e-mail de convidados em Spaces e diagnóstico de push em Rotinas.

ALTER TABLE feed_items ADD COLUMN read_at TEXT;
ALTER TABLE feed_items ADD COLUMN dismissed_at TEXT;
ALTER TABLE feed_items ADD COLUMN group_key TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_feed_user_active ON feed_items(user_id, dismissed_at, created_at DESC);

ALTER TABLE space_members ADD COLUMN guest_email TEXT;

ALTER TABLE triggers ADD COLUMN last_push_status TEXT NOT NULL DEFAULT '';
ALTER TABLE triggers ADD COLUMN last_push_detail TEXT NOT NULL DEFAULT '';
