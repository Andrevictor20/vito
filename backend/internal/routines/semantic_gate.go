package routines

import (
	"strings"

	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
)

const DefaultSemanticGateMinSimilarity = float32(0.25)

// SemanticNoiseGate filtra ruído antes de acionar o LLM em execuções de rotinas/bots (MLY-09).
type SemanticNoiseGate struct {
	engine        minilaya.DecisionEngine
	minSimilarity float32
}

// NewSemanticNoiseGate cria um gate local 0-LLM baseado em similaridade cosseno 256d + detector "rotina".
func NewSemanticNoiseGate(engine minilaya.DecisionEngine, minSimilarity float32) *SemanticNoiseGate {
	if minSimilarity <= 0 {
		minSimilarity = DefaultSemanticGateMinSimilarity
	}
	return &SemanticNoiseGate{
		engine:        engine,
		minSimilarity: minSimilarity,
	}
}

// ShouldWakeLLM decide localmente se um novo item justifica acordar o LLM para a rotina.
// Em degradação graciosa (engine nil/inativo), retorna wake=true para preservar 100% do fluxo LLM.
func (g *SemanticNoiseGate) ShouldWakeLLM(goal, newItem string) (wake bool, similarity float32, routineProb float32) {
	if g == nil || g.engine == nil || !g.engine.Ready() {
		return true, 0, 0
	}
	if strings.TrimSpace(goal) == "" || strings.TrimSpace(newItem) == "" {
		return false, 0, 0
	}
	if looksLikeOpaqueHash(newItem) {
		return true, 0, 0
	}

	goalVec := g.engine.Embed(goal)
	itemVec := g.engine.Embed(newItem)
	similarity = minilaya.CosineSimilarity(goalVec, itemVec)

	isRoutine, prob := g.engine.Decide("rotina", newItem, minilaya.MetaFeatures{Channel: "bot"})
	routineProb = prob
	wake = similarity >= g.minSimilarity || isRoutine || prob >= 0.45
	return wake, similarity, routineProb
}

func looksLikeOpaqueHash(s string) bool {
	trimmed := strings.TrimSpace(s)
	if len(trimmed) < 32 || strings.ContainsAny(trimmed, " \t\n") {
		return false
	}
	for _, r := range trimmed {
		if !((r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F')) {
			return false
		}
	}
	return true
}
