package mcpserver

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

const (
	AccessTokenTTL  = time.Hour
	RefreshTokenTTL = 30 * 24 * time.Hour
	AuthCodeTTL     = 5 * time.Minute
)

var (
	ErrInvalidGrant    = errors.New("invalid_grant")
	ErrInvalidClient   = errors.New("invalid_client")
	ErrTokenRevoked    = errors.New("token_revoked")
	ErrTokenReuse      = errors.New("refresh_token_reuse_detected")
	ErrInvalidRedirect = errors.New("invalid_redirect_uri")
)

// AllScopes lista todos os escopos oficiais do servidor MCP (Princípio do Menor Privilégio).
var AllScopes = []string{"chat", "inspect:ai", "read", "write:reversible", "confirm:explicit"}

// DefaultTestScopes são os escopos pré-selecionados na tela de consentimento.
var DefaultTestScopes = []string{"chat", "inspect:ai", "read"}

// OAuthClient representa um cliente registrado via DCR (/oauth/register).
type OAuthClient struct {
	ClientID     string   `json:"client_id"`
	ClientName   string   `json:"client_name"`
	RedirectURIs []string `json:"redirect_uris"`
	GrantTypes   []string `json:"grant_types"`
	CreatedAt    string   `json:"created_at"`
}

// AuthTokenInfo carrega os metadados de sessão MCP validados pelo middleware.
type AuthTokenInfo struct {
	ID         string   `json:"id"`
	UserID     string   `json:"user_id"`
	ClientID   string   `json:"client_id"`
	ClientName string   `json:"client_name"`
	Scopes     []string `json:"scopes"`
	ExpiresAt  string   `json:"expires_at"`
}

// HasScope verifica se o token concede o escopo solicitado.
func (t *AuthTokenInfo) HasScope(scope string) bool {
	if t == nil {
		return false
	}
	for _, s := range t.Scopes {
		if s == scope {
			return true
		}
	}
	return false
}

// ConnectionSummary resume uma conexão OAuth ativa para exibição no app Mobile/Desktop.
type ConnectionSummary struct {
	ID         string   `json:"id"`
	ClientID   string   `json:"client_id"`
	ClientName string   `json:"client_name"`
	Prefix     string   `json:"token_prefix"`
	Scopes     []string `json:"scopes"`
	LastUsedAt string   `json:"last_used_at,omitempty"`
	CreatedAt  string   `json:"created_at"`
	ExpiresAt  string   `json:"expires_at"`
}

// TokenPair representa o par access/refresh retornado em /oauth/token.
type TokenPair struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int    `json:"expires_in"`
	Scope        string `json:"scope"`
}

// OAuthStore persiste clientes, códigos PKCE e tokens (exclusivamente em SHA-256 hex).
type OAuthStore struct {
	readDB  *sql.DB
	writeDB *sql.DB
	nowFn   func() time.Time
	rlMu    sync.Mutex
	rlHits  map[string][]time.Time
}

// NewOAuthStore instancia o store OAuth 2.1 + PKCE sobre SQLite.
func NewOAuthStore(readDB, writeDB *sql.DB) *OAuthStore {
	if readDB == nil {
		readDB = writeDB
	}
	return &OAuthStore{
		readDB:  readDB,
		writeDB: writeDB,
		nowFn:   time.Now,
		rlHits:  make(map[string][]time.Time),
	}
}

