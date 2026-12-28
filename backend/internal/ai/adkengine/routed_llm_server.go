package adkengine

import (
	"context"
	"fmt"
	"log"
	"strings"
	"time"

	"google.golang.org/adk/v2/model"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func (r *RoutedLLM) generateFromServerPool(
	ctx context.Context,
	req *model.LLMRequest,
	stream bool,
	meta *TurnExecutionMeta,
	yield func(*model.LLMResponse, error) bool,
) {
	ordered := r.orderServerPoolForTurn(meta)
	if len(ordered) == 0 {
		yield(nil, fmt.Errorf("pool do servidor vazio no RoutedLLM"))
		return
	}

	var lastErr error
	escalatedFromWeak := false
	for idx, entry := range ordered {
		if entry.LLM == nil {
			continue
		}
		started := time.Now()
		yieldedAny := false
		stepReq := cloneLLMRequestWithModel(req, entry.ModelID)

		shouldBuffer := idx < len(ordered)-1 && (entry.Tier <= 2 || strings.EqualFold(entry.Role, "fast"))
		var buffered []*model.LLMResponse

		stepTimeout := r.stepTimeoutForTurn(meta)
		stepCtx := ctx
		var cancelStep context.CancelFunc
		if stepTimeout > 0 {
			stepCtx, cancelStep = context.WithTimeout(ctx, stepTimeout)
		}

		stepErr := consumeLLMStep(stepCtx, entry.LLM, stepReq, stream, func(resp *model.LLMResponse) {
			if resp == nil {
				return
			}
			if shouldBuffer {
				buffered = append(buffered, resp)
				return
			}
			yieldedAny = true
			yield(resp, nil)
		})
		stepDuration := time.Since(started)
		if cancelStep != nil {
			cancelStep()
		}
		if stepErr == nil && shouldBuffer {
			if hasMeaningfulResponses(buffered) {
				for _, r := range buffered {
					yieldedAny = true
					yield(r, nil)
				}
			} else {
				escalatedFromWeak = true
				if ctx.Err() == nil {
					r.markProviderCooldown(entry.ProviderKey)
				}
				log.Printf("⚠️ [ADK Server Pool] %s (%s) retornou resposta vazia/baixa confiança em %dms; escalonando", entry.DisplayName, entry.ModelID, stepDuration.Milliseconds())
				lastErr = fmt.Errorf("%s (%s): resposta vazia", entry.DisplayName, entry.ModelID)
				continue
			}
		}
		if stepErr == nil {
			log.Printf("⏱️ [ADK Server Pool] %s (%s) ok em %dms", entry.DisplayName, entry.ModelID, stepDuration.Milliseconds())
			r.clearProviderCooldown(entry.ProviderKey)
			if idx > 0 && meta != nil {
				meta.Mu.Lock()
				meta.FallbackUsed = true
				if meta.FallbackReason == "" {
					if escalatedFromWeak {
						meta.FallbackReason = "low_confidence_escalation"
					} else {
						meta.FallbackReason = "server_pool_failover"
					}
				}
				meta.Mu.Unlock()
			}
			r.rememberStickyProvider(meta, entry.ProviderKey)
			r.recordServerPoolSuccess(meta, entry, started)
			return
		}
		if yieldedAny {
			log.Printf("⚠️ [ADK Server Pool] %s (%s) falhou após stream parcial em %dms: %v", entry.DisplayName, entry.ModelID, stepDuration.Milliseconds(), stepErr)
			yield(nil, stepErr)
			return
		}
		if ctx.Err() != nil {
			log.Printf("⚠️ [ADK Server Pool] contexto pai encerrado após falha de %s (%s) em %dms, abortando failover: %v", entry.DisplayName, entry.ModelID, stepDuration.Milliseconds(), stepErr)
			yield(nil, stepErr)
			return
		}
		r.markProviderCooldown(entry.ProviderKey)
		log.Printf("⚠️ [ADK Server Pool] %s (%s) falhou em %dms, tentando próximo provedor: %v", entry.DisplayName, entry.ModelID, stepDuration.Milliseconds(), stepErr)
		lastErr = fmt.Errorf("%s (%s): %w", entry.DisplayName, entry.ModelID, stepErr)
	}

	if lastErr == nil {
		lastErr = fmt.Errorf("nenhum provedor do pool do servidor disponível")
	}
	yield(nil, fmt.Errorf("erro na chamada ao pool do servidor: %w", lastErr))
}

func hasMeaningfulResponses(resps []*model.LLMResponse) bool {
	for _, r := range resps {
		if r == nil || r.Content == nil {
			continue
		}
		for _, p := range r.Content.Parts {
			if p == nil {
				continue
			}
			if strings.TrimSpace(p.Text) != "" || p.FunctionCall != nil || p.FunctionResponse != nil {
				return true
			}
		}
	}
	return false
}

func (r *RoutedLLM) stepTimeoutForTurn(meta *TurnExecutionMeta) time.Duration {
	if r == nil {
		return 0
	}
	if meta != nil {
		ch := strings.ToLower(strings.TrimSpace(meta.Channel))
		if ch == "whatsapp" || strings.Contains(ch, "voice") {
			return r.fastChannelTimeout
		}
	}
	return r.defaultStepTimeout
}

func (r *RoutedLLM) markProviderCooldown(providerKey string) {
	if r == nil || providerKey == "" || r.providerCooldown <= 0 {
		return
	}
	r.cooldownMu.Lock()
	if r.cooldownUntil == nil {
		r.cooldownUntil = make(map[string]time.Time)
	}
	r.cooldownUntil[providerKey] = time.Now().Add(r.providerCooldown)
	r.cooldownMu.Unlock()
}

func (r *RoutedLLM) clearProviderCooldown(providerKey string) {
	if r == nil || providerKey == "" {
		return
	}
	r.cooldownMu.Lock()
	delete(r.cooldownUntil, providerKey)
	r.cooldownMu.Unlock()
}

func (r *RoutedLLM) isProviderInCooldown(providerKey string, now time.Time) bool {
	if r == nil || providerKey == "" {
		return false
	}
	r.cooldownMu.RLock()
	until, ok := r.cooldownUntil[providerKey]
	r.cooldownMu.RUnlock()
	return ok && now.Before(until)
}

func (r *RoutedLLM) deprioritizeCooldown(entries []ServerPoolEntry) []ServerPoolEntry {
	if len(entries) <= 1 {
		return entries
	}
	now := time.Now()
	healthy := make([]ServerPoolEntry, 0, len(entries))
	cooled := make([]ServerPoolEntry, 0)
	for _, entry := range entries {
		if r.isProviderInCooldown(entry.ProviderKey, now) {
			cooled = append(cooled, entry)
		} else {
			healthy = append(healthy, entry)
		}
	}
	if len(cooled) == 0 || len(healthy) == 0 {
		return entries
	}
	return append(healthy, cooled...)
}

func (r *RoutedLLM) orderServerPoolForTurn(meta *TurnExecutionMeta) []ServerPoolEntry {
	if len(r.serverPool) <= 1 {
		return r.serverPool
	}
	if meta != nil && (strings.EqualFold(meta.Effort, "high") || meta.PreferReasoning) {
		reasoningEntries := make([]ServerPoolEntry, 0, len(r.serverPool))
		otherEntries := make([]ServerPoolEntry, 0, len(r.serverPool))
		for _, entry := range r.serverPool {
			if strings.EqualFold(entry.Role, "reasoning") || entry.Tier >= 4 {
				reasoningEntries = append(reasoningEntries, entry)
			} else {
				otherEntries = append(otherEntries, entry)
			}
		}
		if len(reasoningEntries) > 0 {
			return r.deprioritizeCooldown(append(reasoningEntries, otherEntries...))
		}
	}
	if meta == nil || strings.TrimSpace(meta.ThreadID) == "" {
		return r.deprioritizeCooldown(r.serverPool)
	}
	r.stickyMu.RLock()
	stickyKey := r.stickyThreads[meta.ThreadID]
	r.stickyMu.RUnlock()
	if stickyKey == "" || strings.EqualFold(stickyKey, "freeai") {
		return r.deprioritizeCooldown(r.serverPool)
	}
	out := make([]ServerPoolEntry, 0, len(r.serverPool))
	for _, entry := range r.serverPool {
		if entry.ProviderKey == stickyKey {
			out = append(out, entry)
		}
	}
	for _, entry := range r.serverPool {
		if entry.ProviderKey != stickyKey {
			out = append(out, entry)
		}
	}
	return r.deprioritizeCooldown(out)
}

func (r *RoutedLLM) rememberStickyProvider(meta *TurnExecutionMeta, providerKey string) {
	if r == nil || meta == nil || strings.TrimSpace(meta.ThreadID) == "" || providerKey == "" || strings.EqualFold(providerKey, "freeai") {
		return
	}
	r.stickyMu.Lock()
	if r.stickyThreads == nil {
		r.stickyThreads = make(map[string]string)
	}
	if len(r.stickyThreads) > 256 {
		clear(r.stickyThreads)
	}
	r.stickyThreads[meta.ThreadID] = providerKey
	r.stickyMu.Unlock()
}

func (r *RoutedLLM) recordServerPoolSuccess(meta *TurnExecutionMeta, entry ServerPoolEntry, started time.Time) {
	if meta == nil {
		return
	}
	meta.Mu.Lock()
	if meta.CredentialSource == "" {
		meta.CredentialSource = "server"
	}
	if meta.ProviderKey == "" {
		meta.ProviderKey = string(domain.ProviderKeyServer)
	}
	meta.ProviderUsed = entry.DisplayName
	meta.ModelUsed = entry.ModelID
	if meta.ModelDisplayName == "" {
		meta.ModelDisplayName = entry.ModelID
	}
	meta.Mu.Unlock()
	r.recordSuccessTrace(meta, "server", string(domain.ProviderKeyServer), entry.DisplayName, entry.ModelID, started)
}

func cloneLLMRequestWithModel(req *model.LLMRequest, modelID string) *model.LLMRequest {
	if req == nil {
		return &model.LLMRequest{Model: modelID}
	}
	cp := *req
	if strings.TrimSpace(modelID) != "" {
		cp.Model = modelID
	}
	return &cp
}
