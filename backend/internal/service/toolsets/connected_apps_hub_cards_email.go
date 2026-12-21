package toolsets

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

var defaultDisplayLocation = func() *time.Location {
	if loc, err := time.LoadLocation("America/Sao_Paulo"); err == nil {
		return loc
	}
	return time.FixedZone("BRT", -3*3600)
}()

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
