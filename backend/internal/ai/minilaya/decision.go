package minilaya

import (
	"strings"
)

// DefaultInvestigateThreshold define a probabilidade mínima para ativar uma fonte investigativa read-only.
const DefaultInvestigateThreshold = float32(0.55)

// InvestigateSourceNames lista os cabeçotes de investigação pré-turno do Mini-Laya v2.
var InvestigateSourceNames = []string{"calendar", "gmail", "whatsapp", "finance", "tasks", "memory"}

// TurnSignal encapsula os sinais leves de entrada para a avaliação local (< 1 ms, R$ 0,00).
type TurnSignal struct {
	Text          string
	Channel       string
	ScreenContext string
}

// TurnDecision resume a decisão calibrada do Mini-Laya v2 antes da chamada ao LLM.
type TurnDecision struct {
	Ready              bool
	AmbiguityScore     float32            // 1 (claro) .. 4 (ambíguo/exige opções)
	InvestigateSources map[string]float32 // calendar, gmail, whatsapp, finance, tasks, memory
	UserRegister       string             // formal | casual | slang | urgent | playful
	RegisterConfidence float32
	ActionRisk         string // read_only | reversible_write | external_or_financial
	RiskConfidence     float32
	EffortTier         string // fast_chat | investigative_agent | deep_reasoning
}

// NeedsInvestigation informa se há fonte de leitura recomendada acima do limiar.
func (d TurnDecision) NeedsInvestigation(threshold float32) bool {
	if threshold <= 0 {
		threshold = DefaultInvestigateThreshold
	}
	for _, p := range d.InvestigateSources {
		if p >= threshold {
			return true
		}
	}
	return false
}

// TopInvestigateSources retorna as fontes ordenadas que atingiram o limiar mínimo.
func (d TurnDecision) TopInvestigateSources(threshold float32) []string {
	if threshold <= 0 {
		threshold = DefaultInvestigateThreshold
	}
	var out []string
	for _, src := range InvestigateSourceNames {
		if p, ok := d.InvestigateSources[src]; ok && p >= threshold {
			out = append(out, src)
		}
	}
	return out
}

// EvaluateTurn executa todos os cabeçotes cognitivos v2 do Mini-Laya localmente em < 1 ms.
func EvaluateTurn(eng DecisionEngine, sig TurnSignal) TurnDecision {
	out := TurnDecision{
		InvestigateSources: map[string]float32{},
		UserRegister:       "casual",
		ActionRisk:         "read_only",
		EffortTier:         "fast_chat",
	}
	if eng == nil || !eng.Ready() || strings.TrimSpace(sig.Text) == "" {
		return out
	}

	out.Ready = true
	meta := MetaFeatures{Channel: sig.Channel}

	var effRes ChoiceResult
	if concrete, ok := eng.(*Engine); ok {
		vec := concrete.buildInput280(sig.Text, sig.Channel)
		out.AmbiguityScore, _ = concrete.scoreVec("ambiguity", &vec)
		regRes := concrete.chooseVec("register", &vec)
		if regRes.Label != "" {
			out.UserRegister = regRes.Label
			out.RegisterConfidence = regRes.Confidence
		}
		riskRes := concrete.chooseVec("action_risk", &vec)
		if riskRes.Label != "" {
			out.ActionRisk = riskRes.Label
			out.RiskConfidence = riskRes.Confidence
		}
		for _, src := range InvestigateSourceNames {
			_, prob := concrete.decideVec("investigate", src, &vec)
			if prob > 0 {
				out.InvestigateSources[src] = prob
			}
		}
		effRes = concrete.chooseVec("effort", &vec)
	} else {
		out.AmbiguityScore, _ = eng.Score("ambiguity", sig.Text, meta)
		regRes := eng.Choose("register", sig.Text, meta)
		if regRes.Label != "" {
			out.UserRegister = regRes.Label
			out.RegisterConfidence = regRes.Confidence
		}
		riskRes := eng.Choose("action_risk", sig.Text, meta)
		if riskRes.Label != "" {
			out.ActionRisk = riskRes.Label
			out.RiskConfidence = riskRes.Confidence
		}
		for _, src := range InvestigateSourceNames {
			_, prob := eng.DecideIn("investigate", src, sig.Text, meta)
			if prob > 0 {
				out.InvestigateSources[src] = prob
			}
		}
		effRes = eng.Choose("effort", sig.Text, meta)
	}
	switch {
	case effRes.Label == "high":
		out.EffortTier = "deep_reasoning"
	case out.AmbiguityScore >= 2.5 || out.NeedsInvestigation(DefaultInvestigateThreshold) || effRes.Label == "med":
		out.EffortTier = "investigative_agent"
	default:
		out.EffortTier = "fast_chat"
	}
	return out
}
