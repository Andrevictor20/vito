package adkengine

import (
	"strings"

	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
)

const minSensoV4EffortConfidence = float32(0.70)

// SensoV4EffortClassifier implementa EffortClassifier sobre o cabeçote calibrado "effort" do Senso v4 (< 1ms).
type SensoV4EffortClassifier struct {
	engine minilaya.DecisionEngine
}

// NewSensoV4EffortClassifier instancia o classificador de esforço local para substituir keywords rígidas.
func NewSensoV4EffortClassifier(eng minilaya.DecisionEngine) *SensoV4EffortClassifier {
	return &SensoV4EffortClassifier{engine: eng}
}

// Classify infere o orçamento de raciocínio e se deve usar modelo forte; nunca derruba pedidos ambíguos/investigáveis em budget 0.
func (c *SensoV4EffortClassifier) Classify(text, channel string) (EffortDecision, bool) {
	if c == nil || c.engine == nil || !c.engine.Ready() || strings.TrimSpace(text) == "" {
		return EffortDecision{}, false
	}

	lowerChannel := strings.ToLower(strings.TrimSpace(channel))
	isFastChannel := strings.Contains(lowerChannel, "voice") || lowerChannel == "whatsapp"

	res := c.engine.Choose("effort", text, minilaya.MetaFeatures{Channel: channel})
	turnDec := minilaya.EvaluateTurn(c.engine, minilaya.TurnSignal{Text: text, Channel: channel})
	if res.Label != "high" && turnDec.Ready &&
		(turnDec.AmbiguityScore >= 2.5 || (res.Label != "off" && turnDec.NeedsInvestigation(minilaya.DefaultInvestigateThreshold))) {
		budget := int32(1024)
		if isFastChannel {
			budget = 512
		}
		return EffortDecision{
			Intent:               IntentAnalysis,
			ThinkingBudget:       budget,
			PreferReasoningModel: !isFastChannel && (turnDec.AmbiguityScore >= 3.0 || turnDec.EffortTier == "deep_reasoning" || turnDec.ActionRisk == "external_or_financial"),
			Source:               "senso_v4_investigate",
		}, true
	}

	if res.Label == "" || res.Confidence < minSensoV4EffortConfidence {
		return EffortDecision{}, false
	}

	switch res.Label {
	case "off":
		return EffortDecision{
			Intent:         IntentSimple,
			ThinkingBudget: 0,
			Source:         "senso_v4",
		}, true
	case "low":
		budget := int32(512)
		if isFastChannel {
			budget = 256
		}
		return EffortDecision{
			Intent:         IntentAction,
			ThinkingBudget: budget,
			Source:         "senso_v4",
		}, true
	case "med":
		budget := int32(1024)
		if isFastChannel {
			budget = 512
		}
		return EffortDecision{
			Intent:               IntentAnalysis,
			ThinkingBudget:       budget,
			PreferReasoningModel: !isFastChannel,
			Source:               "senso_v4",
		}, true
	case "high":
		budget := int32(2048)
		if isFastChannel {
			budget = 512
		}
		return EffortDecision{
			Intent:               IntentMultiStep,
			ThinkingBudget:       budget,
			PreferReasoningModel: true,
			NeedsPlanner:         !isFastChannel,
			Source:               "senso_v4",
		}, true
	default:
		return EffortDecision{}, false
	}
}
