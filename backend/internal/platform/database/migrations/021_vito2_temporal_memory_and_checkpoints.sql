CREATE TABLE IF NOT EXISTS background_task_checkpoints (
    task_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    step_index INTEGER NOT NULL,
    status TEXT NOT NULL,
    state_json TEXT NOT NULL DEFAULT '{}',
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (task_id, step_index)
);
CREATE INDEX IF NOT EXISTS idx_bg_task_checkpoints_user_status
    ON background_task_checkpoints (user_id, status, updated_at DESC);
