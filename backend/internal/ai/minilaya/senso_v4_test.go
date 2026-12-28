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

func TestEvaluateSensoV4_ReadOnlyQueryAndIntegrationMention(t *testing.T) {
	baseReadOnly := TurnDecision{
		Ready:      true,
		ActionRisk: "reversible_write",
		EffortTier: "fast_chat",
	}
	got := EvaluateSensoV4(baseReadOnly, SensoDecision{Ready: true, ModelTier: "fast"}, "só consulta, não cria nada, quais reuniões tenho hoje?")
	if got.ActionRisk != "read_only" {
		t.Fatalf("esperava ActionRisk=read_only para consulta explícita, obteve %q", got.ActionRisk)
	}

	gotFinReadOnly := EvaluateSensoV4(
		TurnDecision{Ready: true, ActionRisk: "external_or_financial", EffortTier: "fast_chat"},
		SensoDecision{Ready: true, ModelTier: "fast"},
		"Só consulta, não cria nada: qual meu saldo livre?",
	)
	if gotFinReadOnly.ActionRisk != "read_only" {
		t.Fatalf("esperava ActionRisk=read_only para consulta financeira explícita, obteve %q", gotFinReadOnly.ActionRisk)
	}

	gotMention := EvaluateSensoV4(
		TurnDecision{Ready: true, EffortTier: "fast_chat", ActionRisk: "read_only"},
		SensoDecision{Ready: true, ModelTier: "fast"},
		"[Usar integração: Google Meet (googlemeet)] cria um link pra reunião",
	)
	if gotMention.EffortTier != "deep_reasoning" || gotMention.ModelTier != "reasoning" {
		t.Fatalf("esperava promoção para deep_reasoning/reasoning com @menção explícita, obteve %s/%s", gotMention.EffortTier, gotMention.ModelTier)
	}
}

func TestSensoV4Runtime_NilSensoEngine(t *testing.T) {
	rt := NewSensoV4Runtime(nil, nil)
	if rt.Ready() {
		t.Fatalf("esperava Ready=false quando Base e Senso são nil")
	}
	dec := rt.Evaluate("só consulta, não cria nada, quais reuniões tenho hoje?", "app_mobile", MultiTurnContext{})
	if dec.Ready {
		t.Fatalf("esperava dec.Ready=false quando Base e Senso são nil")
	}
	if emb := rt.Embed("teste"); emb != nil {
		t.Fatalf("esperava Embed=nil quando Base é nil, obteve len=%d", len(emb))
	}
}
