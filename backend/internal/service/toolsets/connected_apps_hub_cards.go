package toolsets

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

var defaultDisplayLocation = func() *time.Location {
	if loc, err := time.LoadLocation("America/Sao_Paulo"); err == nil {
		return loc
	}
	return time.FixedZone("BRT", -3*3600)
}()

type hubCallOutcome struct {
	ActionID string `json:"action_id"`
	Result   any    `json:"result,omitempty"`
	Error    string `json:"error,omitempty"`
}

var (
	hubHTMLTagRe = regexp.MustCompile(`<[^>]+>`)
	hubURLRe     = regexp.MustCompile(`https?://\S{40,}`)
	hubSpacesRe  = regexp.MustCompile(`\s+`)
)

// extractHubOutcomeCards converte retornos bem-sucedidos de integrações conectadas em ChatCards visuais.
func extractHubOutcomeCards(outcomes []hubCallOutcome, calls []hubInvokeCall) []domain.ChatCard {
	var cards []domain.ChatCard
	seenIDs := make(map[string]bool)
	addCard := func(c domain.ChatCard) {
		if c.ID != "" && seenIDs[c.ID] {
			return
		}
		if c.ID != "" {
			seenIDs[c.ID] = true
		}
		cards = append(cards, c)
	}

	for i, outcome := range outcomes {
		if strings.TrimSpace(outcome.Error) != "" {
			continue
		}
		actionUpper := strings.ToUpper(strings.TrimSpace(outcome.ActionID))
		if isComposioDiscoveryMetaAction(actionUpper) {
			continue
		}

		var params map[string]any
		if i < len(calls) {
			params = calls[i].Params
		}

		if strings.Contains(actionUpper, "COMPOSIO_MULTI_EXECUTE_TOOL") {
			subTools := extractMultiExecuteTools(params)
			if emitted := extractCardsForSubTools(subTools, outcome.Result); len(emitted) > 0 {
				for _, c := range emitted {
					addCard(c)
				}
				continue
			}
		}

		if card, ok := extractCardForAction(outcome.ActionID, params, outcome.Result); ok {
			addCard(card)
		}
	}
	return cards
}

func isComposioDiscoveryMetaAction(actionUpper string) bool {
	return strings.Contains(actionUpper, "COMPOSIO_SEARCH_TOOLS") ||
		strings.Contains(actionUpper, "COMPOSIO_GET_TOOL_SCHEMAS") ||
		strings.Contains(actionUpper, "COMPOSIO_MANAGE_CONNECTIONS")
}

type hubSubToolCall struct {
	Slug   string
	Params map[string]any
}

func extractMultiExecuteTools(params map[string]any) []hubSubToolCall {
	if len(params) == 0 {
		return nil
	}
	rawTools, ok := params["tools"].([]any)
	if !ok {
		return nil
	}
	out := make([]hubSubToolCall, 0, len(rawTools))
	for _, item := range rawTools {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		slug, _ := m["tool_slug"].(string)
		if strings.TrimSpace(slug) == "" {
			slug, _ = m["name"].(string)
		}
		args, _ := m["arguments"].(map[string]any)
		if args == nil {
			args, _ = m["params"].(map[string]any)
		}
		out = append(out, hubSubToolCall{Slug: strings.TrimSpace(slug), Params: args})
	}
	return out
}

func extractCardsForSubTools(subTools []hubSubToolCall, result any) []domain.ChatCard {
	parsedResults := extractMultiExecuteResultItems(result)
	var cards []domain.ChatCard
	for idx, st := range subTools {
		subRes := result
		if len(parsedResults) > 0 {
			if item, found := findSubToolResultItem(parsedResults, idx, st.Slug); found {
				if isSubToolResultFailed(item) {
					continue
				}
				subRes = item
			}
		}
		if card, ok := extractCardForAction(st.Slug, st.Params, subRes); ok {
			cards = append(cards, card)
		}
	}
	return cards
}

