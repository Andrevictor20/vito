package vault

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

var (
	ErrAccountNotFound   = errors.New("conta de integração não encontrada")
	ErrMCPServerNotFound = errors.New("servidor MCP não encontrado")
)

// VaultRepository persiste contas de integração e servidores MCP no SQLite via DefaultWriterQueue.
type VaultRepository struct {
	db *sql.DB
}

// NewVaultRepository cria o repositório sobre *sql.DB.
func NewVaultRepository(db *sql.DB) *VaultRepository {
	return &VaultRepository{db: db}
}

// UpsertAccount cria ou atualiza uma conta de integração cifrada para o usuário.
func (r *VaultRepository) UpsertAccount(ctx context.Context, rec *AccountRecord) error {
	metaJSON := rec.MetadataJSON
	if metaJSON == "" {
		if len(rec.Metadata) > 0 {
			b, _ := json.Marshal(rec.Metadata)
			metaJSON = string(b)
		} else {
			metaJSON = "{}"
		}
	}
	now := time.Now().UTC()
	if rec.CreatedAt.IsZero() {
		rec.CreatedAt = now
	}
	rec.UpdatedAt = now
	if rec.HealthStatus == "" {
		rec.HealthStatus = "active"
	}
	if rec.Label == "" {
		rec.Label = "Padrão"
	}

	activeInt := 0
	if rec.IsActive {
		activeInt = 1
	}

	return database.ExecuteQueuedWrite(ctx, func() error {
		var existingID string
		err := r.db.QueryRowContext(ctx,
			`SELECT id FROM integration_accounts WHERE user_id = ? AND provider_key = ? AND label = ? LIMIT 1`,
			rec.UserID, rec.ProviderKey, rec.Label,
		).Scan(&existingID)
		if err == nil && existingID != "" {
			rec.ID = existingID
			_, err = r.db.ExecContext(ctx, `
				UPDATE integration_accounts
				SET auth_method = ?, credentials_enc = ?, metadata_json = ?, expires_at = ?,
				    health_status = ?, is_active = ?, updated_at = ?
				WHERE id = ? AND user_id = ?`,
				string(rec.AuthMethod), rec.CredentialsEnc, metaJSON, rec.ExpiresAt,
				rec.HealthStatus, activeInt, rec.UpdatedAt, rec.ID, rec.UserID,
			)
			return err
		}
		_, err = r.db.ExecContext(ctx, `
			INSERT INTO integration_accounts (
				id, user_id, provider_key, auth_method, label, credentials_enc,
				metadata_json, expires_at, health_status, last_checked_at, is_active, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			rec.ID, rec.UserID, rec.ProviderKey, string(rec.AuthMethod), rec.Label, rec.CredentialsEnc,
			metaJSON, rec.ExpiresAt, rec.HealthStatus, rec.LastCheckedAt, activeInt, rec.CreatedAt, rec.UpdatedAt,
		)
		return err
	})
}

// GetAccountByID busca uma conta garantindo isolamento por userID.
func (r *VaultRepository) GetAccountByID(ctx context.Context, id, userID string) (*AccountRecord, error) {
	row := r.db.QueryRowContext(ctx, `
		SELECT id, user_id, provider_key, auth_method, label, credentials_enc,
		       metadata_json, expires_at, health_status, last_checked_at, is_active, created_at, updated_at
		FROM integration_accounts
		WHERE id = ? AND user_id = ?`, id, userID)
	return scanAccount(row)
}

// GetActiveAccountByProvider busca a conta ativa mais recente do usuário para um provedor.
func (r *VaultRepository) GetActiveAccountByProvider(ctx context.Context, userID, providerKey string) (*AccountRecord, error) {
	row := r.db.QueryRowContext(ctx, `
		SELECT id, user_id, provider_key, auth_method, label, credentials_enc,
		       metadata_json, expires_at, health_status, last_checked_at, is_active, created_at, updated_at
		FROM integration_accounts
		WHERE user_id = ? AND provider_key = ? AND is_active = 1
		ORDER BY updated_at DESC LIMIT 1`, userID, providerKey)
	return scanAccount(row)
}

// ListAccounts lista todas as contas ativas do usuário.
func (r *VaultRepository) ListAccounts(ctx context.Context, userID string) ([]AccountRecord, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, provider_key, auth_method, label, credentials_enc,
		       metadata_json, expires_at, health_status, last_checked_at, is_active, created_at, updated_at
		FROM integration_accounts
		WHERE user_id = ? AND is_active = 1
		ORDER BY updated_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []AccountRecord
	for rows.Next() {
		acc, err := scanAccount(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, *acc)
	}
	return list, rows.Err()
}

// ListActiveAccountsByProvider retorna todas as contas ativas de um provedor (uso interno de webhooks).
func (r *VaultRepository) ListActiveAccountsByProvider(ctx context.Context, providerKey string) ([]AccountRecord, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, provider_key, auth_method, label, credentials_enc,
		       metadata_json, expires_at, health_status, last_checked_at, is_active, created_at, updated_at
		FROM integration_accounts
		WHERE provider_key = ? AND is_active = 1
		ORDER BY updated_at DESC`, providerKey)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []AccountRecord
	for rows.Next() {
		acc, err := scanAccount(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, *acc)
	}
	return list, rows.Err()
}

// DeleteAccount remove uma conta garantindo isolamento por userID.
func (r *VaultRepository) DeleteAccount(ctx context.Context, id, userID string) error {
	affected, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return r.db.ExecContext(ctx, `DELETE FROM integration_accounts WHERE id = ? AND user_id = ?`, id, userID)
	})
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrAccountNotFound
	}
	return nil
}

