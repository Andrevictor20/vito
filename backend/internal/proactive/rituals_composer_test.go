package proactive

import (
	"strings"
	"testing"
)

func TestRitualBuildMorningBriefing(t *testing.T) {
	calm := BuildMorningBriefing(nil, []string{"  "}, nil)
	if calm.Title == "" || !strings.Contains(strings.ToLower(calm.Summary), "tranquilo") {
		t.Fatalf("unexpected calm briefing: %+v", calm)
	}
	if len(calm.Actions) != 0 {
		t.Fatalf("expected no actions for calm briefing, got %d", len(calm.Actions))
	}

	busy := BuildMorningBriefing(
		[]string{"Call 10h vs Dentista 10h"},
		[]string{"Energia R$ 210"},
		[]string{"Fechar relatório Q4", "Responder Ana", "Revisar PR", "Extra"},
	)
	if !strings.Contains(busy.Summary, "Conflitos (1)") || !strings.Contains(busy.Summary, "Contas de hoje (1)") {
		t.Fatalf("summary missing expected sections: %q", busy.Summary)
	}
	if !strings.Contains(busy.Summary, "(+1)") {
		t.Fatalf("expected compact overflow marker in summary: %q", busy.Summary)
	}
	if len(busy.Actions) != 3 {
		t.Fatalf("expected 3 focused actions, got %d", len(busy.Actions))
	}
}

func TestRitualBuildWeeklyReview(t *testing.T) {
	card := BuildWeeklyReview(
		[]string{"Organizar pasta fiscal", "Atualizar orçamento"},
		[]string{"Delivery +45%"},
		[]string{"Consulta terça 14h"},
	)

	if card.Title != "Revisão semanal" {
		t.Fatalf("title = %q, want %q", card.Title, "Revisão semanal")
	}
	if !strings.Contains(card.Summary, "Tarefas em aberto (2)") || !strings.Contains(card.Summary, "Gastos fora do padrão (1)") {
		t.Fatalf("unexpected summary: %q", card.Summary)
	}

	wantLabels := []string{"Reagendar", "Arquivar", "Ajustar"}
	if len(card.Actions) != len(wantLabels) {
		t.Fatalf("got %d actions, want %d", len(card.Actions), len(wantLabels))
	}
	for i, want := range wantLabels {
		if card.Actions[i].Label != want {
			t.Fatalf("action[%d].Label = %q, want %q", i, card.Actions[i].Label, want)
		}
	}
}