func extractMultiExecuteResultItems(result any) []map[string]any {
	var found []map[string]any
	var walk func(node any, depth int)
	walk = func(node any, depth int) {
		if len(found) > 0 || node == nil || depth > 8 {
			return
		}
		switch v := node.(type) {
		case string:
			trimmed := strings.TrimSpace(v)
			if strings.HasPrefix(trimmed, "{") || strings.HasPrefix(trimmed, "[") {
				var decoded any
				if json.Unmarshal([]byte(trimmed), &decoded) == nil {
					walk(decoded, depth+1)
				}
			}
		case map[string]any:
			if raw, ok := v["results"].([]any); ok && len(raw) > 0 {
				items := make([]map[string]any, 0, len(raw))
				for _, r := range raw {
					if m, ok := r.(map[string]any); ok {
						items = append(items, m)
					}
				}
				if len(items) > 0 {
					found = items
					return
				}
			}
			for _, key := range []string{"data", "content", "text", "response"} {
				if child, ok := v[key]; ok {
					walk(child, depth+1)
				}
			}
		case []any:
			for _, item := range v {
				walk(item, depth+1)
			}
		}
	}
	walk(result, 0)
	return found
}

func findSubToolResultItem(items []map[string]any, idx int, slug string) (map[string]any, bool) {
	upperSlug := strings.ToUpper(strings.TrimSpace(slug))
	for _, it := range items {
		if ts, ok := it["tool_slug"].(string); ok && strings.ToUpper(strings.TrimSpace(ts)) == upperSlug {
			return it, true
		}
	}
	if idx >= 0 && idx < len(items) {
		return items[idx], true
	}
	return nil, false
}

func isSubToolResultFailed(item map[string]any) bool {
	if item == nil {
		return false
	}
	if errVal, exists := item["error"]; exists && errVal != nil {
		if s, ok := errVal.(string); !ok || strings.TrimSpace(s) != "" {
			return true
		}
	}
	if resp, ok := item["response"].(map[string]any); ok {
		if succ, exists := resp["successful"].(bool); exists && !succ {
			return true
		}
		if errVal, exists := resp["error"]; exists && errVal != nil {
			if s, ok := errVal.(string); !ok || strings.TrimSpace(s) != "" {
				return true
			}
		}
	}
	return false
}

func extractCardForAction(actionID string, params map[string]any, result any) (domain.ChatCard, bool) {
	upper := strings.ToUpper(strings.TrimSpace(actionID))

	// 1. Gmail leitura -> card gmail_inbox
	if isGmailReadAction(upper) {
		emails := findEmailsInResult(result, 5)
		if len(emails) > 0 {
			label := "1 e-mail encontrado"
			if len(emails) > 1 {
				label = fmt.Sprintf("%d e-mails encontrados", len(emails))
			}
			return domain.ChatCard{
				ID:          "gmail-inbox",
				Type:        "gmail_inbox",
				Title:       "Últimos e-mails",
				Subtitle:    label,
				ActionLabel: "Abrir Gmail",
				ActionValue: "gmail",
				Data: map[string]any{
					"emails": emails,
					"count":  len(emails),
				},
			}, true
		}
		return domain.ChatCard{}, false
	}

	// 2. Gmail envio / rascunho -> card gmail
	if isGmailWriteAction(upper) {
		to := firstNonEmptyString(params, "recipient_email", "to", "recipient")
		subject := firstNonEmptyString(params, "subject", "title")
		if subject == "" {
			subject = "Mensagem no Gmail"
		}
		actionLabel := "Enviado"
		subtitle := "E-mail enviado via Gmail"
		if strings.Contains(upper, "DRAFT") {
			actionLabel = "Rascunho"
			subtitle = "Rascunho criado no Gmail"
		}
		if to != "" {
			subtitle = "Para: " + to
		}
		return domain.ChatCard{
			ID:          fmt.Sprintf("gmail-composio-%s", strings.ToLower(strings.ReplaceAll(upper, ":", "-"))),
			Type:        "gmail",
			Title:       subject,
			Subtitle:    subtitle,
			ActionLabel: actionLabel,
			ActionValue: "gmail",
		}, true
	}

	// 3. Leituras genéricas (não-Gmail) não emitem card ruidoso "Atualizado no..." / "Ação concluída no..."
	if isReadOnlyComposioToolSlug(upper) {
		return domain.ChatCard{}, false
	}

	// 4. Google Docs / Sheets / Drive / Slides (apenas ações de escrita)
	if strings.Contains(upper, "GOOGLEDOCS_") {
		return buildWorkspaceHubCard("gdocs", "Google Docs", "google_drive", params, result), true
	}
	if strings.Contains(upper, "GOOGLESHEETS_") {
		return buildWorkspaceHubCard("gsheets", "Google Sheets", "google_drive", params, result), true
	}
	if strings.Contains(upper, "GOOGLESLIDES_") {
		return buildWorkspaceHubCard("integration", "Google Slides", "googleslides", params, result), true
	}
	if strings.Contains(upper, "GOOGLEDRIVE_") {
		return buildWorkspaceHubCard("integration", "Google Drive", "google_drive", params, result), true
	}

	// 5. Outras integrações conectadas (apenas ações de escrita)
	provider, label := detectHubIntegrationProvider(upper)
	if provider == "" {
		return domain.ChatCard{}, false
	}
	return domain.ChatCard{
		ID:          fmt.Sprintf("int-%s-%s", provider, sanitizeIDSegment(actionID)),
		Type:        "integration",
		Title:       fmt.Sprintf("Ação concluída no %s", label),
		Subtitle:    fmt.Sprintf("Consulta ou atualização executada em %s", label),
		ActionLabel: "Abrir integrações",
		ActionValue: provider,
	}, true
}

