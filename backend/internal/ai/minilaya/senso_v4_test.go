package minilaya

import (
	"strings"
	"testing"
)

func TestEvaluateSensoV4_UnifiedPrecedenceAndSlangFix(t *testing.T) {
	base := TurnDecision{
		Ready:              true,
		AmbiguityScore:     3,
		InvestigateSources: map[string]float32{"finance": 0.99},
		UserRegister:       "urgent",
		ActionRisk:         "external_or_financial",
		EffortTier:         "investigative_agent",
	}
	senso := SensoDecision{
		Ready:             true,
		ModelTier:         "reasoning",
		FrustrationRepair: false,
	}

	got := EvaluateSensoV4(base, senso, "Mano, dá boa comprar um tênis de 600 em 3x?")
	if got.UserRegister != "slang" {
		t.Fatalf("esperava register=slang para 'Mano, ...', obteve %q", got.UserRegister)
	}
	if got.EffortTier != "deep_reasoning" || got.ModelTier != "reasoning" {
		t.Fatalf("esperava precedência unificada deep_reasoning/reasoning, obteve %s/%s", got.EffortTier, got.ModelTier)
	}
	block := got.FormatUnifiedBlock([]string{"Saldo livre atual: R$ 1.850,00"})
	if !strings.Contains(block, "VITO SENSO v4") {
		t.Fatalf("bloco unificado inválido: %s", block)
	}
	if strings.Contains(block, "Mini-Laya v2") {
		t.Fatalf("bloco não deve duplicar cabeçalho legado Mini-Laya v2: %s", block)
	}

	// Urgência real continua sendo urgent mesmo com gíria
	gotUrgent := EvaluateSensoV4(base, senso, "Mano, urgente, manda isso agora!")
	if gotUrgent.UserRegister != "urgent" {
		t.Fatalf("urgência real deveria permanecer urgent, obteve %q", gotUrgent.UserRegister)
	}
}
