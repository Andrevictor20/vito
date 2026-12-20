package toolsets

import (
	"context"
	"log"
	"sort"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/mcp"
)

const composioSessionCacheTTL = 15 * time.Minute

type composioSessionCacheEntry struct {
	toolkitsKey string
	cfg         mcp.RemoteServerConfig
	tools       []mcp.RemoteToolSpec
	expiresAt   time.Time
}

// SetComposioClient ativa o Tool Router MCP do Composio no hub de apps conectados.
func (h *ConnectedAppsHubToolset) SetComposioClient(client *composio.Client, publicBaseURL string) {
	base := strings.TrimRight(strings.TrimSpace(publicBaseURL), "/")
	if base == "" {
		base = "https://vito.rasppi.cloud"
	}
	h.composioClient = client
	h.composioCallbackURL = base + "/api/v1/integrations/composio/callback"
	h.composioCacheMu.Lock()
	h.composioSessions = make(map[string]composioSessionCacheEntry)
	h.composioCacheMu.Unlock()
}

// classifyComposioMetaToolWrite aplica regra fail-safe aos meta-tools do Tool Router.
func classifyComposioMetaToolWrite(spec mcp.RemoteToolSpec) bool {
	switch strings.ToUpper(strings.TrimSpace(spec.Name)) {
	case "COMPOSIO_SEARCH_TOOLS", "COMPOSIO_GET_TOOL_SCHEMAS", "COMPOSIO_MANAGE_CONNECTIONS":
		return false
	default:
		return true
	}
}

func (h *ConnectedAppsHubToolset) appendComposioActions(ctx context.Context, userID string, catalog map[string]hubCatalogEntry) {
	if h.composioClient == nil || !h.composioClient.IsConfigured() {
		return
	}
	accounts, err := h.composioClient.ListConnectedAccounts(ctx, userID)
	if err != nil {
		log.Printf("⚠️ [ConnectedAppsHub] Falha ao listar contas Composio de %s: %v", userID, err)
		return
	}

	seen := make(map[string]bool)
	var slugs []string
	for _, acc := range accounts {
		if !strings.EqualFold(acc.Status, "ACTIVE") || acc.ToolkitSlug == "" {
			continue
		}
		if _, allowed := composio.FindCuratedToolkit(acc.ToolkitSlug); !allowed {
			continue
		}
		if !seen[acc.ToolkitSlug] {
			seen[acc.ToolkitSlug] = true
			slugs = append(slugs, acc.ToolkitSlug)
		}
	}
	if len(slugs) == 0 {
		return
	}
	sort.Strings(slugs)
	toolkitsKey := strings.Join(slugs, ",")

	now := time.Now().UTC()
	var entry composioSessionCacheEntry
	var cacheHit bool

	h.composioCacheMu.RLock()
	if cached, ok := h.composioSessions[userID]; ok && cached.toolkitsKey == toolkitsKey && now.Before(cached.expiresAt) {
		entry = cached
		cacheHit = true
	}
	h.composioCacheMu.RUnlock()

	if !cacheHit {
		sess, sessErr := h.composioClient.CreateToolRouterSession(ctx, userID, slugs, h.composioCallbackURL)
		if sessErr != nil || sess == nil || strings.TrimSpace(sess.MCP.URL) == "" {
			log.Printf("⚠️ [ConnectedAppsHub] Falha ao criar sessão Tool Router Composio para %s: %v", userID, sessErr)
			return
		}
		cfg := mcp.RemoteServerConfig{
			Slug:    "composio",
			URL:     sess.MCP.URL,
			Headers: h.composioClient.MCPHeaders(sess),
		}
		tools, listErr := h.mcpAdapter.ListTools(ctx, cfg)
		if listErr != nil {
			log.Printf("⚠️ [ConnectedAppsHub] Falha ao listar tools MCP Composio para %s: %v", userID, listErr)
			return
		}
		entry = composioSessionCacheEntry{
			toolkitsKey: toolkitsKey,
			cfg:         cfg,
			tools:       tools,
			expiresAt:   now.Add(composioSessionCacheTTL),
		}
		h.composioCacheMu.Lock()
		if h.composioSessions == nil {
			h.composioSessions = make(map[string]composioSessionCacheEntry)
		}
		h.composioSessions[userID] = entry
		h.composioCacheMu.Unlock()
	}

	cfg := entry.cfg
	for _, tSpec := range entry.tools {
		toolName := tSpec.Name
		actionID := "composio:" + toolName
		isWrite := classifyComposioMetaToolWrite(tSpec)
		catalog[actionID] = hubCatalogEntry{
			detail: HubActionDetail{
				HubActionSummary: HubActionSummary{
					ActionID:    actionID,
					Provider:    "composio",
					DisplayName: "Composio (" + toolkitsKey + ")",
					Name:        toolName,
					Description: tSpec.Description,
					IsWrite:     isWrite,
					Source:      "composio_mcp",
				},
				JSONSchema: tSpec.InputSchema,
			},
			exec: func(c context.Context, _ *domain.ToolExecutionContext, p map[string]any) (any, error) {
				return h.mcpAdapter.CallTool(c, cfg, toolName, p)
			},
		}
	}
}