func isGmailReadAction(upper string) bool {
	return strings.Contains(upper, "GMAIL_FETCH") ||
		strings.Contains(upper, "GMAIL_LIST") ||
		strings.Contains(upper, "GMAIL_GET") ||
		strings.Contains(upper, "GMAIL_SEARCH")
}

func isGmailWriteAction(upper string) bool {
	return strings.Contains(upper, "GMAIL_SEND_EMAIL") ||
		strings.Contains(upper, "GMAIL_CREATE_EMAIL_DRAFT") ||
		strings.Contains(upper, "GMAIL_REPLY_TO_THREAD")
}

func buildWorkspaceHubCard(cardType, label, actionValue string, params map[string]any, result any) domain.ChatCard {
	title := firstNonEmptyString(params, "title", "name", "document_name", "spreadsheet_title")
	if title == "" {
		title = fmt.Sprintf("Arquivo no %s", label)
	}
	urlStr := findFirstURLInResult(result)
	data := map[string]any{}
	if urlStr != "" {
		data["url"] = urlStr
		actionValue = urlStr
	}
	return domain.ChatCard{
		ID:          fmt.Sprintf("ws-%s-%s", cardType, sanitizeIDSegment(title)),
		Type:        cardType,
		Title:       title,
		Subtitle:    fmt.Sprintf("Atualizado no %s", label),
		ActionLabel: "Abrir " + label,
		ActionValue: actionValue,
		Data:        data,
	}
}

func detectHubIntegrationProvider(upper string) (provider, label string) {
	switch {
	case strings.Contains(upper, "NOTION"):
		return "notion", "Notion"
	case strings.Contains(upper, "SLACK"):
		return "slack", "Slack"
	case strings.Contains(upper, "LINEAR"):
		return "linear", "Linear"
	case strings.Contains(upper, "TRELLO"):
		return "trello", "Trello"
	case strings.Contains(upper, "GITHUB"):
		return "github", "GitHub"
	case strings.Contains(upper, "OUTLOOK"):
		return "outlook", "Outlook"
	case strings.Contains(upper, "TELEGRAM"):
		return "telegram", "Telegram"
	case strings.Contains(upper, "FATHOM"):
		return "fathom", "Fathom"
	case strings.Contains(upper, "GOOGLESLIDES"):
		return "googleslides", "Google Slides"
	default:
		return "", ""
	}
}

func findEmailsInResult(val any, maxItems int) []map[string]any {
	var collected []map[string]any
	seen := make(map[string]bool)
	var walk func(node any, depth int)
	walk = func(node any, depth int) {
		if node == nil || depth > 16 || len(collected) >= maxItems {
			return
		}
		switch v := node.(type) {
		case string:
			trimmed := strings.TrimSpace(v)
			if strings.HasPrefix(trimmed, "{") || strings.HasPrefix(trimmed, "[") {
				var decoded any
				if json.Unmarshal([]byte(trimmed), &decoded) == nil {
					walk(decoded, depth+1)
				}
			}
		case []any:
			for _, item := range v {
				if len(collected) >= maxItems {
					break
				}
				if m, ok := item.(map[string]any); ok {
					if emailItem, ok := parseEmailMap(m); ok {
						key := fmt.Sprintf("%v|%v", emailItem["from"], emailItem["subject"])
						if !seen[key] {
							seen[key] = true
							collected = append(collected, emailItem)
						}
						continue
					}
					walk(m, depth+1)
				} else {
					walk(item, depth+1)
				}
			}
		case map[string]any:
			// Prioriza chaves comuns de listas de mensagens do Gmail / Composio / MCP.
			for _, key := range []string{"messages", "emails", "threads", "items", "data", "results", "response", "content", "text"} {
				if child, exists := v[key]; exists {
					walk(child, depth+1)
				}
			}
			for key, child := range v {
				if key == "messages" || key == "emails" || key == "threads" || key == "items" || key == "data" || key == "results" || key == "response" || key == "content" || key == "text" {
					continue
				}
				walk(child, depth+1)
			}
		}
	}
	walk(val, 0)
	return collected
}

