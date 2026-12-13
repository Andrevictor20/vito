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

		stepErr := consumeLLMStep(ctx, entry.LLM, stepReq, stream, func(resp *model.LLMResponse) {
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
		if stepErr == nil && shouldBuffer {
			if hasMeaningfulResponses(buffered) {
				for _, r := range buffered {
					yieldedAny = true
					yield(r, nil)
				}
			} else {
				escalatedFromWeak = true
				log.Printf("⚠️ [ADK Server Pool] %s (%s) retornou resposta vazia/baixa confiança; escalonando", entry.DisplayName, entry.ModelID)
				lastErr = fmt.Errorf("%s (%s): resposta vazia", entry.DisplayName, entry.ModelID)
				continue
			}
		}
		if stepErr == nil {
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
			log.Printf("⚠️ [ADK Server Pool] %s (%s) falhou após stream parcial: %v", entry.DisplayName, entry.ModelID, stepErr)
			yield(nil, stepErr)
			return
		}
		log.Printf("⚠️ [ADK Server Pool] %s (%s) falhou, tentando próximo provedor: %v", entry.DisplayName, entry.ModelID, stepErr)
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
			return append(reasoningEntries, otherEntries...)
		}
	}
	if meta == nil || strings.TrimSpace(meta.ThreadID) == "" {
		return r.serverPool
	}
	r.stickyMu.RLock()
	stickyKey := r.stickyThreads[meta.ThreadID]
	r.stickyMu.RUnlock()
	if stickyKey == "" {
		return r.serverPool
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
	return out
}

func (r *RoutedLLM) rememberStickyProvider(meta *TurnExecutionMeta, providerKey string) {
	if r == nil || meta == nil || strings.TrimSpace(meta.ThreadID) == "" || providerKey == "" {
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
