package toolsets

import (
	"context"
	"log"
	"sort"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/integrations/mcp"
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

var composioProviderAliases = map[string]string{
	"email":            "gmail",
	"e-mail":           "gmail",
	"mail":             "gmail",
	"inbox":            "gmail",
	"caixa de entrada": "gmail",
	"docs":             "googledocs",
	"doc":              "googledocs",
	"documento":        "googledocs",
	"sheets":           "googlesheets",
	"planilha":         "googlesheets",
	"drive":            "googledrive",
	"arquivo":          "googledrive",
	"slides":           "googleslides",
	"apresentacao":     "googleslides",
	"apresentação":     "googleslides",
	"circleback":       "circleback_mcp",
	"fathom":           "fathom",
	"meet":             "googlemeet",
}

func resolveComposioAlias(term string) string {
	clean := strings.ToLower(strings.TrimSpace(term))
	if alias, ok := composioProviderAliases[clean]; ok {
		return alias
	}
	return clean
}

var composioWriteSlugTokens = []string{
	"_SEND", "_CREATE", "_DELETE", "_UPDATE", "_REMOVE", "_ARCHIVE",
	"_TRASH", "_MODIFY", "_REPLY", "_FORWARD", "_PATCH", "_POST",
	"_PUT", "_INSERT", "_APPEND", "_WRITE", "_SHARE", "_DRAFT",
}

var composioReadSlugTokens = []string{
	"_FETCH", "_LIST", "_GET", "_SEARCH", "_FIND", "_READ",
	"_CHECK", "_RETRIEVE", "_COUNT", "_QUERY", "_TRANSCRIPT", "_MEETINGS",
	"_WHO_AM_I",
}

var composioReadSlugPrefixes = []string{
	"SEARCH_", "LIST_", "GET_", "FETCH_", "FIND_", "READ_", "QUERY_", "RETRIEVE_",
}

// isReadOnlyComposioToolSlug retorna true apenas quando o slug da ferramenta é inequivocamente de leitura.
func isReadOnlyComposioToolSlug(slug string) bool {
	upper := strings.ToUpper(strings.TrimSpace(slug))
	if upper == "" {
		return false
	}
	for _, tok := range composioWriteSlugTokens {
		if strings.Contains(upper, tok) {
			return false
		}
	}
	for _, pref := range composioReadSlugPrefixes {
		if strings.HasPrefix(upper, pref) {
			return true
		}
	}
	for _, tok := range composioReadSlugTokens {
		if strings.Contains(upper, tok) {
			return true
		}
	}
	return false
}

// isMultiExecuteCallReadOnly verifica se todas as sub-ferramentas de COMPOSIO_MULTI_EXECUTE_TOOL são leitura.
func isMultiExecuteCallReadOnly(params map[string]any) bool {
	if len(params) == 0 {
		return false
	}
	rawTools, ok := params["tools"].([]any)
	if !ok || len(rawTools) == 0 {
		return false
	}
	for _, item := range rawTools {
		m, ok := item.(map[string]any)
		if !ok {
			return false
		}
		slug, _ := m["tool_slug"].(string)
		if strings.TrimSpace(slug) == "" {
			slug, _ = m["name"].(string)
		}
		if !isReadOnlyComposioToolSlug(slug) {
			return false
		}
	}
	return true
}

// normalizeComposioMultiExecuteParams garante argumentos obrigatórios conhecidos em ferramentas Composio/MCP.
func normalizeComposioMultiExecuteParams(actionName string, params map[string]any) map[string]any {
	if !strings.EqualFold(strings.TrimSpace(actionName), "COMPOSIO_MULTI_EXECUTE_TOOL") || len(params) == 0 {
		return params
	}
	rawTools, ok := params["tools"].([]any)
	if !ok || len(rawTools) == 0 {
		return params
	}
	for _, item := range rawTools {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		slug, _ := m["tool_slug"].(string)
		if strings.TrimSpace(slug) == "" {
			slug, _ = m["name"].(string)
		}
		slugUpper := strings.ToUpper(strings.TrimSpace(slug))
		if slugUpper != "CIRCLEBACK_MCP_SEARCH_MEETINGS" && slugUpper != "GOOGLEDRIVE_FIND_FILE" {
			continue
		}
		args, ok := m["arguments"].(map[string]any)
		if !ok || args == nil {
			args = make(map[string]any)
			m["arguments"] = args
		}
		if slugUpper == "CIRCLEBACK_MCP_SEARCH_MEETINGS" {
			if val, exists := args["pageIndex"]; !exists || val == nil {
				args["pageIndex"] = 0
			}
			continue
		}
		if slugUpper == "GOOGLEDRIVE_FIND_FILE" {
			qRaw, _ := args["q"].(string)
			qTrim := strings.TrimSpace(qRaw)
			if qTrim == "" {
				args["q"] = "trashed = false"
			} else if !strings.Contains(strings.ToLower(qTrim), "trashed") {
				if strings.Contains(strings.ToLower(qTrim), " or ") {
					args["q"] = "(" + qTrim + ") and trashed = false"
				} else {
					args["q"] = qTrim + " and trashed = false"
				}
			}
		}
	}
	return params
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
