-- Migration 005: Cofre unificado de integrações e servidores MCP remotos (Plano 08 - Bloco 0)

CREATE TABLE IF NOT EXISTS integration_accounts (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL,
    provider_key    TEXT NOT NULL,
    auth_method     TEXT NOT NULL,
    label           TEXT NOT NULL DEFAULT 'Padrão',
    credentials_enc TEXT NOT NULL,
    metadata_json   TEXT NOT NULL DEFAULT '{}',
    expires_at      DATETIME,
    health_status   TEXT NOT NULL DEFAULT 'active',
    last_checked_at DATETIME,
    is_active       INTEGER NOT NULL DEFAULT 1,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_integration_accounts_user_provider
    ON integration_accounts(user_id, provider_key, is_active);

CREATE TABLE IF NOT EXISTS user_mcp_servers (
    id                TEXT PRIMARY KEY,
    user_id           TEXT NOT NULL,
    slug              TEXT NOT NULL,
    display_name      TEXT NOT NULL,
    url               TEXT NOT NULL,
    account_id        TEXT,
    cached_tools_json TEXT NOT NULL DEFAULT '[]',
    is_active         INTEGER NOT NULL DEFAULT 1,
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, slug),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(account_id) REFERENCES integration_accounts(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_user_mcp_servers_user_active
    ON user_mcp_servers(user_id, is_active);