func (s *OAuthStore) AllowRateLimit(key string, maxPerMin int) bool {
	if maxPerMin <= 0 {
		return true
	}
	now := s.nowFn()
	cutoff := now.Add(-time.Minute)
	s.rlMu.Lock()
	defer s.rlMu.Unlock()
	hits := s.rlHits[key]
	kept := hits[:0]
	for _, ts := range hits {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= maxPerMin {
		s.rlHits[key] = kept
		return false
	}
	kept = append(kept, now)
	s.rlHits[key] = kept
	return true
}

func HashSecret(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func RandomToken(prefix string) (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return prefix + base64.RawURLEncoding.EncodeToString(b), nil
}

// VerifyPKCES256 valida code_verifier contra code_challenge (S256 obrigatório).
func VerifyPKCES256(verifier, challenge, method string) bool {
	if method != "S256" || strings.TrimSpace(verifier) == "" || strings.TrimSpace(challenge) == "" {
		return false
	}
	sum := sha256.Sum256([]byte(verifier))
	computed := base64.RawURLEncoding.EncodeToString(sum[:])
	return subtle.ConstantTimeCompare([]byte(computed), []byte(challenge)) == 1
}

// SanitizeScopes filtra escopos solicitados contra AllScopes.
func SanitizeScopes(requested []string) []string {
	allowed := make(map[string]bool, len(AllScopes))
	for _, sc := range AllScopes {
		allowed[sc] = true
	}
	seen := map[string]bool{}
	var out []string
	for _, sc := range requested {
		sc = strings.TrimSpace(sc)
		if allowed[sc] && !seen[sc] {
			seen[sc] = true
			out = append(out, sc)
		}
	}
	if len(out) == 0 {
		out = append(out, DefaultTestScopes...)
	}
	return out
}

func (s *OAuthStore) RegisterClient(name string, redirectURIs, grantTypes []string) (*OAuthClient, error) {
	if len(redirectURIs) == 0 {
		return nil, ErrInvalidRedirect
	}
	for _, u := range redirectURIs {
		if !isAllowedRedirectURI(u) {
			return nil, fmt.Errorf("%w: %s", ErrInvalidRedirect, u)
		}
	}
	if strings.TrimSpace(name) == "" {
		name = "MCP Client"
	}
	if len(grantTypes) == 0 {
		grantTypes = []string{"authorization_code", "refresh_token"}
	}
	clientID := "vito_mcp_" + uuid.NewString()[:12]
	nowStr := s.nowFn().UTC().Format(time.RFC3339)
	urisJSON, _ := json.Marshal(redirectURIs)
	grantsJSON, _ := json.Marshal(grantTypes)
	_, err := s.writeDB.Exec(`
		INSERT INTO mcp_oauth_clients (client_id, client_name, redirect_uris_json, grant_types_json, created_at)
		VALUES (?, ?, ?, ?, ?)`,
		clientID, strings.TrimSpace(name), string(urisJSON), string(grantsJSON), nowStr,
	)
	if err != nil {
		return nil, err
	}
	return &OAuthClient{
		ClientID:     clientID,
		ClientName:   strings.TrimSpace(name),
		RedirectURIs: redirectURIs,
		GrantTypes:   grantTypes,
		CreatedAt:    nowStr,
	}, nil
}

func (s *OAuthStore) GetClient(clientID string) (*OAuthClient, error) {
	var c OAuthClient
	var urisJSON, grantsJSON string
	err := s.readDB.QueryRow(`
		SELECT client_id, client_name, redirect_uris_json, grant_types_json, created_at
		FROM mcp_oauth_clients WHERE client_id = ?`, clientID,
	).Scan(&c.ClientID, &c.ClientName, &urisJSON, &grantsJSON, &c.CreatedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrInvalidClient
		}
		return nil, err
	}
	_ = json.Unmarshal([]byte(urisJSON), &c.RedirectURIs)
	_ = json.Unmarshal([]byte(grantsJSON), &c.GrantTypes)
	return &c, nil
}

func (s *OAuthStore) CreateAuthCode(clientID, userID, redirectURI string, scopes []string, challenge, method string) (string, error) {
	if method != "S256" || strings.TrimSpace(challenge) == "" {
		return "", ErrInvalidGrant
	}
	rawCode, err := RandomToken("vcode_")
	if err != nil {
		return "", err
	}
	now := s.nowFn().UTC()
	scopesJSON, _ := json.Marshal(SanitizeScopes(scopes))
	_, err = s.writeDB.Exec(`
		INSERT INTO mcp_oauth_codes (code_hash, client_id, user_id, redirect_uri, scopes_json, code_challenge, code_challenge_method, expires_at, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		HashSecret(rawCode), clientID, userID, redirectURI, string(scopesJSON), challenge, method,
		now.Add(AuthCodeTTL).Format(time.RFC3339), now.Format(time.RFC3339),
	)
	if err != nil {
		return "", err
	}
	return rawCode, nil
}

func (s *OAuthStore) ExchangeAuthCode(rawCode, clientID, redirectURI, verifier string) (*TokenPair, error) {
	codeHash := HashSecret(rawCode)
	var dbClientID, userID, dbRedirect, scopesJSON, challenge, method, expiresAt string
	var usedAt sql.NullString
	err := s.readDB.QueryRow(`
		SELECT client_id, user_id, redirect_uri, scopes_json, code_challenge, code_challenge_method, expires_at, used_at
		FROM mcp_oauth_codes WHERE code_hash = ?`, codeHash,
	).Scan(&dbClientID, &userID, &dbRedirect, &scopesJSON, &challenge, &method, &expiresAt, &usedAt)
	if err != nil || usedAt.Valid || dbClientID != clientID || dbRedirect != redirectURI {
		return nil, ErrInvalidGrant
	}
	exp, err := time.Parse(time.RFC3339, expiresAt)
	if err != nil || s.nowFn().UTC().After(exp) {
		return nil, ErrInvalidGrant
	}
	if !VerifyPKCES256(verifier, challenge, method) {
		return nil, ErrInvalidGrant
	}
	nowStr := s.nowFn().UTC().Format(time.RFC3339)
	res, err := s.writeDB.Exec(`UPDATE mcp_oauth_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL`, nowStr, codeHash)
	if err != nil {
		return nil, ErrInvalidGrant
	}
	if affected, _ := res.RowsAffected(); affected != 1 {
		return nil, ErrInvalidGrant
	}

	var scopes []string
	_ = json.Unmarshal([]byte(scopesJSON), &scopes)
	clientName := "MCP Client"
	if cl, cErr := s.GetClient(clientID); cErr == nil && cl != nil {
		clientName = cl.ClientName
	}
	return s.issueTokenPair(userID, clientID, clientName, scopes)
}

func (s *OAuthStore) issueTokenPair(userID, clientID, clientName string, scopes []string) (*TokenPair, error) {
	scopes = SanitizeScopes(scopes)
	accessRaw, err := RandomToken("vmcp_")
	if err != nil {
		return nil, err
	}
	refreshRaw, err := RandomToken("vref_")
	if err != nil {
		return nil, err
	}
	now := s.nowFn().UTC()
	nowStr := now.Format(time.RFC3339)
	accessID := uuid.NewString()
	prefix := accessRaw
	if len(prefix) > 12 {
		prefix = prefix[:12]
	}
	scopesJSON, _ := json.Marshal(scopes)
	_, err = s.writeDB.Exec(`
		INSERT INTO mcp_access_tokens (id, user_id, client_id, client_name, token_prefix, token_hash, scopes_json, expires_at, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		accessID, userID, clientID, clientName, prefix, HashSecret(accessRaw), string(scopesJSON),
		now.Add(AccessTokenTTL).Format(time.RFC3339), nowStr,
	)
	if err != nil {
		return nil, err
	}
	_, err = s.writeDB.Exec(`
		INSERT INTO mcp_oauth_refresh_tokens (token_hash, access_token_id, user_id, client_id, scopes_json, expires_at, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`,
		HashSecret(refreshRaw), accessID, userID, clientID, string(scopesJSON),
		now.Add(RefreshTokenTTL).Format(time.RFC3339), nowStr,
	)
	if err != nil {
		return nil, err
	}
	return &TokenPair{
		AccessToken:  accessRaw,
		RefreshToken: refreshRaw,
		TokenType:    "Bearer",
		ExpiresIn:    int(AccessTokenTTL.Seconds()),
		Scope:        strings.Join(scopes, " "),
	}, nil
}

// RotateRefreshToken rotaciona o refresh token e revoga toda a conexão em caso de reuso.
func (s *OAuthStore) RotateRefreshToken(rawRefresh, clientID string) (*TokenPair, error) {
	refHash := HashSecret(rawRefresh)
	var accessID, userID, dbClientID, scopesJSON, expiresAt string
	var revokedAt sql.NullString
	err := s.readDB.QueryRow(`
		SELECT access_token_id, user_id, client_id, scopes_json, expires_at, revoked_at
		FROM mcp_oauth_refresh_tokens WHERE token_hash = ?`, refHash,
	).Scan(&accessID, &userID, &dbClientID, &scopesJSON, &expiresAt, &revokedAt)
	if err != nil || dbClientID != clientID {
		return nil, ErrInvalidGrant
	}
	nowStr := s.nowFn().UTC().Format(time.RFC3339)
	if revokedAt.Valid {
		// Detecção de reuso: revoga imediatamente todos os tokens deste usuário/cliente.
		_, _ = s.writeDB.Exec(`UPDATE mcp_access_tokens SET revoked_at = ? WHERE user_id = ? AND client_id = ? AND revoked_at IS NULL`, nowStr, userID, dbClientID)
		_, _ = s.writeDB.Exec(`UPDATE mcp_oauth_refresh_tokens SET revoked_at = ? WHERE user_id = ? AND client_id = ? AND revoked_at IS NULL`, nowStr, userID, dbClientID)
		return nil, ErrTokenReuse
	}
	exp, err := time.Parse(time.RFC3339, expiresAt)
	if err != nil || s.nowFn().UTC().After(exp) {
		return nil, ErrInvalidGrant
	}
	// Revoga par anterior atomicamente antes de emitir novo par.
	_, _ = s.writeDB.Exec(`UPDATE mcp_oauth_refresh_tokens SET revoked_at = ? WHERE token_hash = ?`, nowStr, refHash)
	_, _ = s.writeDB.Exec(`UPDATE mcp_access_tokens SET revoked_at = ? WHERE id = ?`, nowStr, accessID)

	var scopes []string
	_ = json.Unmarshal([]byte(scopesJSON), &scopes)
	clientName := "MCP Client"
	if cl, cErr := s.GetClient(clientID); cErr == nil && cl != nil {
		clientName = cl.ClientName
	}
	return s.issueTokenPair(userID, clientID, clientName, scopes)
}

func (s *OAuthStore) ValidateAccessToken(rawToken string) (*AuthTokenInfo, error) {
	if strings.TrimSpace(rawToken) == "" {
		return nil, ErrTokenRevoked
	}
	tokenHash := HashSecret(rawToken)
	var info AuthTokenInfo
	var scopesJSON, expiresAt string
	var revokedAt sql.NullString
	err := s.readDB.QueryRow(`
		SELECT id, user_id, client_id, client_name, scopes_json, expires_at, revoked_at
		FROM mcp_access_tokens WHERE token_hash = ?`, tokenHash,
	).Scan(&info.ID, &info.UserID, &info.ClientID, &info.ClientName, &scopesJSON, &expiresAt, &revokedAt)
	if err != nil || revokedAt.Valid {
		return nil, ErrTokenRevoked
	}
	exp, err := time.Parse(time.RFC3339, expiresAt)
	if err != nil || s.nowFn().UTC().After(exp) {
		return nil, ErrTokenRevoked
	}
	_ = json.Unmarshal([]byte(scopesJSON), &info.Scopes)
	info.ExpiresAt = expiresAt
	_, _ = s.writeDB.Exec(`UPDATE mcp_access_tokens SET last_used_at = ? WHERE id = ?`, s.nowFn().UTC().Format(time.RFC3339), info.ID)
	return &info, nil
}

func (s *OAuthStore) RevokeRawToken(rawToken string) error {
	h := HashSecret(rawToken)
	nowStr := s.nowFn().UTC().Format(time.RFC3339)
	_, err := s.writeDB.Exec(`UPDATE mcp_access_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`, nowStr, h)
	_, _ = s.writeDB.Exec(`UPDATE mcp_oauth_refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`, nowStr, h)
	return err
}

func (s *OAuthStore) ListConnections(userID string) ([]ConnectionSummary, error) {
	rows, err := s.readDB.Query(`
		SELECT id, client_id, client_name, token_prefix, scopes_json, COALESCE(last_used_at, ''), created_at, expires_at
		FROM mcp_access_tokens
		WHERE user_id = ? AND revoked_at IS NULL
		ORDER BY created_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]ConnectionSummary, 0)
	for rows.Next() {
		var c ConnectionSummary
		var scopesJSON string
		if scanErr := rows.Scan(&c.ID, &c.ClientID, &c.ClientName, &c.Prefix, &scopesJSON, &c.LastUsedAt, &c.CreatedAt, &c.ExpiresAt); scanErr != nil {
			continue
		}
		_ = json.Unmarshal([]byte(scopesJSON), &c.Scopes)
		out = append(out, c)
	}
	return out, nil
}

func (s *OAuthStore) RevokeConnection(userID, tokenID string) (bool, error) {
	nowStr := s.nowFn().UTC().Format(time.RFC3339)
	res, err := s.writeDB.Exec(`UPDATE mcp_access_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL`, nowStr, tokenID, userID)
	if err != nil {
		return false, err
	}
	_, _ = s.writeDB.Exec(`UPDATE mcp_oauth_refresh_tokens SET revoked_at = ? WHERE access_token_id = ? AND user_id = ? AND revoked_at IS NULL`, nowStr, tokenID, userID)
	aff, _ := res.RowsAffected()
	return aff > 0, nil
}

func isAllowedRedirectURI(raw string) bool {
	u := strings.TrimSpace(raw)
	if strings.HasPrefix(u, "https://") ||
		strings.HasPrefix(u, "http://127.0.0.1") ||
		strings.HasPrefix(u, "http://localhost") ||
		strings.HasPrefix(u, "cursor://") ||
		strings.HasPrefix(u, "vscode://") ||
		strings.HasPrefix(u, "antigravity://") ||
		strings.HasPrefix(u, "claude://") {
		return true
	}
	return false
}
