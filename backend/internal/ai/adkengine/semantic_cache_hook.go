package adkengine

import (
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/fastpath"
	aimemory "github.com/andrevmp/vito/backend/internal/ai/memory"
	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/domain"
)

func buildMiniLayaSemanticCache(eng minilaya.DecisionEngine) *aimemory.SemanticCache {
	if eng == nil || !eng.Ready() {
		return nil
	}
	return aimemory.NewSemanticCache(eng, 0, 0, 0)
}

func isEligibleForSemanticCache(req domain.UnifiedAssistantRequest) bool {
	if strings.EqualFold(strings.TrimSpace(req.EffortOverride), "high") {
		return false
	}
	if strings.TrimSpace(req.ImageB64) != "" || len(req.History) > 0 {
		return false
	}
	lower := strings.ToLower(strings.TrimSpace(req.Message))
	if lower == "" || len(lower) < 8 {
		return false
	}
	if containsAnyCue(lower, "cria", "agenda", "marca", "envia", "manda", "apaga", "exclui", "deleta", "atualiza", "sobrescreve", "confirma", "cancela") {
		return false
	}
	if fastpath.HasExternalIntegrationMention(req.Message) {
		return false
	}
	return true
}

func trySemanticCacheHit(
	cache *aimemory.SemanticCache,
	req domain.UnifiedAssistantRequest,
	threadID, turnID string,
	startTime time.Time,
	onDelta func(ai.StreamDelta) error,
) (*domain.UnifiedAssistantResponse, bool) {
	if cache == nil || !isEligibleForSemanticCache(req) {
		return nil, false
	}
	userID := strings.TrimSpace(req.UserID)
	if userID == "" {
		userID = "anonymous"
	}
	cached, _, ok := cache.Lookup(userID, req.Message)
	if !ok || strings.TrimSpace(cached) == "" {
		return nil, false
	}
	if onDelta != nil {
		_ = onDelta(ai.StreamDelta{Type: "text", TextDelta: cached})
		_ = onDelta(ai.StreamDelta{Done: true})
	}
	return &domain.UnifiedAssistantResponse{
		ThreadID:  threadID,
		TurnID:    turnID,
		Text:      cached,
		Reply:     cached,
		Message:   cached,
		ModelUsed: "minilaya-semantic-cache",
		Telemetry: domain.TurnTelemetry{
			ProviderUsed: "minilaya_cache",
			ModelUsed:    "minilaya-semantic-cache",
			LatencyMs:    time.Since(startTime).Milliseconds(),
		},
	}, true
}

func storeSemanticCacheIfSafe(
	cache *aimemory.SemanticCache,
	req domain.UnifiedAssistantRequest,
	answer string,
	executedTools []domain.ExecutedTool,
	requiresConf bool,
) {
	if cache == nil || requiresConf || len(executedTools) > 0 || !isEligibleForSemanticCache(req) {
		return
	}
	if len(strings.TrimSpace(answer)) < 20 {
		return
	}
	userID := strings.TrimSpace(req.UserID)
	if userID == "" {
		userID = "anonymous"
	}
	cache.Put(userID, req.Message, answer)
}
