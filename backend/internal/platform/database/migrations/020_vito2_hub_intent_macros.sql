CREATE TABLE IF NOT EXISTS hub_intent_macros (
    user_id TEXT NOT NULL,
    toolkit_slug TEXT NOT NULL,
    intent_key TEXT NOT NULL,
    tool_slug TEXT NOT NULL,
    is_write INTEGER NOT NULL DEFAULT 0,
    sample_args_json TEXT NOT NULL DEFAULT '{}',
    success_count INTEGER NOT NULL DEFAULT 1,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, toolkit_slug, intent_key)
);

CREATE INDEX IF NOT EXISTS idx_hub_intent_macros_user_toolkit
    ON hub_intent_macros (user_id, toolkit_slug, updated_at DESC);
