-- Migration 006: Cache L2 e cota diária do Google Maps (Plano 08/09 - Bloco 3)

CREATE TABLE IF NOT EXISTS maps_commute_cache (
    cache_key       TEXT PRIMARY KEY,
    origin_key      TEXT NOT NULL,
    dest_key        TEXT NOT NULL,
    duration_sec    INTEGER NOT NULL,
    distance_meters INTEGER NOT NULL,
    summary         TEXT NOT NULL DEFAULT '',
    expires_at      DATETIME NOT NULL,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_maps_commute_cache_expires
    ON maps_commute_cache(expires_at);

CREATE TABLE IF NOT EXISTS maps_daily_quota (
    quota_date    TEXT PRIMARY KEY,
    request_count INTEGER NOT NULL DEFAULT 0,
    updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
