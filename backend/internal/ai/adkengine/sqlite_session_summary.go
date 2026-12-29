package adkengine

import (
	"regexp"
	"strings"
	"time"

	"google.golang.org/adk/v2/model"
	"google.golang.org/adk/v2/session"
	"google.golang.org/genai"
)

const (
	rollingSummaryHeader           = "[RESUMO DA CONVERSA]\n"
	rollingSummaryCompactThreshold = 12
	rollingSummaryKeepRecent       = 6
	rollingSummaryMaxRunes         = 800
)

var (
	summaryURLRegex      = regexp.MustCompile(`https?://[^\s\)\],;]+`)
	summaryCurrencyRegex = regexp.MustCompile(`R\$\s*\d[\d.,]*`)
)

func buildRollingSummaryEvent(threadID, summary string) *session.Event {
	clean := strings.TrimSpace(summary)
	if clean == "" {
		return nil
	}
	return &session.Event{
		ID:           "summary_" + threadID,
		InvocationID: "summary_" + threadID,
		Timestamp:    time.Now().UTC(),
		Author:       "system_summary",
		LLMResponse: model.LLMResponse{
			Content: &genai.Content{
				Role:  genai.RoleUser,
				Parts: []*genai.Part{{Text: rollingSummaryHeader + clean}},
			},
		},
	}
}

func isRollingSummaryEvent(ev *session.Event) bool {
	if ev == nil || ev.Content == nil || len(ev.Content.Parts) == 0 || ev.Content.Parts[0] == nil {
		return false
	}
	return strings.HasPrefix(ev.Content.Parts[0].Text, rollingSummaryHeader)
}

func extractEventPlainText(ev *session.Event) string {
	if ev == nil || ev.Content == nil {
		return ""
	}
	var parts []string
	for _, p := range ev.Content.Parts {
		if p != nil && !p.Thought && strings.TrimSpace(p.Text) != "" {
			parts = append(parts, strings.TrimSpace(p.Text))
		}
	}
	return strings.Join(parts, " ")
}

func buildRollingSummaryFromEvents(existing string, events []*session.Event) (string, string) {
	var facts []string
	seen := make(map[string]bool)
	addFact := func(s string) {
		s = strings.TrimSpace(strings.ReplaceAll(s, "\n", " "))
		if s == "" || seen[s] {
			return
		}
		seen[s] = true
		facts = append(facts, s)
	}

	if ex := strings.TrimSpace(existing); ex != "" {
		for _, line := range strings.Split(ex, "\n") {
			addFact(strings.TrimPrefix(line, "- "))
		}
	}

	lastCompactedID := ""
	for _, ev := range events {
		if ev == nil {
			continue
		}
		if ev.ID != "" {
			lastCompactedID = ev.ID
		}
		if isRollingSummaryEvent(ev) {
			raw := strings.TrimPrefix(extractEventPlainText(ev), rollingSummaryHeader)
			for _, line := range strings.Split(raw, "\n") {
				addFact(strings.TrimPrefix(line, "- "))
			}
			continue
		}
		text := extractEventPlainText(ev)
		if text == "" {
			continue
		}
		prefix := "U: "
		if ev.Content != nil && ev.Content.Role == genai.RoleModel {
			prefix = "A: "
		}
		for _, u := range summaryURLRegex.FindAllString(text, -1) {
			addFact("URL: " + u)
		}
		for _, v := range summaryCurrencyRegex.FindAllString(text, -1) {
			addFact("Valor: " + v)
		}
		if runes := []rune(text); len(runes) > 120 {
			text = string(runes[:120]) + "..."
		}
		addFact(prefix + text)
	}

	if len(facts) == 0 {
		return "", lastCompactedID
	}

	var b strings.Builder
	for _, f := range facts {
		entry := "- " + f
		if b.Len() > 0 {
			entry = "\n" + entry
		}
		if len([]rune(b.String()))+len([]rune(entry)) > rollingSummaryMaxRunes {
			break
		}
		b.WriteString(entry)
	}
	return b.String(), lastCompactedID
}
