package finance

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// RecordFinanceActionUndo registra uma mutação financeira em autonomous_action_log (migration 016)
// para habilitar o Toast Desfazer (10s) e o comando de voz "desfaz isso".
func RecordFinanceActionUndo(ctx context.Context, db *sql.DB, userID, actionType, title, summary string, beforeState, afterState map[string]any) (string, error) {
	if db == nil {
		return "", nil
	}
	id := "act_" + uuid.NewString()
	now := time.Now().UTC()
	expiresAt := now.Add(24 * time.Hour).Format(time.RFC3339)
	payloadJSON, _ := json.Marshal(map[string]any{
		"before": beforeState,
		"after":  afterState,
	})
	_, err := db.ExecContext(ctx, `
		INSERT INTO autonomous_action_log (
			id, user_id, action_type, title, summary, source_toolkit,
			undo_supported, undo_payload_json, undo_expires_at, created_at
		) VALUES (?, ?, ?, ?, ?, 'finance_v3', 1, ?, ?, ?)
	`, id, userID, actionType, title, summary, string(payloadJSON), expiresAt, now.Format(time.RFC3339))
	return id, err
}
