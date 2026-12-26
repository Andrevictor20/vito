package handler

import (
	"strings"
	"testing"
)

func TestBuildLiveSystemInstruction_LensesAndPrivacy(t *testing.T) {
	finContent := buildLiveSystemInstruction(SessionInitPayload{
		ScreenContext: "@financas privacy=hidden",
	})
	if finContent == nil || len(finContent.Parts) == 0 {
		t.Fatal("esperava instrução não vazia")
	}
	txt := finContent.Parts[0].Text
	if !strings.Contains(txt, "finance_get_pulse") {
		t.Fatalf("faltou via expressa financeira em: %s", txt)
	}
	if !strings.Contains(strings.ToUpper(txt), "NÃO DITE SALDOS") {
		t.Fatalf("faltou instrução de privacidade em: %s", txt)
	}

	planContent := buildLiveSystemInstruction(SessionInitPayload{
		ScreenContext: "@planos",
	})
	if !strings.Contains(planContent.Parts[0].Text, "agregador de Planos") {
		t.Fatalf("faltou instrução de lente @planos em: %s", planContent.Parts[0].Text)
	}
}
