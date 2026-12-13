package adkengine

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/search"
)

type stubWebReader struct{}

func (stubWebReader) ReadURL(ctx context.Context, targetURL string) (*search.WebPageContent, error) {
	return &search.WebPageContent{
		URL:      targetURL,
		Title:    "Página Detalhada",
		Markdown: "Especificação detalhada: custo R$ 1.299 e autonomia de 12h.",
		Source:   "cdp_browser",
	}, nil
}

func TestDeepResearchWorkflow_ParallelSourcesVoiceBlockAndSSE(t *testing.T) {
	searxSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query().Get("q")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"query":             q,
			"number_of_results": 2,
			"results": []map[string]any{
				{"title": "Fonte A " + q, "url": "https://example.com/a", "content": "Resumo A " + q},
				{"title": "Fonte B " + q, "url": "https://example.com/b?q=" + strings.ReplaceAll(q, " ", "_"), "content": "Resumo B " + q},
			},
		})
	}))
	defer searxSrv.Close()

	searxClient := search.NewSearXNGClient(searxSrv.URL)
	subagent := search.NewVerticalSearchSubagent(searxClient)
	wf := NewDeepResearchWorkflow(nil, subagent, stubWebReader{})

	// 1. Canal voice deve ser bloqueado com orientação limpa
	voiceMsg, voiceSources, err := wf.ExecuteDeepResearch(context.Background(), "Melhor notebook ARM", "standard", "", "voice")
	if err != nil {
		t.Fatalf("canal voice não deveria retornar erro técnico: %v", err)
	}
	if len(voiceSources) != 0 || !strings.Contains(strings.ToLower(voiceMsg), "texto") {
		t.Fatalf("esperava aviso de bloqueio para modo voz, obteve %q", voiceMsg)
	}

	// 2. Execução paralela standard emite SSE progress e deduplica fontes
	var mu sync.Mutex
	var deltas []ai.StreamDelta
	ctx := WithTurnExecutionMeta(context.Background(), &TurnExecutionMeta{
		UserID:   "u1",
		ThreadID: "t1",
		OnDelta: func(d ai.StreamDelta) error {
			mu.Lock()
			deltas = append(deltas, d)
			mu.Unlock()
			return nil
		},
	})

	report, sources, err := wf.ExecuteDeepResearch(ctx, "Notebook ARM64", "standard", "bateria", "app_desktop")
	if err != nil {
		t.Fatalf("DeepResearch falhou: %v", err)
	}
	if len(sources) < 2 || len(sources) > 6 {
		t.Fatalf("esperava entre 2 e 6 fontes deduplicadas, obteve %d", len(sources))
	}
	if !strings.Contains(report, "R$ 1.299") {
		t.Fatalf("esperava conteúdo do WebReader incorporado no relatório: %s", report)
	}
	if len(deltas) < 3 {
		t.Fatalf("esperava eventos SSE de progresso (planejamento, coleta, síntese), obteve %d", len(deltas))
	}
}
