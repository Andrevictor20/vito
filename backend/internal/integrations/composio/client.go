package composio

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"golang.org/x/sync/singleflight"
)

const (
	defaultBaseURL     = "https://backend.composio.dev"
	defaultLogoTTL     = 24 * time.Hour
	defaultAccountsTTL = 60 * time.Second
	maxResponseBody    = 2 << 20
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

type cachedAccountsEntry struct {
	items     []ConnectedAccount
	expiresAt time.Time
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

	accountsMu    sync.RWMutex
	accountsCache map[string]cachedAccountsEntry
	accountsTTL   time.Duration
	accountsSF    singleflight.Group
}

// NewClient instancia o cliente REST v3/v3.1 do Composio.
func NewClient(apiKey string, httpClient *http.Client) *Client {
	if httpClient == nil {
		httpClient = httpx.ClientWithTimeout(15 * time.Second)
	}
	return &Client{
		apiKey:        strings.TrimSpace(apiKey),
		baseURL:       defaultBaseURL,
		httpClient:    httpClient,
		logoCache:     make(map[string]string),
		logoTTL:       defaultLogoTTL,
		accountsCache: make(map[string]cachedAccountsEntry),
		accountsTTL:   defaultAccountsTTL,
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

func cloneAccounts(src []ConnectedAccount) []ConnectedAccount {
	if len(src) == 0 {
		return nil
	}
	dst := make([]ConnectedAccount, len(src))
	copy(dst, src)
	return dst
}

// InvalidateConnectedAccounts invalida o cache de contas conectadas de um usuário
// (ou de todos os usuários quando userID for vazio).
func (c *Client) InvalidateConnectedAccounts(userID string) {
	if c == nil {
		return
	}
	uid := strings.TrimSpace(userID)
	c.accountsMu.Lock()
	defer c.accountsMu.Unlock()
	if uid == "" {
		clear(c.accountsCache)
		return
	}
	delete(c.accountsCache, uid)
}

// ListConnectedAccounts lista todas as contas ACTIVE de um usuário no Composio
// (com singleflight e cache de 60s invalidável, paginado via cursor).
func (c *Client) ListConnectedAccounts(ctx context.Context, userID string) ([]ConnectedAccount, error) {
	uid := strings.TrimSpace(userID)
	now := time.Now().UTC()
	c.accountsMu.RLock()
	if entry, ok := c.accountsCache[uid]; ok && now.Before(entry.expiresAt) {
		cloned := cloneAccounts(entry.items)
		c.accountsMu.RUnlock()
		return cloned, nil
	}
	c.accountsMu.RUnlock()

	v, err, _ := c.accountsSF.Do(uid, func() (any, error) {
		const (
			pageLimit = "100"
			maxPages  = 20
		)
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

		c.accountsMu.Lock()
		c.accountsCache[uid] = cachedAccountsEntry{
			items:     cloneAccounts(all),
			expiresAt: time.Now().UTC().Add(c.accountsTTL),
		}
		c.accountsMu.Unlock()
		return all, nil
	})
	if err != nil {
		return nil, err
	}
	res, _ := v.([]ConnectedAccount)
	return cloneAccounts(res), nil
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

// ExecuteTool executa uma ação de toolkit via POST /api/v3/tools/execute/{tool_slug}.
func (c *Client) ExecuteTool(ctx context.Context, userID, connectedAccountID, toolSlug string, arguments map[string]any) (map[string]any, error) {
	slug := strings.TrimSpace(toolSlug)
	if slug == "" {
		return nil, fmt.Errorf("toolSlug obrigatório")
	}
	body := map[string]any{
		"user_id":   strings.TrimSpace(userID),
		"arguments": arguments,
	}
	if accID := strings.TrimSpace(connectedAccountID); accID != "" {
		body["connected_account_id"] = accID
	}
	var out map[string]any
	path := "/api/v3/tools/execute/" + url.PathEscape(slug)
	if err := c.doJSON(ctx, http.MethodPost, path, body, &out); err != nil {
		return nil, err
	}
	return out, nil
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
