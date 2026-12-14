package finance

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func (r *sqliteFinanceRepo) UpsertByokBackup(ctx context.Context, backup *domain.FinanceByokBackup) error {
	now := time.Now().UTC()
	backup.UpdatedAt = now
	if backup.KeyVersion <= 0 {
		backup.KeyVersion = 1
	}

	query := `
		INSERT INTO finance_byok_backup (user_id, ciphertext, nonce, key_version, updated_at)
		VALUES (?, ?, ?, ?, ?)
		ON CONFLICT(user_id) DO UPDATE SET
			ciphertext = excluded.ciphertext,
			nonce = excluded.nonce,
			key_version = excluded.key_version,
			updated_at = excluded.updated_at
	`
	return database.ExecuteQueuedWrite(ctx, func() error {
		_, err := r.db.ExecContext(ctx, query,
			backup.UserID, backup.Ciphertext, backup.Nonce, backup.KeyVersion, backup.UpdatedAt,
		)
		return err
	})
}

func (r *sqliteFinanceRepo) GetByokBackup(ctx context.Context, userID string) (*domain.FinanceByokBackup, error) {
	query := `
		SELECT user_id, ciphertext, nonce, key_version, updated_at
		FROM finance_byok_backup
		WHERE user_id = ?
	`
	var b domain.FinanceByokBackup
	err := r.db.QueryRowContext(ctx, query, userID).Scan(
		&b.UserID, &b.Ciphertext, &b.Nonce, &b.KeyVersion, &b.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, domain.ErrByokBackupNotFound
	}
	if err != nil {
		return nil, err
	}
	b.UpdatedAt = b.UpdatedAt.UTC()
	return &b, nil
}

func (r *sqliteFinanceRepo) DeleteByokBackup(ctx context.Context, userID string) error {
	return database.ExecuteQueuedWrite(ctx, func() error {
		_, err := r.db.ExecContext(ctx, `DELETE FROM finance_byok_backup WHERE user_id = ?`, userID)
		return err
	})
}

func generateWebhookSecret() (string, error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func parseWebhookTS(raw string) time.Time {
	s := strings.TrimSpace(raw)
	if s == "" {
		return time.Time{}
	}
	for _, layout := range []string{time.RFC3339Nano, time.RFC3339, "2006-01-02 15:04:05"} {
		if t, err := time.Parse(layout, s); err == nil {
			return t.UTC()
		}
	}
	return time.Time{}
}

func scanWebhookConfigRow(row interface{ Scan(dest ...any) error }) (*domain.FinanceWebhookConfig, error) {
	var cfg domain.FinanceWebhookConfig
	var enabledInt int
	var lastTriggered sql.NullString
	var updatedRaw string
	if err := row.Scan(&cfg.UserID, &cfg.WebhookSecret, &enabledInt, &cfg.PluggyWebhookID, &lastTriggered, &updatedRaw); err != nil {
		return nil, err
	}
	cfg.Enabled = enabledInt == 1
	if lastTriggered.Valid && strings.TrimSpace(lastTriggered.String) != "" {
		if t := parseWebhookTS(lastTriggered.String); !t.IsZero() {
			cfg.LastTriggeredAt = &t
		}
	}
	cfg.UpdatedAt = parseWebhookTS(updatedRaw)
	return &cfg, nil
}

func (r *sqliteFinanceRepo) getWebhookConfigByUser(ctx context.Context, userID string) (*domain.FinanceWebhookConfig, error) {
	row := r.db.QueryRowContext(ctx, `
		SELECT user_id, webhook_secret, enabled, pluggy_webhook_id, last_triggered_at, updated_at
		FROM finance_webhook_configs
		WHERE user_id = ?
	`, userID)
	return scanWebhookConfigRow(row)
}

func (r *sqliteFinanceRepo) GetOrCreateWebhookConfig(ctx context.Context, userID string) (*domain.FinanceWebhookConfig, error) {
	cfg, err := r.getWebhookConfigByUser(ctx, userID)
	if err == nil {
		return cfg, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	secret, err := generateWebhookSecret()
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if err := database.ExecuteQueuedWrite(ctx, func() error {
		_, execErr := r.db.ExecContext(ctx, `
			INSERT OR IGNORE INTO finance_webhook_configs (user_id, webhook_secret, enabled, pluggy_webhook_id, updated_at)
			VALUES (?, ?, 0, '', ?)
		`, userID, secret, now)
		return execErr
	}); err != nil {
		return nil, err
	}
	return r.getWebhookConfigByUser(ctx, userID)
}

func (r *sqliteFinanceRepo) UpdateWebhookConfig(ctx context.Context, userID string, enabled bool, pluggyWebhookID string) (*domain.FinanceWebhookConfig, error) {
	if _, err := r.GetOrCreateWebhookConfig(ctx, userID); err != nil {
		return nil, err
	}
	enabledInt := 0
	if enabled {
		enabledInt = 1
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if err := database.ExecuteQueuedWrite(ctx, func() error {
		_, execErr := r.db.ExecContext(ctx, `
			UPDATE finance_webhook_configs
			SET enabled = ?, pluggy_webhook_id = ?, updated_at = ?
			WHERE user_id = ?
		`, enabledInt, strings.TrimSpace(pluggyWebhookID), now, userID)
		return execErr
	}); err != nil {
		return nil, err
	}
	return r.getWebhookConfigByUser(ctx, userID)
}

func (r *sqliteFinanceRepo) RotateWebhookSecret(ctx context.Context, userID string) (*domain.FinanceWebhookConfig, error) {
	if _, err := r.GetOrCreateWebhookConfig(ctx, userID); err != nil {
		return nil, err
	}
	secret, err := generateWebhookSecret()
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if err := database.ExecuteQueuedWrite(ctx, func() error {
		_, execErr := r.db.ExecContext(ctx, `
			UPDATE finance_webhook_configs
			SET webhook_secret = ?, pluggy_webhook_id = '', updated_at = ?
			WHERE user_id = ?
		`, secret, now, userID)
		return execErr
	}); err != nil {
		return nil, err
	}
	return r.getWebhookConfigByUser(ctx, userID)
}

func (r *sqliteFinanceRepo) FindWebhookConfigBySecret(ctx context.Context, secret string) (*domain.FinanceWebhookConfig, error) {
	row := r.db.QueryRowContext(ctx, `
		SELECT user_id, webhook_secret, enabled, pluggy_webhook_id, last_triggered_at, updated_at
		FROM finance_webhook_configs
		WHERE webhook_secret = ? AND enabled = 1
	`, strings.TrimSpace(secret))
	cfg, err := scanWebhookConfigRow(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return cfg, nil
}

func (r *sqliteFinanceRepo) TouchWebhookTriggered(ctx context.Context, userID string, at time.Time) error {
	ts := at.UTC().Format(time.RFC3339Nano)
	return database.ExecuteQueuedWrite(ctx, func() error {
		_, err := r.db.ExecContext(ctx, `
			UPDATE finance_webhook_configs
			SET last_triggered_at = ?, updated_at = ?
			WHERE user_id = ?
		`, ts, ts, userID)
		return err
	})
}
