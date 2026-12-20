package adkengine

import (
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

type integrationCardMeta struct {
	Provider string
	Label    string
}

var integrationPrefixes = []struct {
	prefix string
	meta   integrationCardMeta
}{
	{prefix: "google_maps", meta: integrationCardMeta{Provider: "google_maps", Label: "Google Maps"}},
	{prefix: "maps", meta: integrationCardMeta{Provider: "google_maps", Label: "Google Maps"}},
	{prefix: "google_drive", meta: integrationCardMeta{Provider: "google_drive", Label: "Google Drive"}},
	{prefix: "gdrive", meta: integrationCardMeta{Provider: "google_drive", Label: "Google Drive"}},
	{prefix: "notion", meta: integrationCardMeta{Provider: "notion", Label: "Notion"}},
	{prefix: "trello", meta: integrationCardMeta{Provider: "trello", Label: "Trello"}},
	{prefix: "slack", meta: integrationCardMeta{Provider: "slack", Label: "Slack"}},
	{prefix: "outlook", meta: integrationCardMeta{Provider: "outlook", Label: "Outlook"}},
	{prefix: "linear", meta: integrationCardMeta{Provider: "linear", Label: "Linear"}},
	{prefix: "telegram", meta: integrationCardMeta{Provider: "telegram", Label: "Telegram"}},
	{prefix: "gmail", meta: integrationCardMeta{Provider: "gmail", Label: "Gmail"}},
	{prefix: "composio", meta: integrationCardMeta{Provider: "composio", Label: "Integração"}},
	{prefix: "connected_apps", meta: integrationCardMeta{Provider: "connected_app", Label: "Integração"}},
}

var integrationWritePrefixes = []string{
	"create_",
	"update_",
	"send_",
	"post_",
	"add_",
	"delete_",
	"archive_",
	"move_",
	"execute_",
	"invoke_",
	"run_",
	"upsert_",
	"append_",
	"reply_",
}

func resolveIntegrationCardMeta(toolsetName, operation string) (integrationCardMeta, bool) {
	candidates := []string{
		strings.ToLower(strings.TrimSpace(toolsetName)),
		strings.ToLower(strings.TrimSpace(operation)),
	}
	for _, cand := range candidates {
		if cand == "" {
			continue
		}
		for _, entry := range integrationPrefixes {
			if cand == entry.prefix || strings.HasPrefix(cand, entry.prefix+"_") || strings.Contains(cand, entry.prefix) {
				return entry.meta, true
			}
		}
	}
	return integrationCardMeta{}, false
}

func isIntegrationWriteOp(operation, toolsetName string) bool {
	opLower := strings.ToLower(strings.TrimSpace(operation))
	for _, prefix := range integrationWritePrefixes {
		if strings.HasPrefix(opLower, prefix) {
			return true
		}
	}
	// Caso a operação venha prefixada pelo provider (ex.: notion_create_page)
	for _, entry := range integrationPrefixes {
		trimmed := strings.TrimPrefix(opLower, entry.prefix+"_")
		if trimmed != opLower {
			for _, prefix := range integrationWritePrefixes {
				if strings.HasPrefix(trimmed, prefix) {
					return true
				}
			}
		}
	}
	_ = toolsetName
	return false
}

func truncateCardText(text string, maxRunes int) string {
	clean := strings.Join(strings.Fields(strings.TrimSpace(text)), " ")
	runes := []rune(clean)
	if len(runes) <= maxRunes {
		return clean
	}
	return string(runes[:maxRunes-1]) + "…"
}

// buildIntegrationFallbackCard gera um ChatCard visual de confirmação quando uma ação de integração conclui sem cards próprios.
func buildIntegrationFallbackCard(toolsetName, operation, status string, result map[string]any) (domain.ChatCard, bool) {
	if !strings.EqualFold(status, "COMPLETED") {
		return domain.ChatCard{}, false
	}
	meta, ok := resolveIntegrationCardMeta(toolsetName, operation)
	if !ok || !isIntegrationWriteOp(operation, toolsetName) {
		return domain.ChatCard{}, false
	}
	summary, _ := result["summary_for_llm"].(string)
	if summary == "" {
		summary, _ = result["result"].(string)
	}
	trimmedSummary := strings.TrimSpace(summary)
	if strings.HasPrefix(trimmedSummary, "{") || strings.HasPrefix(trimmedSummary, "[") {
		summary = ""
	}
	subtitle := truncateCardText(summary, 90)
	if subtitle == "" {
		subtitle = fmt.Sprintf("Ação executada em %s", meta.Label)
	}
	title := fmt.Sprintf("Ação concluída no %s", meta.Label)
	return domain.ChatCard{
		ID:          fmt.Sprintf("int-%s-%s", meta.Provider, strings.ToLower(strings.TrimSpace(operation))),
		Type:        "integration",
		Title:       title,
		Subtitle:    subtitle,
		ActionLabel: "Abrir integrações",
		ActionValue: meta.Provider,
	}, true
}