func parseEmailMap(m map[string]any) (map[string]any, bool) {
	subject := firstNonEmptyString(m, "subject", "Subject")
	rawFrom := firstNonEmptyString(m, "sender", "from", "From")
	rawSnippet := firstNonEmptyString(m, "snippet", "preview", "messageText", "body")
	rawDate := firstNonEmptyString(m, "messageTimestamp", "date", "Date", "internalDate")

	if subject == "" && rawFrom == "" {
		return nil, false
	}
	// Evita confundir objetos genéricos que só tenham "id" ou "name" com e-mail.
	if rawSnippet == "" && rawDate == "" && subject == "" {
		return nil, false
	}

	if subject == "" {
		subject = "Sem assunto"
	} else {
		subject = truncateHubText(cleanHubText(subject), 100)
	}
	from := cleanEmailSender(rawFrom)
	snippet := truncateHubText(cleanHubText(rawSnippet), 140)
	dateStr := formatShortEmailDate(rawDate)

	return map[string]any{
		"from":    from,
		"subject": subject,
		"snippet": snippet,
		"date":    dateStr,
	}, true
}

func cleanEmailSender(raw string) string {
	s := strings.TrimSpace(strings.Trim(raw, `"'`))
	if s == "" {
		return "Remetente desconhecido"
	}
	if idx := strings.Index(s, "<"); idx > 0 {
		name := strings.TrimSpace(strings.Trim(strings.TrimSpace(s[:idx]), `"'`))
		if name != "" {
			return name
		}
		if end := strings.Index(s[idx+1:], ">"); end > 0 {
			return strings.TrimSpace(s[idx+1 : idx+1+end])
		}
	}
	return strings.Trim(s, "<>")
}

func cleanHubText(raw string) string {
	if strings.TrimSpace(raw) == "" {
		return ""
	}
	s := hubHTMLTagRe.ReplaceAllString(raw, " ")
	replacer := strings.NewReplacer(
		"&nbsp;", " ",
		"&amp;", "&",
		"&quot;", `"`,
		"&#39;", "'",
		"&lt;", "<",
		"&gt;", ">",
	)
	s = replacer.Replace(s)
	s = hubURLRe.ReplaceAllString(s, "")
	return strings.TrimSpace(hubSpacesRe.ReplaceAllString(s, " "))
}

func formatShortEmailDate(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	// RFC3339 / ISO-8601 com timezone (ex.: 2026-12-21T03:02:06Z) -> converte p/ BRT (America/Sao_Paulo)
	for _, layout := range []string{time.RFC3339Nano, time.RFC3339} {
		if t, err := time.Parse(layout, s); err == nil {
			return t.In(defaultDisplayLocation).Format("02/01 15:04")
		}
	}
	if len(s) >= 16 && s[4] == '-' && s[7] == '-' && (s[10] == 'T' || s[10] == ' ') {
		return fmt.Sprintf("%s/%s %s", s[8:10], s[5:7], s[11:16])
	}
	if len(s) > 20 {
		return s[:20]
	}
	return s
}

func truncateHubText(s string, maxRunes int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= maxRunes {
		return string(r)
	}
	return string(r[:maxRunes-1]) + "…"
}

func firstNonEmptyString(m map[string]any, keys ...string) string {
	for _, k := range keys {
		if v, ok := m[k].(string); ok && strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func findFirstURLInResult(val any) string {
	var found string
	var walk func(node any, depth int)
	walk = func(node any, depth int) {
		if found != "" || node == nil || depth > 10 {
			return
		}
		switch v := node.(type) {
		case map[string]any:
			for _, k := range []string{"url", "documentUrl", "spreadsheetUrl", "webViewLink", "link"} {
				if s, ok := v[k].(string); ok && strings.HasPrefix(s, "https://") {
					found = s
					return
				}
			}
			for _, child := range v {
				walk(child, depth+1)
			}
		case []any:
			for _, item := range v {
				walk(item, depth+1)
			}
		}
	}
	walk(val, 0)
	return found
}

func sanitizeIDSegment(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = strings.NewReplacer(":", "-", "_", "-", " ", "-").Replace(s)
	if len(s) > 32 {
		s = s[:32]
	}
	return s
}
