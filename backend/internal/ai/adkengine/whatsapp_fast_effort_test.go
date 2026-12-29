package adkengine

import (
	"context"
	"iter"
	"sync/atomic"
	"testing"
	"time"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"
)

func TestClassifyTurnEffort_WhatsAppPrefersFastLowLatency(t *testing.T) {
	// Saudação/mensagem simples no WhatsApp nunca deve ativar reasoning nem thinking budget.
	simple := ClassifyTurnEffort("oi", "whatsapp", "auto")
	if simple.ThinkingBudget != 0 {
		t.Errorf("whatsapp simples: esperava ThinkingBudget=0, obteve %d", simple.ThinkingBudget)
	}
	if simple.PreferReasoningModel {
		t.Errorf("whatsapp simples: não deveria preferir modelo de reasoning")
	}

	// Mesmo que venha override "high" ou "med" herdado do app, WhatsApp limita o teto de thinking.
	med := ClassifyTurnEffort("oi", "whatsapp", "med")
	if med.ThinkingBudget > 512 {
		t.Errorf("whatsapp com override med: esperava ThinkingBudget<=512, obteve %d", med.ThinkingBudget)
	}
	high := ClassifyTurnEffort("oi", "whatsapp", "high")
	if high.ThinkingBudget > 512 {
		t.Errorf("whatsapp com override high: esperava ThinkingBudget<=512, obteve %d", high.ThinkingBudget)
	}

	// Ação simples no WhatsApp usa thinking enxuto (256) e modelo rápido (não reasoning).
	action := ClassifyTurnEffort("crie uma tarefa de comprar café", "whatsapp", "auto")
	if action.ThinkingBudget != 256 {
		t.Errorf("whatsapp action: esperava ThinkingBudget=256, obteve %d", action.ThinkingBudget)
	}
	if action.PreferReasoningModel {
		t.Errorf("whatsapp action: não deveria preferir modelo de reasoning")
	}
}

type stubSlowOrFastLLM struct {
	name      string
	delay     time.Duration
	replyText string
	calls     atomic.Int32
}

func (s *stubSlowOrFastLLM) Name() string { return s.name }

func (s *stubSlowOrFastLLM) Capabilities() model.Capabilities { return model.Capabilities{} }

func (s *stubSlowOrFastLLM) GenerateContent(ctx context.Context, req *model.LLMRequest, stream bool) iter.Seq2[*model.LLMResponse, error] {
	return func(yield func(*model.LLMResponse, error) bool) {
		s.calls.Add(1)
		if s.delay > 0 {
			select {
			case <-time.After(s.delay):
			case <-ctx.Done():
				yield(nil, ctx.Err())
				return
			}
		}
		yield(&model.LLMResponse{
			Content: &genai.Content{
				Role:  genai.RoleModel,
				Parts: []*genai.Part{{Text: s.replyText}},
			},
		}, nil)
	}
}

func TestRoutedLLM_FastFailoverAndCooldownOnSlowProvider(t *testing.T) {
	slow := &stubSlowOrFastLLM{name: "slow-model", delay: 500 * time.Millisecond, replyText: "tarde demais"}
	fast := &stubSlowOrFastLLM{name: "fast-model", delay: 0, replyText: "resposta rapida"}

	r := NewRoutedLLM(
		ServerPoolEntry{ProviderKey: "slow", DisplayName: "Slow", ModelID: "slow-model", Role: "fast", Tier: 2, LLM: slow},
		ServerPoolEntry{ProviderKey: "fast", DisplayName: "Fast", ModelID: "fast-model", Role: "fast", Tier: 2, LLM: fast},
	)
	r.fastChannelTimeout = 60 * time.Millisecond
	r.providerCooldown = 5 * time.Second

	meta := &TurnExecutionMeta{Channel: "whatsapp", ThreadID: "wa-thread-1"}
	ctx := WithTurnExecutionMeta(context.Background(), meta)

	// 1ª chamada: slow estoura timeout de 60ms e faz failover imediato para fast.
	start := time.Now()
	var gotText string
	for resp, err := range r.GenerateContent(ctx, &model.LLMRequest{}, false) {
		if err != nil {
			t.Fatalf("erro inesperado na 1ª chamada: %v", err)
		}
		if resp != nil && resp.Content != nil && len(resp.Content.Parts) > 0 {
			gotText = resp.Content.Parts[0].Text
		}
	}
	elapsed1 := time.Since(start)
	if gotText != "resposta rapida" {
		t.Fatalf("esperava 'resposta rapida', obteve %q", gotText)
	}
	if elapsed1 >= 300*time.Millisecond {
		t.Fatalf("1ª chamada deveria fazer failover rápido (<300ms), levou %v", elapsed1)
	}

	// 2ª chamada (em outra thread): slow deve estar em cooldown e NÃO ser chamado.
	meta2 := &TurnExecutionMeta{Channel: "whatsapp", ThreadID: "wa-thread-2"}
	ctx2 := WithTurnExecutionMeta(context.Background(), meta2)
	callsBefore := slow.calls.Load()
	start2 := time.Now()
	for _, err := range r.GenerateContent(ctx2, &model.LLMRequest{}, false) {
		if err != nil {
			t.Fatalf("erro inesperado na 2ª chamada: %v", err)
		}
	}
	elapsed2 := time.Since(start2)
	if slow.calls.Load() != callsBefore {
		t.Fatalf("provedor em cooldown não deveria ser tentado antes do saudável")
	}
	if elapsed2 >= 40*time.Millisecond {
		t.Fatalf("2ª chamada deveria ir direto ao provedor saudável (<40ms), levou %v", elapsed2)
	}
}
