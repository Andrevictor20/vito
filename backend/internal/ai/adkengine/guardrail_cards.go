package adkengine

import (
	"encoding/json"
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
	{prefix: "googlemaps", meta: integrationCardMeta{Provider: "google_maps", Label: "Google Maps"}},
	{prefix: "maps", meta: integrationCardMeta{Provider: "google_maps", Label: "Google Maps"}},
	{prefix: "google_calendar", meta: integrationCardMeta{Provider: "google_calendar", Label: "Google Agenda"}},
	{prefix: "googlecalendar", meta: integrationCardMeta{Provider: "google_calendar", Label: "Google Agenda"}},
	{prefix: "google_drive", meta: integrationCardMeta{Provider: "google_drive", Label: "Google Drive"}},
	{prefix: "googledrive", meta: integrationCardMeta{Provider: "google_drive", Label: "Google Drive"}},
	{prefix: "gdrive", meta: integrationCardMeta{Provider: "google_drive", Label: "Google Drive"}},
	{prefix: "google_docs", meta: integrationCardMeta{Provider: "google_docs", Label: "Google Docs"}},
	{prefix: "googledocs", meta: integrationCardMeta{Provider: "google_docs", Label: "Google Docs"}},
	{prefix: "google_sheets", meta: integrationCardMeta{Provider: "google_sheets", Label: "Google Sheets"}},
	{prefix: "googlesheets", meta: integrationCardMeta{Provider: "google_sheets", Label: "Google Sheets"}},
	{prefix: "google_meet", meta: integrationCardMeta{Provider: "google_meet", Label: "Google Meet"}},
	{prefix: "googlemeet", meta: integrationCardMeta{Provider: "google_meet", Label: "Google Meet"}},
	{prefix: "notion", meta: integrationCardMeta{Provider: "notion", Label: "Notion"}},
	{prefix: "trello", meta: integrationCardMeta{Provider: "trello", Label: "Trello"}},
	{prefix: "slack", meta: integrationCardMeta{Provider: "slack", Label: "Slack"}},
	{prefix: "outlook", meta: integrationCardMeta{Provider: "outlook", Label: "Outlook"}},
	{prefix: "linear", meta: integrationCardMeta{Provider: "linear", Label: "Linear"}},
	{prefix: "telegram", meta: integrationCardMeta{Provider: "telegram", Label: "Telegram"}},
	{prefix: "whatsapp", meta: integrationCardMeta{Provider: "whatsapp", Label: "WhatsApp"}},
	{prefix: "gmail", meta: integrationCardMeta{Provider: "gmail", Label: "Gmail"}},
	{prefix: "github", meta: integrationCardMeta{Provider: "github", Label: "GitHub"}},
	{prefix: "jira", meta: integrationCardMeta{Provider: "jira", Label: "Jira"}},
	{prefix: "hubspot", meta: integrationCardMeta{Provider: "hubspot", Label: "HubSpot"}},
	{prefix: "canva", meta: integrationCardMeta{Provider: "canva", Label: "Canva"}},
	{prefix: "figma", meta: integrationCardMeta{Provider: "figma", Label: "Figma"}},
	{prefix: "discord", meta: integrationCardMeta{Provider: "discord", Label: "Discord"}},
	{prefix: "asana", meta: integrationCardMeta{Provider: "asana", Label: "Asana"}},
	{prefix: "clickup", meta: integrationCardMeta{Provider: "clickup", Label: "ClickUp"}},
	{prefix: "todoist", meta: integrationCardMeta{Provider: "todoist", Label: "Todoist"}},
	{prefix: "zoom", meta: integrationCardMeta{Provider: "zoom", Label: "Zoom"}},
	{prefix: "miro", meta: integrationCardMeta{Provider: "miro", Label: "Miro"}},
	{prefix: "airtable", meta: integrationCardMeta{Provider: "airtable", Label: "Airtable"}},
	{prefix: "stripe", meta: integrationCardMeta{Provider: "stripe", Label: "Stripe"}},
	{prefix: "fathom", meta: integrationCardMeta{Provider: "fathom", Label: "Fathom"}},
	{prefix: "composio", meta: integrationCardMeta{Provider: "composio", Label: "Integração"}},
	{prefix: "connected_apps", meta: integrationCardMeta{Provider: "connected_app", Label: "Integração"}},
}

// decodeChatCards aceita tanto []domain.ChatCard direto quanto slices genéricos ([]any).
func decodeChatCards(raw any) []domain.ChatCard {
	if raw == nil {
		return nil
	}
	if cards, ok := raw.([]domain.ChatCard); ok {
		return cards
	}
	if card, ok := raw.(domain.ChatCard); ok {
		return []domain.ChatCard{card}
	}
	buf, err := json.Marshal(raw)
	if err != nil {
		return nil
	}
	var out []domain.ChatCard
	if err := json.Unmarshal(buf, &out); err != nil {
		return nil
	}
	return out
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
	// Se for hub/composio genérico, tenta identificar o provedor real pelo resumo retornado
	if (meta.Provider == "composio" || meta.Provider == "connected_app") && summary != "" {
		lowSum := strings.ToLower(summary)
		for _, entry := range integrationPrefixes {
			if entry.prefix == "composio" || entry.prefix == "connected_apps" {
				continue
			}
			if strings.Contains(lowSum, entry.prefix) {
				meta = entry.meta
				break
			}
		}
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
		Data: map[string]any{
			"provider":     meta.Provider,
			"label":        meta.Label,
			"status_label": "CONCLUÍDO",
		},
	}, true
}
