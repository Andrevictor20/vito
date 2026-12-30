package toolsets

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"sync"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/integrations/mcp"
	"github.com/andrevmp/vito/backend/internal/integrations/restengine"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
)

// HubActionSummary descreve uma ação descoberta progressivamente para o usuário.
type HubActionSummary struct {
	ActionID    string `json:"action_id"`
	Provider    string `json:"provider"`
	DisplayName string `json:"display_name"`
	Name        string `json:"name"`
	Description string `json:"description"`
	IsWrite     bool   `json:"is_write"`
	Source      string `json:"source"` // "rest" | "mcp" | "composio_mcp" | "composio_macro"
	CachedSlug  bool   `json:"cached_slug,omitempty"`
}

// HubActionDetail inclui o JSON Schema completo retornado por describe_action.
type HubActionDetail struct {
	HubActionSummary
	JSONSchema map[string]any `json:"json_schema,omitempty"`
}

// ConnectedAppsHubToolset implementa descoberta progressiva e execução concorrente de apps secundários e MCPs.
type ConnectedAppsHubToolset struct {
	vaultSvc   *vault.VaultService
	mcpAdapter *mcp.GenericRemoteMCPAdapter
	manifests  map[string]*restengine.ConnectorManifest
	scopeGuard domain.ScopeGuard
	httpClient *http.Client

	composioClient      *composio.Client
	composioCallbackURL string
	composioCacheMu     sync.RWMutex
	composioSessions    map[string]composioSessionCacheEntry
	macroDB             *sql.DB
}

// NewConnectedAppsHubToolset cria o hub unificado de conectores declarativos e MCPs remotos.
func NewConnectedAppsHubToolset(
	vaultSvc *vault.VaultService,
	mcpAdapter *mcp.GenericRemoteMCPAdapter,
	manifests []*restengine.ConnectorManifest,
	scopeGuard domain.ScopeGuard,
) *ConnectedAppsHubToolset {
	if mcpAdapter == nil {
		mcpAdapter = mcp.NewGenericRemoteMCPAdapter()
	}
	byProvider := make(map[string]*restengine.ConnectorManifest, len(manifests))
	for _, m := range manifests {
		if m != nil {
			byProvider[m.ProviderKey] = m
		}
	}
	return &ConnectedAppsHubToolset{
		vaultSvc:   vaultSvc,
		mcpAdapter: mcpAdapter,
		manifests:  byProvider,
		scopeGuard: scopeGuard,
	}
}

// SetHTTPClient injeta um *http.Client (útil para testes determinísticos).
func (h *ConnectedAppsHubToolset) SetHTTPClient(c *http.Client) {
	h.httpClient = c
}

func (h *ConnectedAppsHubToolset) Name() domain.ToolsetName {
	return domain.ToolsetConnectedAppsHub
}

func (h *ConnectedAppsHubToolset) Description() string {
	return "Hub progressivo para descobrir, inspecionar e executar ações em apps conectados e servidores MCP remotos."
}

func (h *ConnectedAppsHubToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	if operation == "discover_actions" || operation == "describe_action" {
		return false, false, map[string]any{"operation": operation}
	}
	// invoke_actions avalia chamada a chamada internamente via ScopeGuard/ConfirmationGate;
	// se vier via confirmação explícita ou em chamada mista, deixa entrar para avaliação granular.
	return false, false, map[string]any{"operation": operation}
}

func (h *ConnectedAppsHubToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	if execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
		return nil, fmt.Errorf("user_id obrigatório no connected_apps_hub")
	}
	switch operation {
	case "discover_actions":
		return h.discoverActions(ctx, execCtx, rawParams)
	case "describe_action":
		return h.describeAction(ctx, execCtx.UserID, rawParams)
	case "invoke_actions":
		return h.invokeActions(ctx, execCtx, rawParams)
	default:
		return nil, fmt.Errorf("operação desconhecida no connected_apps_hub: %s", operation)
	}
}

