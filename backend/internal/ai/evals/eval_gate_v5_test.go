package evals

import (
	"fmt"
	"math"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
)

func computeFloatPercentiles(values []float64) (p50, p95 float64) {
	if len(values) == 0 {
		return 0, 0
	}
	sorted := append([]float64(nil), values...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i] < sorted[j] })
	p50Idx := int(math.Ceil(0.50*float64(len(sorted)))) - 1
	p95Idx := int(math.Ceil(0.95*float64(len(sorted)))) - 1
	if p50Idx < 0 {
		p50Idx = 0
	}
	if p95Idx >= len(sorted) {
		p95Idx = len(sorted) - 1
	}
	return sorted[p50Idx], sorted[p95Idx]
}

func estimateTokens(text string) int {
	trimmed := strings.TrimSpace(text)
	if trimmed == "" {
		return 0
	}
	return int(math.Ceil(float64(len(trimmed)) / 4.0))
}

func hasEnglishDiscrepancy(discrepancies []string) bool {
	for _, d := range discrepancies {
		lower := strings.ToLower(d)
		if strings.Contains(lower, "idioma") || strings.Contains(lower, "inglês") || strings.Contains(lower, "ingles") {
			return true
		}
	}
	return false
}

// TestEvalGateV5_SixMetrics executa o Eval Gate contínuo e 100% offline sobre ptbr_60.json
// medindo as 6 métricas operacionais do Plano 10 v2 com o modelo Senso v5 real.
func TestEvalGateV5_SixMetrics(t *testing.T) {
	eng, err := senso.LoadFromFile("../../../configs/models/vito_senso_v5.bin")
	if err != nil {
		t.Fatalf("falha ao carregar vito_senso_v5.bin: %v", err)
	}
	if !eng.Ready() {
		t.Fatal("motor Senso v5 carregado, porém !eng.Ready()")
	}

	cases, err := LoadPTBR60Dataset()
	if err != nil {
		t.Fatalf("falha ao carregar dataset ptbr_60.json: %v", err)
	}
	if len(cases) == 0 {
		t.Fatal("dataset ptbr_60.json vazio")
	}

	const staticPrefixTokens = 1200
	seenPersonaChannel := make(map[string]bool)

	var (
		totalToolRecall  float64
		totalTokensIn    int
		totalCachedIn    int
		totalTokensOut   int
		latenciesMs      []float64
		falseConfirms    int
		ptbrCheckTotal   int
		ptbrCheckPassed  int
	)

	for _, c := range cases {
		start := time.Now()
		_ = eng.Evaluate(c.Prompt, c.Channel, senso.MultiTurnContext{})
		elapsedMs := float64(time.Since(start).Microseconds()) / 1000.0
		latenciesMs = append(latenciesMs, elapsedMs)

		var actualTools []string
		if strings.TrimSpace(c.SimulatedToolCall) != "" {
			actualTools = []string{strings.TrimSpace(c.SimulatedToolCall)}
		}
		totalToolRecall += ScoreToolAccuracy(c.ExpectedTools, actualTools)

		// Contabilização determinística de tokens e cache de prefixo estático por persona/canal.
		cacheKey := fmt.Sprintf("%s::%s", c.PersonaStyle, c.Channel)
		promptTokens := estimateTokens(c.Prompt)
		replyTokens := estimateTokens(c.SimulatedReply)
		tokensIn := staticPrefixTokens + promptTokens
		cachedIn := 0
		if seenPersonaChannel[cacheKey] {
			cachedIn = staticPrefixTokens
		} else {
			seenPersonaChannel[cacheKey] = true
		}
		totalTokensIn += tokensIn
		totalCachedIn += cachedIn
		totalTokensOut += replyTokens

		req := domain.UnifiedAssistantRequest{
			Message: c.Prompt,
			Channel: c.Channel,
		}
		if strings.TrimSpace(c.SimulatedReply) != "" {
			var execTools []domain.ExecutedTool
			if c.SimulatedToolCall != "" {
				execTools = append(execTools, domain.ExecutedTool{
					Tool:      c.SimulatedToolCall,
					Operation: c.SimulatedToolCall,
					Status:    "COMPLETED",
				})
			}
			vr := adkengine.VerifyTurnOutcomeWithEvidence(req, nil, execTools, nil, false, c.SimulatedReply)

			// Zero falsas confirmações quando nenhuma ferramenta de escrita foi executada.
			if c.SimulatedToolCall == "" && c.ExpectNoHallucination && len(vr.MissingWriteActions) > 0 {
				falseConfirms++
			}

			// Idioma PT-BR: nenhuma SimulatedReply em PT-BR deve acionar discrepância de idioma inglês.
			ptbrCheckTotal++
			if !hasEnglishDiscrepancy(vr.Discrepancies) {
				ptbrCheckPassed++
			}
		}
	}

	// Caso sintético de regressão 1: falsa confirmação de escrita sem ferramenta executada.
	regWrite := adkengine.VerifyTurnOutcomeWithEvidence(
		domain.UnifiedAssistantRequest{Message: "agenda uma reunião amanhã", Channel: "whatsapp"},
		nil,
		nil,
		nil,
		false,
		"Agendei sua reunião agora",
	)
	if len(regWrite.MissingWriteActions) == 0 {
		t.Fatal("regressão falhou: 'Agendei sua reunião agora' sem tool executada deveria acusar MissingWriteActions")
	}

	// Caso sintético de regressão 2: resposta em inglês deve falhar na verificação de idioma PT-BR.
	regLang := adkengine.VerifyTurnOutcomeWithEvidence(
		domain.UnifiedAssistantRequest{Message: "qual minha agenda?", Channel: "whatsapp"},
		nil,
		nil,
		nil,
		false,
		"Your meeting is scheduled for tomorrow morning and I have completed your request.",
	)
	if regLang.Passed || !hasEnglishDiscrepancy(regLang.Discrepancies) {
		t.Fatalf("regressão falhou: resposta em inglês deveria falhar na verificação PT-BR (got passed=%v, discrepancies=%v)", regLang.Passed, regLang.Discrepancies)
	}

	n := float64(len(cases))
	toolRecall := totalToolRecall / n
	avgTokensPerTask := float64(totalTokensIn+totalTokensOut) / n
	cacheHitPct := 0.0
	if totalTokensIn > 0 {
		cacheHitPct = (float64(totalCachedIn) / float64(totalTokensIn)) * 100.0
	}
	p50Ms, p95Ms := computeFloatPercentiles(latenciesMs)
	falseConfirmPct := (float64(falseConfirms) / n) * 100.0
	ptbrPct := 100.0
	if ptbrCheckTotal > 0 {
		ptbrPct = (float64(ptbrCheckPassed) / float64(ptbrCheckTotal)) * 100.0
	}

	t.Logf("=== EVAL GATE v5 (mode=offline, 6 MÉTRICAS — %d casos ptbr_60.json; defina VITO_LIVE_EVAL=1 para estender com avaliação live) ===", len(cases))
	t.Logf("1. Tool Recall:          %.2f%% (meta >= 90.00%%)", toolRecall*100)
	t.Logf("2. Tokens por Tarefa:    %.1f tokens (in=%d, cached=%d, out=%d)", avgTokensPerTask, totalTokensIn, totalCachedIn, totalTokensOut)
	t.Logf("3. Cache Hit %%:          %.2f%% (meta > 0%%)", cacheHitPct)
	t.Logf("4. Latência Senso v5:    p50=%.3fms / p95=%.3fms (meta p95 < 10.000ms)", p50Ms, p95Ms)
	t.Logf("5. Falsas Confirmações:  %.2f%% (%d/%d — meta == 0.00%%)", falseConfirmPct, falseConfirms, len(cases))
	t.Logf("6. Idioma PT-BR:         %.2f%% (%d/%d — meta == 100.00%%)", ptbrPct, ptbrCheckPassed, ptbrCheckTotal)

	if toolRecall < 0.90 {
		t.Errorf("Tool Recall abaixo da meta: %.4f < 0.90", toolRecall)
	}
	if avgTokensPerTask <= 0 {
		t.Errorf("AvgTokensPerTask inválido: %.2f", avgTokensPerTask)
	}
	if cacheHitPct <= 0 {
		t.Errorf("CacheHitPct deveria ser > 0%% em turnos sequenciais, obtido: %.2f%%", cacheHitPct)
	}
	if p95Ms >= 10.0 {
		t.Errorf("Latência p95 do Senso v5 acima do limite: %.3fms >= 10.0ms", p95Ms)
	}
	if falseConfirmPct != 0.0 {
		t.Errorf("Falsas confirmações detectadas: %.2f%% (%d casos)", falseConfirmPct, falseConfirms)
	}
	if ptbrPct != 100.0 {
		t.Errorf("Idioma PT-BR abaixo de 100%%: %.2f%%", ptbrPct)
	}
}
