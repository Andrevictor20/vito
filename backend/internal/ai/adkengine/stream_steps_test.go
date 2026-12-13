package adkengine

import (
	"errors"
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestClassifyToolStep(t *testing.T) {
	cases := []struct {
		tool   string
		domain string
		label  string
	}{
		{"calendar_list_events", "calendar", "Consultando Agenda"},
		{"finance_get_summary", "finance", "Consultando Finanças"},
		{"web_search", "search", "Pesquisando na web"},
		{"whatsapp_send_message", "whatsapp", "Verificando WhatsApp"},
		{"gmail_search", "gmail", "Verificando Gmail"},
		{"todo_create", "tasks", "Organizando Tarefas"},
		{"bot_list_routines", "bots", "Consultando Rotinas"},
		{"memory_recall", "memory", "Lembrando preferências"},
	}
	for _, tc := range cases {
		dom, lbl := ClassifyToolStep(tc.tool)
		if dom != tc.domain || lbl != tc.label {
			t.Errorf("ClassifyToolStep(%q) = (%q, %q), want (%q, %q)", tc.tool, dom, lbl, tc.domain, tc.label)
		}
	}
}

func TestSanitizeStepDetail(t *testing.T) {
	if got := SanitizeStepDetail(map[string]any{"query": "preço passagem SP RJ"}); got != "preço passagem SP RJ" {
		t.Fatalf("unexpected detail: %q", got)
	}
	if got := SanitizeStepDetail(map[string]any{"body": "mensagem privada secreta"}); got != "" {
		t.Fatalf("body must never leak into step detail, got: %q", got)
	}
	if got := SanitizeStepDetail(map[string]any{"query": "Bearer sk-1234567890abcdef"}); got != "" {
		t.Fatalf("secret must be stripped, got: %q", got)
	}
	if got := SanitizeStepDetail(map[string]any{"query": "contato joao@example.com 11987654321"}); strings.Contains(got, "joao@") || strings.Contains(got, "11987654321") {
		t.Fatalf("email/phone must be redacted, got: %q", got)
	}
	long := strings.Repeat("a", 90)
	if got := SanitizeStepDetail(map[string]any{"title": long}); len([]rune(got)) > 60 {
		t.Fatalf("detail must be truncated to <=60 runes, got %d", len([]rune(got)))
	}
}

func TestBuildStepDelta(t *testing.T) {
	start := BuildStepDelta("step_start", "web_search", map[string]any{"query": "melhor celular 2026"}, nil, 0, nil)
	if start.Type != "step_start" || start.Domain != "search" || start.Detail != "melhor celular 2026" {
		t.Fatalf("unexpected start delta: %+v", start)
	}

	done := BuildStepDelta("step_done", "web_search", map[string]any{"query": "melhor celular 2026"}, map[string]any{
		"sources": []domain.SearchSource{{Title: "A"}, {Title: "B"}},
	}, 420, nil)
	if done.Type != "step_done" || done.DurationMs != 420 || done.ResultSummary != "2 fontes" {
		t.Fatalf("unexpected done delta: %+v", done)
	}

	fail := BuildStepDelta("step_error", "web_search", nil, nil, 150, errors.New("timeout"))
	if fail.ResultSummary != "falha" || fail.DurationMs != 150 {
		t.Fatalf("unexpected error delta: %+v", fail)
	}
}
