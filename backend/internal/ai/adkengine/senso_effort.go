package adkengine

import (
	"strings"

	"github.com/andrevmp/vito/backend/internal/ai/senso"
)

const minSensoEffortConfidence = float32(0.70)

// SensoEffortClassifier implementa EffortClassifier sobre o cabeçote calibrado "effort" do Senso v5 (< 1ms).
type SensoEffortClassifier struct {
	engine senso.DecisionEngine
}

// NewSensoEffortClassifier instancia o classificador de esforço local para substituir keywords rígidas.
func NewSensoEffortClassifier(eng senso.DecisionEngine) *SensoEffortClassifier {
	return &SensoEffortClassifier{engine: eng}
}

// EffortDecisionFromSensoDecision converte uma senso.Decision já calculada no turno em EffortDecision sem re-inferência.
func EffortDecisionFromSensoDecision(dec senso.Decision, channel string) (EffortDecision, bool) {
	if !dec.Ready {
		return EffortDecision{}, false
	}

	lowerChannel := strings.ToLower(strings.TrimSpace(channel))
	isFastChannel := strings.Contains(lowerChannel, "voice") || lowerChannel == "whatsapp"

	if dec.EffortRawLabel != "high" &&
		(dec.AmbiguityScore >= 2.5 || (dec.EffortRawLabel != "off" && dec.NeedsInvestigation(senso.DefaultInvestigateThreshold))) {
		budget := int32(1024)
		if isFastChannel {
			budget = 512
		}
		return EffortDecision{
			Intent:               IntentAnalysis,
			ThinkingBudget:       budget,
			PreferReasoningModel: !isFastChannel && (dec.AmbiguityScore >= 3.0 || dec.EffortTier == "deep_reasoning" || dec.ActionRisk == "external_or_financial"),
			Source:               "senso_v5_investigate",
		}, true
	}

	if dec.EffortRawLabel == "" || dec.EffortRawConf < minSensoEffortConfidence {
		return EffortDecision{}, false
	}

	switch dec.EffortRawLabel {
	case "off":
		return EffortDecision{
			Intent:         IntentSimple,
			ThinkingBudget: 0,
			Source:         "senso_v5",
		}, true
	case "low":
		budget := int32(512)
		if isFastChannel {
			budget = 256
		}
		return EffortDecision{
			Intent:         IntentAction,
			ThinkingBudget: budget,
			Source:         "senso_v5",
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
			Source:               "senso_v5",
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
			Source:               "senso_v5",
		}, true
	default:
		return EffortDecision{}, false
	}
}

// Classify delega para Evaluate quando não houver decisão pré-computada no turno (ex.: testes).
func (c *SensoEffortClassifier) Classify(text, channel string) (EffortDecision, bool) {
	if c == nil || c.engine == nil || !c.engine.Ready() || strings.TrimSpace(text) == "" {
		return EffortDecision{}, false
	}
	dec := c.engine.Evaluate(text, channel, senso.MultiTurnContext{})
	return EffortDecisionFromSensoDecision(dec, channel)
}