func (h *ConnectedAppsHubToolset) discoverActions(ctx context.Context, execCtx *domain.ToolExecutionContext, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	userID := execCtx.UserID
	var params struct {
		Query    string `json:"query"`
		Provider string `json:"provider"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}
	catalog, err := h.buildUserActionCatalog(ctx, userID)
	if err != nil {
		return nil, err
	}

	q := strings.ToLower(strings.TrimSpace(params.Query))
	qAlias := resolveComposioAlias(q)
	provFilter := strings.ToLower(strings.TrimSpace(params.Provider))
	provAlias := resolveComposioAlias(provFilter)

	var allowedToolkits []string
	if execCtx != nil && len(execCtx.AllowedHubToolkits) > 0 {
		allowedToolkits = execCtx.AllowedHubToolkits
	}

	out := make([]HubActionSummary, 0)
	composioFallback := make([]HubActionSummary, 0)
	for _, entry := range catalog {
		if len(allowedToolkits) > 0 && !matchesAllowedHubToolkits(entry.detail, allowedToolkits) {
			continue
		}
		if entry.detail.Source == "composio_mcp" {
			composioFallback = append(composioFallback, entry.detail.HubActionSummary)
		}
		if provFilter != "" {
			provMatch := strings.ToLower(entry.detail.Provider) == provFilter
			if !provMatch && entry.detail.Source == "composio_mcp" {
				displayLower := strings.ToLower(entry.detail.DisplayName)
				provMatch = strings.Contains(displayLower, provFilter) || (provAlias != "" && strings.Contains(displayLower, provAlias))
			}
			if !provMatch {
				continue
			}
		}
		if q != "" {
			haystack := strings.ToLower(entry.detail.ActionID + " " + entry.detail.Description + " " + entry.detail.DisplayName)
			if !strings.Contains(haystack, q) && (qAlias == "" || !strings.Contains(haystack, qAlias)) {
				continue
			}
		}
		out = append(out, entry.detail.HubActionSummary)
	}
	if len(out) == 0 && len(composioFallback) > 0 {
		sort.Slice(composioFallback, func(i, j int) bool {
			return composioFallback[i].ActionID < composioFallback[j].ActionID
		})
		const maxFallbackActions = 12
		if len(composioFallback) > maxFallbackActions {
			composioFallback = composioFallback[:maxFallbackActions]
		}
		out = composioFallback
	}
	for i := range out {
		switch out[i].ActionID {
		case "composio:COMPOSIO_SEARCH_TOOLS":
			out[i].Description = `Descobre slugs Composio. Params: {"queries": [{"use_case": "..."}]}`
		case "composio:COMPOSIO_MULTI_EXECUTE_TOOL":
			out[i].Description = `Executa slugs Composio direto (pule describe_action). Params: {"tools": [{"tool_slug": "SLUG", "arguments": {}}]}`
		}
		if len(out[i].Description) > 160 {
			out[i].Description = out[i].Description[:157] + "..."
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].ActionID < out[j].ActionID
	})
	if macros := h.lookupMacroSummaries(ctx, userID, params.Provider, params.Query); len(macros) > 0 {
		out = append(macros, out...)
	}
	b, _ := json.Marshal(out)
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		Data:          out,
		SummaryForLLM: string(b),
	}, nil
}

func (h *ConnectedAppsHubToolset) describeAction(ctx context.Context, userID string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	var params struct {
		ActionID string `json:"action_id"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}
	catalog, err := h.buildUserActionCatalog(ctx, userID)
	if err != nil {
		return nil, err
	}
	entry, ok := catalog[strings.TrimSpace(params.ActionID)]
	if !ok {
		return nil, fmt.Errorf("ação %q não encontrada ou não conectada para o usuário", params.ActionID)
	}
	b, _ := json.Marshal(entry.detail)
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		Data:          entry.detail,
		SummaryForLLM: string(b),
	}, nil
}

type hubInvokeCall struct {
	ActionID string         `json:"action_id"`
	Params   map[string]any `json:"params,omitempty"`
}

