package composio

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	defaultBaseURL  = "https://backend.composio.dev"
	defaultLogoTTL  = 24 * time.Hour
	maxResponseBody = 2 << 20
)

// ConnectedAccount representa uma conta conectada na API v3 do Composio.
type ConnectedAccount struct {
	ID           string `json:"id"`
	UserID       string `json:"user_id"`
	Alias        string `json:"alias,omitempty"`
	Email        string `json:"email,omitempty"`
	AccountLabel string `json:"account_label,omitempty"`
	Status       string `json:"status"`
	AuthConfigID string `json:"auth_config_id"`
	ToolkitSlug  string `json:"toolkit_slug"`
}

// UnmarshalJSON aceita o formato v3 onde toolkit pode vir como objeto {slug} ou string.
func (c *ConnectedAccount) UnmarshalJSON(data []byte) error {
	var raw struct {
		ID               string          `json:"id"`
		UserID           string          `json:"user_id"`
		EntityID         string          `json:"entity_id"`
		WordID           string          `json:"word_id"`
		Alias            string          `json:"alias"`
		Status           string          `json:"status"`
		AuthConfigID     string          `json:"auth_config_id"`
		AuthConfig       json.RawMessage `json:"auth_config"`
		Toolkit          json.RawMessage `json:"toolkit"`
		State            json.RawMessage `json:"state"`
		Data             json.RawMessage `json:"data"`
		Params           json.RawMessage `json:"params"`
		ConnectionParams json.RawMessage `json:"connection_params"`
		Member           json.RawMessage `json:"member"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	c.ID = raw.ID
	c.UserID = raw.UserID
	if c.UserID == "" {
		c.UserID = raw.EntityID
	}
	c.Alias = strings.TrimSpace(raw.Alias)
	c.Status = raw.Status
	c.AuthConfigID = raw.AuthConfigID
	if c.AuthConfigID == "" && len(raw.AuthConfig) > 0 {
		var ac struct {
			ID string `json:"id"`
		}
		if json.Unmarshal(raw.AuthConfig, &ac) == nil {
			c.AuthConfigID = ac.ID
		}
	}
	if len(raw.Toolkit) > 0 {
		var tkObj struct {
			Slug string `json:"slug"`
		}
		if json.Unmarshal(raw.Toolkit, &tkObj) == nil && tkObj.Slug != "" {
			c.ToolkitSlug = strings.ToLower(tkObj.Slug)
		} else {
			var tkStr string
			if json.Unmarshal(raw.Toolkit, &tkStr) == nil {
				c.ToolkitSlug = strings.ToLower(tkStr)
			}
		}
	}
	email, label := extractComposioAccountIdentity(raw.State, raw.Data, raw.Params, raw.ConnectionParams, raw.Member)
	c.Email = email
	if email != "" {
		c.AccountLabel = email
	} else {
		c.AccountLabel = label
	}
	return nil
}

func isValidIdentityValue(v string) bool {
	s := strings.TrimSpace(v)
	if s == "" || len(s) > 120 {
		return false
	}
	upper := strings.ToUpper(s)
	if upper == "REDACTED" || upper == "MASKED" || upper == "NULL" || upper == "UNDEFINED" {
		return false
	}
	if strings.Contains(s, "***") || strings.Contains(s, "...") || strings.Contains(s, "•") {
		return false
	}
	return true
}

func extractEmailFromJWT(token string) string {
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) < 2 {
		return ""
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return ""
	}
	var claims map[string]any
	if json.Unmarshal(payload, &claims) != nil {
		return ""
	}
	if em, ok := claims["email"].(string); ok && isValidIdentityValue(em) && strings.Contains(em, "@") {
		return strings.TrimSpace(em)
	}
	return ""
}

func extractComposioAccountIdentity(blobs ...json.RawMessage) (email, label string) {
	emailKeys := []string{"email", "user_email", "account_email", "mail", "userPrincipalName", "emailAddress"}
	labelKeys := []string{"displayName", "display_name", "username", "user_name", "login", "name", "account_name", "workspace_name", "team_name", "org_name", "handle"}
	nestedKeys := []string{"val", "user", "profile", "account"}

	var inspect func(m map[string]any, depth int)
	inspect = func(m map[string]any, depth int) {
		if m == nil || depth > 3 {
			return
		}
		if email == "" {
			for _, k := range emailKeys {
				if s, ok := m[k].(string); ok && isValidIdentityValue(s) && strings.Contains(s, "@") {
					email = strings.TrimSpace(s)
					break
				}
			}
		}
		if email == "" {
			if idTok, ok := m["id_token"].(string); ok {
				if em := extractEmailFromJWT(idTok); em != "" {
					email = em
				}
			}
		}
		if label == "" {
			for _, k := range labelKeys {
				if s, ok := m[k].(string); ok && isValidIdentityValue(s) {
					label = strings.TrimSpace(s)
					break
				}
			}
		}
		for _, nk := range nestedKeys {
			if sub, ok := m[nk].(map[string]any); ok {
				inspect(sub, depth+1)
			}
		}
	}

	for _, b := range blobs {
		if len(bytes.TrimSpace(b)) == 0 {
			continue
		}
		var m map[string]any
		if json.Unmarshal(b, &m) == nil {
			inspect(m, 0)
		}
		if email != "" && label != "" {
			break
		}
	}
	return email, label
}

// ConnectLinkResponse é o retorno de POST /api/v3/connected_accounts/link.
type ConnectLinkResponse struct {
	LinkToken          string `json:"link_token"`
	RedirectURL        string `json:"redirect_url"`
	ExpiresAt          string `json:"expires_at"`
	ConnectedAccountID string `json:"connected_account_id"`
}

// ToolRouterMCP descreve o endpoint MCP Streamable HTTP de uma sessão Tool Router.
type ToolRouterMCP struct {
	Type    string            `json:"type"`
	URL     string            `json:"url"`
	Headers map[string]string `json:"headers,omitempty"`
}

// ToolRouterSession é o retorno de POST /api/v3.1/tool_router/session.
type ToolRouterSession struct {
	SessionID       string        `json:"session_id"`
	MCP             ToolRouterMCP `json:"mcp"`
	ToolRouterTools []string      `json:"tool_router_tools,omitempty"`
}

// Client encapsula chamadas REST v3/v3.1 ao Composio usando apenas net/http.
type Client struct {
	apiKey     string
	baseURL    string
	httpClient *http.Client

	logoMu        sync.RWMutex
	logoCache     map[string]string
	logoExpiresAt time.Time
	logoTTL       time.Duration
}

// NewClient instancia o cliente REST v3/v3.1 do Composio.
func NewClient(apiKey string, httpClient *http.Client) *Client {
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 15 * time.Second}
	}
	return &Client{
		apiKey:     strings.TrimSpace(apiKey),
		baseURL:    defaultBaseURL,
		httpClient: httpClient,
		logoCache:  make(map[string]string),
		logoTTL:    defaultLogoTTL,
	}
}

// SetBaseURL sobrescreve a URL base da API (útil em testes).
func (c *Client) SetBaseURL(u string) {
	if trimmed := strings.TrimRight(strings.TrimSpace(u), "/"); trimmed != "" {
		c.baseURL = trimmed
	}
}

// IsConfigured indica se a Project API Key está definida.
func (c *Client) IsConfigured() bool {
	return c != nil && c.apiKey != ""
}

func (c *Client) doJSON(ctx context.Context, method, path string, body any, out any) error {
	if !c.IsConfigured() {
		return fmt.Errorf("COMPOSIO_API_KEY não configurada")
	}
	var reader io.Reader
	if body != nil {
		payload, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(payload)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, reader)
	if err != nil {
		return err
	}
	req.Header.Set("x-api-key", c.apiKey)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxResponseBody))
	if resp.StatusCode >= 400 {
		return fmt.Errorf("composio %s %s retornou HTTP %d: %s", method, path, resp.StatusCode, strings.TrimSpace(string(raw)))
	}
	if out != nil && len(bytes.TrimSpace(raw)) > 0 {
		if err := json.Unmarshal(raw, out); err != nil {
			return fmt.Errorf("falha ao decodificar resposta composio %s %s: %w", method, path, err)
		}
	}
	return nil
}

// ListConnectedAccounts lista todas as contas ACTIVE de um usuário no Composio (paginado via cursor).
func (c *Client) ListConnectedAccounts(ctx context.Context, userID string) ([]ConnectedAccount, error) {
	const (
		pageLimit = "100"
		maxPages  = 20
	)
	uid := strings.TrimSpace(userID)
	cursor := ""
	seenCursors := make(map[string]bool)
	seenIDs := make(map[string]bool)
	var all []ConnectedAccount

	for page := 0; page < maxPages; page++ {
		q := url.Values{}
		q.Set("user_ids", uid)
		q.Set("statuses", "ACTIVE")
		q.Set("limit", pageLimit)
		if cursor != "" {
			q.Set("cursor", cursor)
		}
		var parsed struct {
			Items      []ConnectedAccount `json:"items"`
			NextCursor string             `json:"next_cursor"`
		}
		if err := c.doJSON(ctx, http.MethodGet, "/api/v3/connected_accounts?"+q.Encode(), nil, &parsed); err != nil {
			return nil, err
		}
		for _, it := range parsed.Items {
			if it.ID != "" {
				if seenIDs[it.ID] {
					continue
				}
				seenIDs[it.ID] = true
			}
			all = append(all, it)
		}
		next := strings.TrimSpace(parsed.NextCursor)
		if next == "" || len(parsed.Items) == 0 || seenCursors[next] {
			break
		}
		seenCursors[next] = true
		cursor = next
	}
	return all, nil
}

// GetConnectedAccount consulta o estado real de uma conta conectada.
func (c *Client) GetConnectedAccount(ctx context.Context, accountID string) (*ConnectedAccount, error) {
	var out ConnectedAccount
	path := "/api/v3/connected_accounts/" + url.PathEscape(strings.TrimSpace(accountID))
	if err := c.doJSON(ctx, http.MethodGet, path, nil, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// CreateConnectLink gera um Connect Link OAuth gerenciado para o usuário conectar um toolkit (com alias opcional).
func (c *Client) CreateConnectLink(ctx context.Context, authConfigID, userID, callbackURL, alias string) (*ConnectLinkResponse, error) {
	body := map[string]any{
		"auth_config_id": strings.TrimSpace(authConfigID),
		"user_id":        strings.TrimSpace(userID),
	}
	if cb := strings.TrimSpace(callbackURL); cb != "" {
		body["callback_url"] = cb
	}
	if al := strings.TrimSpace(alias); al != "" {
		body["alias"] = al
	}
	var out ConnectLinkResponse
	if err := c.doJSON(ctx, http.MethodPost, "/api/v3/connected_accounts/link", body, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// DisconnectAccount remove uma conta conectada e revoga o token no provedor de origem.
func (c *Client) DisconnectAccount(ctx context.Context, accountID string) error {
	path := "/api/v3/connected_accounts/" + url.PathEscape(strings.TrimSpace(accountID)) + "?revoke_on_delete=true"
	return c.doJSON(ctx, http.MethodDelete, path, nil, nil)
}

// CreateToolRouterSession cria uma sessão Tool Router escopada por usuário (sem Instant Tools).
// Vincula explicitamente auth_configs do catálogo curado para evitar que o Tool Router selecione
// auth_configs duplicados sem contas ativas, e habilita multi_account.
func (c *Client) CreateToolRouterSession(ctx context.Context, userID string, enabledToolkits []string, callbackURL string) (*ToolRouterSession, error) {
	authConfigs := make(map[string]string, len(enabledToolkits))
	for _, rawSlug := range enabledToolkits {
		slug := strings.ToLower(strings.TrimSpace(rawSlug))
		if slug == "" {
			continue
		}
		if tk, ok := FindCuratedToolkit(slug); ok && strings.TrimSpace(tk.AuthConfigID) != "" {
			authConfigs[slug] = strings.TrimSpace(tk.AuthConfigID)
		}
	}
	body := map[string]any{
		"user_id": strings.TrimSpace(userID),
		"toolkits": map[string]any{
			"enable": enabledToolkits,
		},
		"multi_account": map[string]any{
			"enable":                     true,
			"require_explicit_selection": false,
		},
		"manage_connections": map[string]any{
			"enable":                      true,
			"callback_url":                strings.TrimSpace(callbackURL),
			"enable_connection_removal":   true,
			"enable_wait_for_connections": false,
		},
	}
	if len(authConfigs) > 0 {
		body["auth_configs"] = authConfigs
	}
	var out ToolRouterSession
	if err := c.doJSON(ctx, http.MethodPost, "/api/v3.1/tool_router/session", body, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// MCPHeaders retorna os headers de autenticação para conectar ao endpoint MCP de uma sessão Tool Router.
func (c *Client) MCPHeaders(session *ToolRouterSession) map[string]string {
	headers := make(map[string]string)
	hasAPIKey := false
	if session != nil {
		for k, v := range session.MCP.Headers {
			if strings.TrimSpace(k) == "" || strings.TrimSpace(v) == "" {
				continue
			}
			headers[k] = v
			if strings.EqualFold(k, "x-api-key") {
				hasAPIKey = true
			}
		}
	}
	if !hasAPIKey && c != nil && c.apiKey != "" {
		headers["x-api-key"] = c.apiKey
	}
	return headers
}

// GetToolkitLogos busca e cacheia por 24h os ícones dos toolkits curados (paginado, best-effort).
func (c *Client) GetToolkitLogos(ctx context.Context) map[string]string {
	now := time.Now().UTC()
	c.logoMu.RLock()
	if len(c.logoCache) > 0 && now.Before(c.logoExpiresAt) {
		copied := make(map[string]string, len(c.logoCache))
		for k, v := range c.logoCache {
			copied[k] = v
		}
		c.logoMu.RUnlock()
		return copied
	}
	c.logoMu.RUnlock()

	if !c.IsConfigured() {
		return map[string]string{}
	}

	needed := make(map[string]bool, len(CuratedCatalog))
	for _, tk := range CuratedCatalog {
		needed[strings.ToLower(tk.Slug)] = true
	}

	logos := make(map[string]string, len(needed))
	cursor := ""
	for page := 0; page < 8; page++ {
		path := "/api/v3/toolkits?limit=200"
		if cursor != "" {
			path += "&cursor=" + url.QueryEscape(cursor)
		}
		var parsed struct {
			Items []struct {
				Slug string `json:"slug"`
				Meta struct {
					Logo string `json:"logo"`
				} `json:"meta"`
			} `json:"items"`
			NextCursor string `json:"next_cursor"`
		}
		if err := c.doJSON(ctx, http.MethodGet, path, nil, &parsed); err != nil {
			break
		}
		for _, it := range parsed.Items {
			slug := strings.ToLower(strings.TrimSpace(it.Slug))
			logo := strings.TrimSpace(it.Meta.Logo)
			if slug != "" && logo != "" {
				logos[slug] = logo
				delete(needed, slug)
			}
		}
		if len(needed) == 0 || strings.TrimSpace(parsed.NextCursor) == "" || len(parsed.Items) == 0 {
			break
		}
		cursor = strings.TrimSpace(parsed.NextCursor)
	}

	if len(logos) == 0 {
		return map[string]string{}
	}

	c.logoMu.Lock()
	c.logoCache = logos
	c.logoExpiresAt = now.Add(c.logoTTL)
	c.logoMu.Unlock()

	copied := make(map[string]string, len(logos))
	for k, v := range logos {
		copied[k] = v
	}
	return copied
}
