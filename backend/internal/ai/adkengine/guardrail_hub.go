package adkengine

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

var hubWriteVerbs = []string{
	"send", "create", "delete", "remove", "update", "patch",
	"post", "reply", "draft", "pay", "transfer", "move", "insert", "append",
}

type hubBotDecision struct {
	PolicyOff       bool
	RequireApproval bool
	Reason          string
	Preview         map[string]any
}

func evaluateHubBotInvocation(execCtx *domain.ToolExecutionContext, rawParams json.RawMessage) hubBotDecision {
	var payload struct {
		Calls []struct {
			ActionID string         `json:"action_id"`
			Params   map[string]any `json:"params"`
		} `json:"calls"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &payload)
	}
	if len(payload.Calls) == 0 {
		var single struct {
			ActionID string         `json:"action_id"`
			Params   map[string]any `json:"params"`
		}
		if json.Unmarshal(rawParams, &single) == nil && single.ActionID != "" {
			payload.Calls = append(payload.Calls, single)
		}
	}

	if execCtx != nil {
		if pol, ok := execCtx.ActionPolicies["hub_write"]; ok && pol == domain.ActionPolicyOff {
			for _, c := range payload.Calls {
				if isHubCallWrite(c.ActionID, c.Params) {
					return hubBotDecision{
						PolicyOff: true,
						Reason:    "Ação de escrita no Connected Apps Hub está desligada para este bot.",
					}
				}
			}
		}
	}

	for _, c := range payload.Calls {
		writeOp := isHubCallWrite(c.ActionID, c.Params)
		toolSlug := extractHubToolSlug(c.ActionID, c.Params)
		toolkit := extractHubToolkitFromSlug(toolSlug)

		if execCtx != nil && toolkit != "" {
			if pol, ok := lookupHubToolkitPolicy(execCtx, toolkit); ok && pol == domain.ActionPolicyOff {
				return hubBotDecision{
					PolicyOff: true,
					Reason:    fmt.Sprintf("A integração '%s' está desligada para este bot.", toolkit),
				}
			}
		}

		if !writeOp {
			continue
		}

		policy := domain.ActionPolicyAsk
		if execCtx != nil {
			if pol, ok := execCtx.ActionPolicies["hub_write"]; ok {
				policy = pol
			}
			if toolkit != "" {
				if pol, ok := lookupHubToolkitPolicy(execCtx, toolkit); ok {
					policy = pol
				}
			}
		}

		if policy != domain.ActionPolicyAuto || (execCtx != nil && execCtx.TaintedByUntrustedInput) {
			reason := fmt.Sprintf("Ação de escrita em app conectado (%s) requer sua aprovação.", toolSlug)
			if execCtx != nil && execCtx.TaintedByUntrustedInput {
				reason = fmt.Sprintf("Sessão contaminada por conteúdo externo: confirmação obrigatória antes de executar '%s'.", toolSlug)
			}
			preview := map[string]any{
				"action_id": c.ActionID,
				"tool_slug": toolSlug,
				"summary":   fmt.Sprintf("Executar %s (%s)", toolSlug, summarizeHubParams(c.Params)),
				"params":    c.Params,
			}
			return hubBotDecision{
				RequireApproval: true,
				Reason:          reason,
				Preview:         preview,
			}
		}
	}

	return hubBotDecision{}
}

func isHubCallWrite(actionID string, params map[string]any) bool {
	if params != nil {
		if ro, ok := params["read_only"].(bool); ok && ro {
			return false
		}
	}
	if strings.Contains(strings.ToUpper(actionID), "COMPOSIO_SEARCH_TOOLS") {
		return false
	}
	slugs := extractAllHubSlugs(actionID, params)
	for _, s := range slugs {
		if hasHubWriteVerb(s) {
			return true
		}
	}
	return false
}

func hasHubWriteVerb(name string) bool {
	lower := strings.ToLower(name)
	for _, verb := range hubWriteVerbs {
		if strings.Contains(lower, verb) {
			return true
		}
	}
	return false
}

func extractAllHubSlugs(actionID string, params map[string]any) []string {
	var out []string
	if strings.TrimSpace(actionID) != "" {
		out = append(out, actionID)
	}
	if params != nil {
		if toolsRaw, ok := params["tools"].([]any); ok {
			for _, item := range toolsRaw {
				if m, ok := item.(map[string]any); ok {
					if slug, ok := m["tool_slug"].(string); ok && strings.TrimSpace(slug) != "" {
						out = append(out, slug)
					}
				}
			}
		}
		if slug, ok := params["tool_slug"].(string); ok && strings.TrimSpace(slug) != "" {
			out = append(out, slug)
		}
	}
	return out
}

func extractHubToolSlug(actionID string, params map[string]any) string {
	slugs := extractAllHubSlugs(actionID, params)
	if len(slugs) > 1 {
		return slugs[1]
	}
	if len(slugs) == 1 {
		return slugs[0]
	}
	return actionID
}

func extractHubToolkitFromSlug(slug string) string {
	s := strings.ToLower(strings.TrimSpace(slug))
	if strings.HasPrefix(s, "composio:") {
		s = strings.TrimPrefix(s, "composio:")
	}
	if strings.HasPrefix(s, "mcp:") {
		parts := strings.Split(s, ":")
		if len(parts) >= 2 {
			return parts[1]
		}
	}
	if idx := strings.IndexAny(s, ":_"); idx > 0 {
		return s[:idx]
	}
	return s
}

func lookupHubToolkitPolicy(execCtx *domain.ToolExecutionContext, toolkit string) (domain.ActionPolicy, bool) {
	if execCtx == nil {
		return "", false
	}
	key := "hub:" + strings.ToLower(strings.TrimSpace(toolkit))
	if p, ok := execCtx.HubActionPolicies[key]; ok {
		return p, true
	}
	if p, ok := execCtx.ActionPolicies[key]; ok {
		return p, true
	}
	return "", false
}

func summarizeHubParams(params map[string]any) string {
	if len(params) == 0 {
		return "sem parâmetros"
	}
	b, err := json.Marshal(params)
	if err != nil {
		return "parâmetros JSON"
	}
	s := string(b)
	if len(s) > 120 {
		return s[:117] + "..."
	}
	return s
}
