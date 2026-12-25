package gworkspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/platform/crypto"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

const providerGoogleWorkspace = "google_workspace"

// ErrNotConnected indica que o usuário ainda não conectou o Google Docs/Sheets/Drive.
var ErrNotConnected = errors.New("Google Docs/Sheets/Drive não conectado")

// WorkspaceStatus representa o status de conexão do módulo Google Workspace.
type WorkspaceStatus struct {
	Connected bool   `json:"connected"`
	Email     string `json:"email,omitempty"`
}

type storedTokenPayload struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	ExpiresIn    int    `json:"expires_in"`
	ExpiresAt    int64  `json:"expires_at"`
}

// TokenProvider abstrai obtenção de access_token válido para o usuário.
type TokenProvider interface {
	GetAccessToken(ctx context.Context, userID string) (string, error)
}

// TokenStore persiste tokens OAuth do módulo Google Workspace em `calendar_integrations` (zero migration).
type TokenStore struct {
	db           *sql.DB
	encKey       string
	clientID     string
	clientSecret string
	tokenURL     string
	httpClient   *http.Client
}

// NewTokenStore cria o store de tokens criptografados para o Google Workspace.
func NewTokenStore(db *sql.DB, encKey, clientID, clientSecret string) *TokenStore {
	return &TokenStore{
		db:           db,
		encKey:       encKey,
		clientID:     clientID,
		clientSecret: clientSecret,
		tokenURL:     "https://oauth2.googleapis.com/token",
		httpClient:   httpx.ClientWithTimeout(12 * time.Second),
	}
}

// SaveWorkspaceTokens implementa service.WorkspaceTokenConnector, preservando refresh_token anterior quando omitido.
func (s *TokenStore) SaveWorkspaceTokens(ctx context.Context, userID, email, accessToken, refreshToken string, expiresIn int) error {
	if s.db == nil {
		return errors.New("banco de dados indisponível")
	}
	if strings.TrimSpace(userID) == "" {
		return errors.New("userID obrigatório")
	}

	if strings.TrimSpace(refreshToken) == "" {
		if existing, err := s.loadPayload(ctx, userID); err == nil && existing != nil && existing.RefreshToken != "" {
			refreshToken = existing.RefreshToken
		}
	}

	if expiresIn <= 0 {
		expiresIn = 3600
	}
	payload := storedTokenPayload{
		AccessToken:  accessToken,
		RefreshToken: refreshToken,
		ExpiresIn:    expiresIn,
		ExpiresAt:    time.Now().Unix() + int64(expiresIn) - 60,
	}
	raw, _ := json.Marshal(payload)
	enc := string(raw)
	if s.encKey != "" {
		if encrypted, err := crypto.Encrypt(string(raw), s.encKey); err == nil {
			enc = encrypted
		}
	}

	now := time.Now().UTC()
	query := `
		INSERT INTO calendar_integrations (
			id, user_id, provider, account_email, encrypted_credentials,
			calendar_id, calendar_name, status, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
		ON CONFLICT(user_id, provider, account_email) DO UPDATE SET
			encrypted_credentials = excluded.encrypted_credentials,
			status = 'active',
			updated_at = excluded.updated_at
	`
	return database.ExecuteQueuedWrite(ctx, func() error {
		_, err := s.db.ExecContext(ctx, query,
			uuid.NewString(), userID, providerGoogleWorkspace, email, enc,
			"workspace", "Google Docs, Sheets & Drive", now, now,
		)
		return err
	})
}

// GetStatus informa se o usuário conectou Google Docs/Sheets/Drive.
func (s *TokenStore) GetStatus(ctx context.Context, userID string) (*WorkspaceStatus, error) {
	if s.db == nil {
		return &WorkspaceStatus{Connected: false}, nil
	}
	var email, status string
	err := s.db.QueryRowContext(ctx, `
		SELECT account_email, status
		FROM calendar_integrations
		WHERE user_id = ? AND provider = ?
		LIMIT 1
	`, userID, providerGoogleWorkspace).Scan(&email, &status)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return &WorkspaceStatus{Connected: false}, nil
		}
		return nil, err
	}
	return &WorkspaceStatus{
		Connected: status == "active",
		Email:     email,
	}, nil
}

// Disconnect remove as credenciais do módulo Google Workspace do usuário.
func (s *TokenStore) Disconnect(ctx context.Context, userID string) error {
	if s.db == nil {
		return nil
	}
	return database.ExecuteQueuedWrite(ctx, func() error {
		_, err := s.db.ExecContext(ctx, `DELETE FROM calendar_integrations WHERE user_id = ? AND provider = ?`, userID, providerGoogleWorkspace)
		return err
	})
}

// GetAccessToken retorna um access_token válido, renovando via refresh_token se expirado.
func (s *TokenStore) GetAccessToken(ctx context.Context, userID string) (string, error) {
	p, err := s.loadPayload(ctx, userID)
	if err != nil {
		return "", err
	}
	if p.AccessToken != "" && (p.ExpiresAt == 0 || time.Now().Unix() < p.ExpiresAt) {
		return p.AccessToken, nil
	}
	if p.RefreshToken == "" || s.clientID == "" || s.clientSecret == "" {
		if p.AccessToken != "" {
			return p.AccessToken, nil
		}
		return "", ErrNotConnected
	}

	form := url.Values{}
	form.Set("client_id", s.clientID)
	form.Set("client_secret", s.clientSecret)
	form.Set("refresh_token", p.RefreshToken)
	form.Set("grant_type", "refresh_token")

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return "", fmt.Errorf("falha ao renovar token Google Workspace (%d): %s", resp.StatusCode, string(body))
	}

	var refreshed struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&refreshed); err != nil {
		return "", err
	}
	status, _ := s.GetStatus(ctx, userID)
	email := ""
	if status != nil {
		email = status.Email
	}
	_ = s.SaveWorkspaceTokens(ctx, userID, email, refreshed.AccessToken, p.RefreshToken, refreshed.ExpiresIn)
	return refreshed.AccessToken, nil
}

func (s *TokenStore) loadPayload(ctx context.Context, userID string) (*storedTokenPayload, error) {
	if s.db == nil {
		return nil, ErrNotConnected
	}
	var enc string
	err := s.db.QueryRowContext(ctx, `
		SELECT encrypted_credentials
		FROM calendar_integrations
		WHERE user_id = ? AND provider = ? AND status = 'active'
		LIMIT 1
	`, userID, providerGoogleWorkspace).Scan(&enc)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotConnected
		}
		return nil, err
	}

	raw := enc
	if s.encKey != "" {
		if dec, decErr := crypto.Decrypt(enc, s.encKey); decErr == nil {
			raw = dec
		}
	}
	var p storedTokenPayload
	if err := json.Unmarshal([]byte(raw), &p); err != nil {
		return nil, err
	}
	return &p, nil
}