// UpdateHealthStatus atualiza health_status e last_checked_at da conta.
func (r *VaultRepository) UpdateHealthStatus(ctx context.Context, id, userID, status string) error {
	now := time.Now().UTC()
	affected, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return r.db.ExecContext(ctx,
			`UPDATE integration_accounts SET health_status = ?, last_checked_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
			status, now, now, id, userID,
		)
	})
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrAccountNotFound
	}
	return nil
}

// UpsertMCPServer cria ou atualiza um servidor MCP remoto do usuário.
func (r *VaultRepository) UpsertMCPServer(ctx context.Context, rec *MCPServerRecord) error {
	now := time.Now().UTC()
	if rec.CreatedAt.IsZero() {
		rec.CreatedAt = now
	}
	rec.UpdatedAt = now
	if rec.CachedToolsJSON == "" {
		rec.CachedToolsJSON = "[]"
	}
	activeInt := 0
	if rec.IsActive {
		activeInt = 1
	}
	var accPtr any
	if rec.AccountID != "" {
		accPtr = rec.AccountID
	}

	return database.ExecuteQueuedWrite(ctx, func() error {
		_, err := r.db.ExecContext(ctx, `
			INSERT INTO user_mcp_servers (
				id, user_id, slug, display_name, url, account_id, cached_tools_json, is_active, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(user_id, slug) DO UPDATE SET
				display_name = excluded.display_name,
				url = excluded.url,
				account_id = excluded.account_id,
				cached_tools_json = excluded.cached_tools_json,
				is_active = excluded.is_active,
				updated_at = excluded.updated_at`,
			rec.ID, rec.UserID, rec.Slug, rec.DisplayName, rec.URL, accPtr,
			rec.CachedToolsJSON, activeInt, rec.CreatedAt, rec.UpdatedAt,
		)
		return err
	})
}

// ListMCPServers lista os servidores MCP ativos do usuário.
func (r *VaultRepository) ListMCPServers(ctx context.Context, userID string) ([]MCPServerRecord, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, slug, display_name, url, COALESCE(account_id, ''), cached_tools_json, is_active, created_at, updated_at
		FROM user_mcp_servers
		WHERE user_id = ? AND is_active = 1
		ORDER BY created_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []MCPServerRecord
	for rows.Next() {
		var s MCPServerRecord
		var activeInt int
		if err := rows.Scan(&s.ID, &s.UserID, &s.Slug, &s.DisplayName, &s.URL, &s.AccountID, &s.CachedToolsJSON, &activeInt, &s.CreatedAt, &s.UpdatedAt); err != nil {
			return nil, err
		}
		s.IsActive = activeInt == 1
		list = append(list, s)
	}
	return list, rows.Err()
}

// DeleteMCPServer remove um servidor MCP garantindo isolamento por userID.
func (r *VaultRepository) DeleteMCPServer(ctx context.Context, id, userID string) error {
	affected, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return r.db.ExecContext(ctx, `DELETE FROM user_mcp_servers WHERE id = ? AND user_id = ?`, id, userID)
	})
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrMCPServerNotFound
	}
	return nil
}

func scanAccount(scanner interface{ Scan(...any) error }) (*AccountRecord, error) {
	var a AccountRecord
	var authStr string
	var expiresAt sql.NullTime
	var lastChecked sql.NullTime
	var activeInt int
	err := scanner.Scan(
		&a.ID, &a.UserID, &a.ProviderKey, &authStr, &a.Label, &a.CredentialsEnc,
		&a.MetadataJSON, &expiresAt, &a.HealthStatus, &lastChecked, &activeInt, &a.CreatedAt, &a.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrAccountNotFound
		}
		return nil, fmt.Errorf("erro ao ler conta do cofre: %w", err)
	}
	a.AuthMethod = AuthMethod(authStr)
	a.IsActive = activeInt == 1
	if expiresAt.Valid {
		a.ExpiresAt = &expiresAt.Time
	}
	if lastChecked.Valid {
		a.LastCheckedAt = &lastChecked.Time
	}
	if a.MetadataJSON != "" {
		_ = json.Unmarshal([]byte(a.MetadataJSON), &a.Metadata)
	}
	return &a, nil
}