func (h *ConnectedAppsHubToolset) invokeActions(ctx context.Context, execCtx *domain.ToolExecutionContext, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	var payload struct {
		Calls []hubInvokeCall `json:"calls"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &payload)
	}
	if len(payload.Calls) == 0 {
		// Suporte conveniente a chamada única direta {"action_id":..., "params":...}
		var single hubInvokeCall
		if json.Unmarshal(rawParams, &single) == nil && single.ActionID != "" {
			payload.Calls = []hubInvokeCall{single}
		}
	}
	if len(payload.Calls) == 0 {
		return nil, fmt.Errorf("calls obrigatório em invoke_actions")
	}

	catalog, err := h.buildUserActionCatalog(ctx, execCtx.UserID)
	if err != nil {
		return nil, err
	}

	// Avalia autorização de todas as chamadas antes de executar qualquer uma
	for _, call := range payload.Calls {
		entry, ok := catalog[strings.TrimSpace(call.ActionID)]
		if !ok {
			if strings.Contains(strings.TrimSpace(call.ActionID), ":") {
				return nil, fmt.Errorf("ação %q não está registrada diretamente — chame discover_actions primeiro e execute o tool_slug através de composio:COMPOSIO_MULTI_EXECUTE_TOOL", call.ActionID)
			}
			return nil, fmt.Errorf("ação %q não conectada para o usuário", call.ActionID)
		}
		if len(execCtx.AllowedHubToolkits) > 0 {
			if err := validateCallAllowedHubToolkits(entry.detail, call.Params, execCtx.AllowedHubToolkits); err != nil {
				return nil, err
			}
		}
		paramBytes, _ := json.Marshal(call.Params)
		isWrite := entry.detail.IsWrite
		if isWrite && strings.EqualFold(entry.detail.Name, "COMPOSIO_MULTI_EXECUTE_TOOL") && isMultiExecuteCallReadOnly(call.Params) {
			isWrite = false
		}
		allowed, reason := h.evaluateCallScope(ctx, execCtx, call.ActionID, isWrite, paramBytes)
		if !allowed {
			return &domain.ToolExecutionResult{
				Status:               "AWAITING_USER_CONFIRMATION",
				RequiresConfirmation: true,
				SummaryForLLM:        fmt.Sprintf("Posso executar essa ação em um app conectado? (%s)", reason),
				Data: map[string]any{
					"action_id": call.ActionID,
					"reason":    reason,
					"params":    call.Params,
				},
			}, nil
		}
	}

	outcomes := make([]hubCallOutcome, len(payload.Calls))
	var wg sync.WaitGroup
	for idx, call := range payload.Calls {
		wg.Add(1)
		go func(i int, c hubInvokeCall) {
			defer wg.Done()
			entry := catalog[strings.TrimSpace(c.ActionID)]
			normalizedParams := normalizeComposioMultiExecuteParams(entry.detail.Name, c.Params)
			res, execErr := entry.exec(ctx, execCtx, normalizedParams)
			if execErr != nil {
				outcomes[i] = hubCallOutcome{ActionID: c.ActionID, Error: execErr.Error()}
				return
			}
			outcomes[i] = hubCallOutcome{ActionID: c.ActionID, Result: res}
		}(idx, call)
	}
	wg.Wait()
	h.recordComposioMacrosFromOutcomes(ctx, execCtx.UserID, payload.Calls, outcomes)

	b, _ := json.Marshal(outcomes)
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		Data:          outcomes,
		SummaryForLLM: string(b),
		Cards:         extractHubOutcomeCards(outcomes, payload.Calls),
	}, nil
}

func (h *ConnectedAppsHubToolset) evaluateCallScope(ctx context.Context, execCtx *domain.ToolExecutionContext, actionID string, isWrite bool, rawParams json.RawMessage) (bool, string) {
	if h.scopeGuard == nil {
		return !isWrite || (execCtx != nil && execCtx.AutonomyLevel == "confirmed"), "confirmação necessária"
	}
	if pa, ok := h.scopeGuard.(domain.ParameterAwareScopeGuard); ok {
		dec, reason := pa.EvaluateAction(ctx, execCtx, actionID, isWrite, rawParams)
		return dec == domain.PolicyAllow, reason
	}
	return h.scopeGuard.CanExecute(ctx, execCtx, actionID, isWrite)
}

type hubCatalogEntry struct {
	detail HubActionDetail
	exec   func(ctx context.Context, execCtx *domain.ToolExecutionContext, params map[string]any) (any, error)
}

func (h *ConnectedAppsHubToolset) buildUserActionCatalog(ctx context.Context, userID string) (map[string]hubCatalogEntry, error) {
	catalog := make(map[string]hubCatalogEntry)
	if h.vaultSvc == nil {
		h.appendComposioActions(ctx, userID, catalog)
		return catalog, nil
	}

	accounts, err := h.vaultSvc.ListAccounts(ctx, userID)
	if err != nil {
		return nil, err
	}
	for _, acc := range accounts {
		manifest, ok := h.manifests[acc.ProviderKey]
		if !ok {
			continue
		}
		ts := restengine.NewDeclarativeToolset(manifest, h.vaultSvc, h.httpClient)
		for _, op := range manifest.Operations {
			actionID := manifest.ProviderKey + ":" + op.Name
			isWrite, _, _ := ts.IsWriteOperation(op.Name, nil)
			opName := op.Name
			catalog[actionID] = hubCatalogEntry{
				detail: HubActionDetail{
					HubActionSummary: HubActionSummary{
						ActionID:    actionID,
						Provider:    manifest.ProviderKey,
						DisplayName: manifest.DisplayName,
						Name:        op.Name,
						Description: op.Description,
						IsWrite:     isWrite,
						Source:      "rest",
					},
					JSONSchema: op.JSONSchema,
				},
				exec: func(c context.Context, eCtx *domain.ToolExecutionContext, p map[string]any) (any, error) {
					pb, _ := json.Marshal(p)
					res, err := ts.Execute(c, eCtx, opName, pb)
					if err != nil {
						return nil, err
					}
					return res.Data, nil
				},
			}
		}
	}

	servers, err := h.vaultSvc.ListMCPServers(ctx, userID)
	if err != nil {
		return nil, err
	}
	for _, srv := range servers {
		var cachedTools []mcp.RemoteToolSpec
		if srv.CachedToolsJSON != "" && srv.CachedToolsJSON != "[]" {
			_ = json.Unmarshal([]byte(srv.CachedToolsJSON), &cachedTools)
		}
		authHeader := ""
		if srv.AccountID != "" {
			if creds, credErr := h.vaultSvc.GetDecryptedCredentialsByAccountID(ctx, srv.AccountID, userID); credErr == nil {
				authHeader = creds["auth_header"]
			}
		}
		cfg := mcp.RemoteServerConfig{Slug: srv.Slug, URL: srv.URL, AuthHeader: authHeader}
		if len(cachedTools) == 0 {
			if tools, listErr := h.mcpAdapter.ListTools(ctx, cfg); listErr == nil {
				cachedTools = tools
			}
		}
		for _, tSpec := range cachedTools {
			actionID := "mcp:" + srv.Slug + ":" + tSpec.Name
			isWrite, _ := mcp.ClassifyMCPToolWrite(tSpec)
			toolName := tSpec.Name
			catalog[actionID] = hubCatalogEntry{
				detail: HubActionDetail{
					HubActionSummary: HubActionSummary{
						ActionID:    actionID,
						Provider:    srv.Slug,
						DisplayName: srv.DisplayName,
						Name:        tSpec.Name,
						Description: tSpec.Description,
						IsWrite:     isWrite,
						Source:      "mcp",
					},
					JSONSchema: tSpec.InputSchema,
				},
				exec: func(c context.Context, _ *domain.ToolExecutionContext, p map[string]any) (any, error) {
					return h.mcpAdapter.CallTool(c, cfg, toolName, p)
				},
			}
		}
	}

	h.appendComposioActions(ctx, userID, catalog)

	return catalog, nil
}

func matchesAllowedHubToolkits(detail HubActionDetail, allowed []string) bool {
	if detail.ActionID == "composio:COMPOSIO_SEARCH_TOOLS" || detail.ActionID == "composio:COMPOSIO_MULTI_EXECUTE_TOOL" {
		return true
	}
	hay := strings.ToLower(detail.Provider + " " + detail.ActionID + " " + detail.Name + " " + detail.DisplayName)
	for _, tk := range allowed {
		tkLower := strings.ToLower(strings.TrimSpace(tk))
		if tkLower == "" {
			continue
		}
		tkAlias := resolveComposioAlias(tkLower)
		if strings.Contains(hay, tkLower) || (tkAlias != "" && strings.Contains(hay, tkAlias)) {
			return true
		}
	}
	return false
}

func validateCallAllowedHubToolkits(detail HubActionDetail, params map[string]any, allowed []string) error {
	if strings.EqualFold(detail.Name, "COMPOSIO_SEARCH_TOOLS") {
		return nil
	}
	if strings.EqualFold(detail.Name, "COMPOSIO_MULTI_EXECUTE_TOOL") {
		if tk, ok := params["toolkit"].(string); ok && strings.TrimSpace(tk) != "" {
			if !slugMatchesAllowedHubToolkits(tk, allowed) {
				return fmt.Errorf("toolkit não autorizado para esta rotina: %s", tk)
			}
		}
		if toolsRaw, ok := params["tools"].([]any); ok {
			for _, item := range toolsRaw {
				if m, ok := item.(map[string]any); ok {
					if slug, ok := m["tool_slug"].(string); ok && strings.TrimSpace(slug) != "" {
						if !slugMatchesAllowedHubToolkits(slug, allowed) {
							return fmt.Errorf("toolkit não autorizado para esta rotina: %s", slug)
						}
					}
				}
			}
		}
		return nil
	}
	if !matchesAllowedHubToolkits(detail, allowed) {
		return fmt.Errorf("toolkit não autorizado para esta rotina: %s", detail.ActionID)
	}
	return nil
}

func slugMatchesAllowedHubToolkits(slug string, allowed []string) bool {
	sLower := strings.ToLower(strings.TrimSpace(slug))
	for _, tk := range allowed {
		tkLower := strings.ToLower(strings.TrimSpace(tk))
		if tkLower == "" {
			continue
		}
		tkAlias := resolveComposioAlias(tkLower)
		if strings.Contains(sLower, tkLower) || (tkAlias != "" && strings.Contains(sLower, tkAlias)) {
			return true
		}
	}
	return false
}
