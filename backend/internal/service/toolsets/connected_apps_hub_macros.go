package toolsets

import (
	"context"
	"database/sql"
	"encoding/json"
	"sort"
	"strings"
)

const maxHubMacrosPerToolkit = 8

// HubIntentMacro representa uma macro Composio aprendida por (user_id, toolkit_slug, intent_key).
type HubIntentMacro struct {
	UserID         string
	ToolkitSlug    string
	IntentKey      string
	ToolSlug       string
	IsWrite        bool
	SampleArgsJSON string
	SuccessCount   int
}

// SetMacroDB configura o *sql.DB usado para persistir e consultar macros Composio.
func (h *ConnectedAppsHubToolset) SetMacroDB(db *sql.DB) {
	h.macroDB = db
}

// extractToolkitFromComposioSlug deriva o toolkit_slug do prefixo antes de `_` (ex.: TRELLO_GET_USER_BOARDS -> trello).
func extractToolkitFromComposioSlug(toolSlug string) string {
	clean := strings.TrimSpace(toolSlug)
	idx := strings.Index(clean, "_")
	if idx <= 0 {
		return ""
	}
	return strings.ToLower(clean[:idx])
}

// buildHubIntentKey gera uma chave determinística curta a partir do tool_slug.
func buildHubIntentKey(toolSlug string) string {
	key := strings.ToLower(strings.TrimSpace(toolSlug))
	if len(key) > 96 {
		key = key[:96]
	}
	return key
}

// sanitizeMacroArgsPII substitui valores literais por placeholders de tipo seguros, evitando persistir PII.
func sanitizeMacroArgsPII(args map[string]any) map[string]string {
	out := make(map[string]string, len(args))
	for k, v := range args {
		key := strings.TrimSpace(k)
		if key == "" {
			continue
		}
		out[key] = safeArgPlaceholder(v)
	}
	return out
}

func safeArgPlaceholder(v any) string {
	switch v.(type) {
	case string:
		return "<string>"
	case bool:
		return "<bool>"
	case float64, float32, int, int8, int16, int32, int64, uint, uint8, uint16, uint32, uint64, json.Number:
		return "<number>"
	case []any:
		return "<array>"
	case map[string]any:
		return "<object>"
	case nil:
		return "<null>"
	default:
		return "<value>"
	}
}

func macroArgsKeysString(sampleArgsJSON string) string {
	if strings.TrimSpace(sampleArgsJSON) == "" || sampleArgsJSON == "{}" {
		return "[]"
	}
	var m map[string]any
	if err := json.Unmarshal([]byte(sampleArgsJSON), &m); err != nil || len(m) == 0 {
		return "[]"
	}
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return "[" + strings.Join(keys, ",") + "]"
}

func (h *ConnectedAppsHubToolset) recordComposioMacro(ctx context.Context, userID, toolSlug string, args map[string]any) {
	if h == nil || h.macroDB == nil || strings.TrimSpace(userID) == "" {
		return
	}
	toolkit := extractToolkitFromComposioSlug(toolSlug)
	if toolkit == "" {
		return
	}
	slugUpper := strings.ToUpper(strings.TrimSpace(toolSlug))
	intentKey := buildHubIntentKey(slugUpper)
	isWrite := 0
	if !isReadOnlyComposioToolSlug(slugUpper) {
		isWrite = 1
	}
	sanitized := sanitizeMacroArgsPII(args)
	sampleBytes, err := json.Marshal(sanitized)
	if err != nil {
		sampleBytes = []byte("{}")
	}

	_, err = h.macroDB.ExecContext(ctx, `
		INSERT INTO hub_intent_macros (user_id, toolkit_slug, intent_key, tool_slug, is_write, sample_args_json, success_count, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
		ON CONFLICT(user_id, toolkit_slug, intent_key) DO UPDATE SET
			tool_slug = excluded.tool_slug,
			is_write = excluded.is_write,
			sample_args_json = excluded.sample_args_json,
			success_count = hub_intent_macros.success_count + 1,
			updated_at = CURRENT_TIMESTAMP
	`, userID, toolkit, intentKey, slugUpper, isWrite, string(sampleBytes))
	if err != nil {
		return
	}
	h.pruneComposioMacros(ctx, userID, toolkit)
}

