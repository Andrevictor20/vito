package adkengine

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"

	"github.com/andrevmp/vito/backend/internal/ai/sandbox"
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
	{prefix: "circleback", meta: integrationCardMeta{Provider: "circleback_mcp", Label: "Circleback"}},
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
	rawSummaryLower := strings.ToLower(strings.TrimSpace(summary))
	trimmedSummary := strings.TrimSpace(summary)
	if strings.HasPrefix(trimmedSummary, "{") || strings.HasPrefix(trimmedSummary, "[") {
		summary = ""
	}
	// Evita poluir o chat com card genérico "Ação concluída no Integração" em buscas/leituras via hub_invoke_actions.
	if strings.EqualFold(strings.TrimSpace(operation), "invoke_actions") {
		readMarkers := []string{"_search", "_list", "_get", "_fetch", "search_meetings", "composio_search_tools"}
		for _, marker := range readMarkers {
			if strings.Contains(rawSummaryLower, marker) {
				return domain.ChatCard{}, false
			}
		}
	}
	// Se for hub/composio genérico, tenta identificar o provedor real pelo resumo retornado
	if (meta.Provider == "composio" || meta.Provider == "connected_app") && rawSummaryLower != "" {
		for _, entry := range integrationPrefixes {
			if entry.prefix == "composio" || entry.prefix == "connected_apps" {
				continue
			}
			if strings.Contains(rawSummaryLower, entry.prefix) {
				meta = entry.meta
				break
			}
		}
	}
	if strings.EqualFold(strings.TrimSpace(operation), "invoke_actions") && meta.Provider == "connected_app" {
		return domain.ChatCard{}, false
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

// AddCards adiciona cards ao TurnCollector evitando duplicatas por (type, id) ou (type, title).
func (c *TurnCollector) AddCards(cards []domain.ChatCard) {
	if c == nil || len(cards) == 0 {
		return
	}
	seen := make(map[string]bool, len(c.Cards))
	for _, existing := range c.Cards {
		seen[chatCardDedupKey(existing)] = true
	}
	for _, card := range cards {
		key := chatCardDedupKey(card)
		if seen[key] {
			continue
		}
		seen[key] = true
		c.Cards = append(c.Cards, card)
	}
}

func chatCardDedupKey(card domain.ChatCard) string {
	t := strings.ToLower(strings.TrimSpace(card.Type))
	if id := strings.TrimSpace(card.ID); id != "" {
		return t + ":" + id
	}
	return t + ":" + strings.TrimSpace(card.Title) + ":" + strings.TrimSpace(card.Subtitle)
}

var (
	htmlFencedBlockRe = regexp.MustCompile("(?is)```html\\s*\\n([\\s\\S]*?)```")
	htmlTitleTagRe    = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)
	htmlTagHintRe     = regexp.MustCompile(`(?is)<(?:div|section|header|main|footer|style|script|body|h1|form|table)\b`)
)

// PromoteHTMLCodeBlockToArtifact converte automaticamente blocos ```html substanciais em um card `artifact`
// quando a LLM despejou o código direto no texto em vez de chamar `sandbox_create_artifact`.
func PromoteHTMLCodeBlockToArtifact(finalAnswer string, existingCards []domain.ChatCard) (string, []domain.ChatCard) {
	if strings.TrimSpace(finalAnswer) == "" {
		return finalAnswer, existingCards
	}
	for _, c := range existingCards {
		if strings.EqualFold(strings.TrimSpace(c.Type), "artifact") {
			return finalAnswer, existingCards
		}
	}
	loc := htmlFencedBlockRe.FindStringSubmatchIndex(finalAnswer)
	if len(loc) < 4 {
		return finalAnswer, existingCards
	}
	htmlCode := strings.TrimSpace(finalAnswer[loc[2]:loc[3]])
	low := strings.ToLower(htmlCode)
	isFullDoc := strings.Contains(low, "<!doctype html") || strings.Contains(low, "<html")
	isSubstantial := len(htmlCode) >= 250 && htmlTagHintRe.MatchString(htmlCode)
	if !isFullDoc && !isSubstantial {
		return finalAnswer, existingCards
	}

	title := "Página Interativa"
	if tm := htmlTitleTagRe.FindStringSubmatch(htmlCode); len(tm) > 1 {
		if clean := strings.TrimSpace(tm[1]); clean != "" {
			title = clean
		}
	}

	card, err := sandbox.BuildArtifactCard(sandbox.ArtifactInput{
		Title:       title,
		Kind:        "html",
		Code:        htmlCode,
		Description: "Site interativo pronto para visualização",
	})
	if err != nil {
		return finalAnswer, existingCards
	}

	replacement := fmt.Sprintf("Criei o artefato interativo **%s** abaixo — toque para visualizar ou abrir em tela cheia.", title)
	before := strings.TrimRight(finalAnswer[:loc[0]], " \t\r\n")
	after := strings.TrimLeft(finalAnswer[loc[1]:], " \t\r\n")
	var updated strings.Builder
	if before != "" {
		updated.WriteString(before)
		updated.WriteString("\n\n")
	}
	updated.WriteString(replacement)
	if after != "" {
		updated.WriteString("\n\n")
		updated.WriteString(after)
	}
	return strings.TrimSpace(updated.String()), append(existingCards, card)
}

// PersistArtifactCards salva no ArtifactStore qualquer card `artifact` que ainda não tenha `public_url`.
func PersistArtifactCards(ctx context.Context, store *sandbox.ArtifactStore, userID, threadID string, cards []domain.ChatCard) []domain.ChatCard {
	if store == nil || strings.TrimSpace(userID) == "" || len(cards) == 0 {
		return cards
	}
	for i := range cards {
		if !strings.EqualFold(strings.TrimSpace(cards[i].Type), "artifact") {
			continue
		}
		if cards[i].Data == nil {
			cards[i].Data = map[string]any{}
		}
		if pub, _ := cards[i].Data["public_url"].(string); strings.TrimSpace(pub) != "" {
			continue
		}
		code, _ := cards[i].Data["code"].(string)
		if strings.TrimSpace(code) == "" {
			continue
		}
		title, _ := cards[i].Data["title"].(string)
		if strings.TrimSpace(title) == "" {
			title = cards[i].Title
		}
		kind, _ := cards[i].Data["kind"].(string)
		desc, _ := cards[i].Data["description"].(string)
		artID, _ := cards[i].Data["artifact_id"].(string)
		version := 1
		if v, ok := cards[i].Data["version"].(int); ok && v > 0 {
			version = v
		}
		stored, err := store.SaveArtifact(ctx, userID, threadID, sandbox.ArtifactInput{
			ArtifactID:  artID,
			Title:       title,
			Kind:        kind,
			Code:        code,
			Description: desc,
			Version:     version,
		})
		if err != nil || stored == nil {
			continue
		}
		cards[i].ID = "artifact-" + stored.ID
		cards[i].Data["artifact_id"] = stored.ID
		cards[i].Data["share_token"] = stored.ShareToken
		cards[i].Data["public_url"] = stored.PublicURL
		cards[i].Data["version"] = stored.Version
	}
	return cards
}