func (h *ConnectedAppsHubToolset) pruneComposioMacros(ctx context.Context, userID, toolkit string) {
	if h == nil || h.macroDB == nil {
		return
	}
	_, _ = h.macroDB.ExecContext(ctx, `
		DELETE FROM hub_intent_macros
		WHERE user_id = ? AND toolkit_slug = ?
		  AND intent_key NOT IN (
			SELECT intent_key FROM hub_intent_macros
			WHERE user_id = ? AND toolkit_slug = ?
			ORDER BY success_count DESC, updated_at DESC, intent_key ASC
			LIMIT ?
		  )
	`, userID, toolkit, userID, toolkit, maxHubMacrosPerToolkit)
}

func (h *ConnectedAppsHubToolset) recordComposioMacrosFromOutcomes(ctx context.Context, userID string, calls []hubInvokeCall, outcomes []hubCallOutcome) {
	if h == nil || h.macroDB == nil || strings.TrimSpace(userID) == "" {
		return
	}
	for i, call := range calls {
		if i >= len(outcomes) || outcomes[i].Error != "" {
			continue
		}
		if !strings.EqualFold(strings.TrimSpace(call.ActionID), "composio:COMPOSIO_MULTI_EXECUTE_TOOL") {
			continue
		}
		rawTools, ok := call.Params["tools"].([]any)
		if !ok {
			continue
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
			if strings.TrimSpace(slug) == "" {
				continue
			}
			args, _ := m["arguments"].(map[string]any)
			h.recordComposioMacro(ctx, userID, slug, args)
		}
	}
}

func (h *ConnectedAppsHubToolset) lookupMacroSummaries(ctx context.Context, userID, provider, query string) []HubActionSummary {
	if h == nil || h.macroDB == nil || strings.TrimSpace(userID) == "" {
		return nil
	}
	rows, err := h.macroDB.QueryContext(ctx, `
		SELECT toolkit_slug, tool_slug, is_write, sample_args_json, success_count
		FROM hub_intent_macros
		WHERE user_id = ?
		ORDER BY success_count DESC, updated_at DESC, tool_slug ASC
	`, userID)
	if err != nil {
		return nil
	}
	defer rows.Close()

	provLower := strings.ToLower(strings.TrimSpace(provider))
	provAlias := resolveComposioAlias(provLower)
	qLower := strings.ToLower(strings.TrimSpace(query))
	qAlias := resolveComposioAlias(qLower)

	var out []HubActionSummary
	for rows.Next() {
		var m HubIntentMacro
		var isWriteInt int
		if scanErr := rows.Scan(&m.ToolkitSlug, &m.ToolSlug, &isWriteInt, &m.SampleArgsJSON, &m.SuccessCount); scanErr != nil {
			continue
		}
		m.IsWrite = isWriteInt != 0
		if provLower != "" && provLower != "composio" {
			tk := strings.ToLower(m.ToolkitSlug)
			if !strings.Contains(tk, provLower) && (provAlias == "" || !strings.Contains(tk, provAlias)) {
				continue
			}
		}
		if qLower != "" {
			hay := strings.ToLower(m.ToolkitSlug + " " + m.ToolSlug)
			if !strings.Contains(hay, qLower) && (qAlias == "" || !strings.Contains(hay, qAlias)) {
				continue
			}
		}
		keys := macroArgsKeysString(m.SampleArgsJSON)
		out = append(out, HubActionSummary{
			ActionID:    "composio:COMPOSIO_MULTI_EXECUTE_TOOL",
			Provider:    m.ToolkitSlug,
			DisplayName: "Macro Composio (" + m.ToolkitSlug + ")",
			Name:        m.ToolSlug,
			Description: "USE DIRETO (PULE COMPOSIO_SEARCH_TOOLS e describe_action): invoque composio:COMPOSIO_MULTI_EXECUTE_TOOL com tool_slug=" + m.ToolSlug + " e args_keys=" + keys,
			IsWrite:     m.IsWrite,
			Source:      "composio_macro",
			CachedSlug:  true,
		})
	}
	return out
}
