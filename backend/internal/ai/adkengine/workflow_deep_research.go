package adkengine

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"time"

	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/agent/llmagent"
	"google.golang.org/adk/v2/agent/workflowagents/parallelagent"
	"google.golang.org/adk/v2/agent/workflowagents/sequentialagent"
	"google.golang.org/adk/v2/model"
	"google.golang.org/adk/v2/tool"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/search"
	"github.com/andrevmp/vito/backend/internal/domain"
)

// DeepResearchRequest parametriza uma pesquisa profunda multi-frentes.
type DeepResearchRequest struct {
	Topic   string
	Depth   string // "standard" (3 frentes / 6 fontes / 45s) ou "deep" (5 frentes / 12 fontes / 75s)
	Focus   string
	Channel string
}

// DeepResearchWorkflow implementa o pipeline ADK (ParallelAgent + SequentialAgent) de pesquisa profunda.
type DeepResearchWorkflow struct {
	llm        model.LLM
	searcher   *search.VerticalSearchSubagent
	webReader  search.WebReader
	onProgress func(ctx context.Context, message string)
}

// NewDeepResearchWorkflow cria a instância executável para o SearchToolset.
func NewDeepResearchWorkflow(llm model.LLM, searcher *search.VerticalSearchSubagent, webReader search.WebReader) *DeepResearchWorkflow {
	if searcher == nil {
		searcher = search.NewVerticalSearchSubagent(search.DefaultSearXNGClient())
	}
	if webReader == nil {
		webReader = search.DefaultWebReader()
	}
	return &DeepResearchWorkflow{
		llm:       llm,
		searcher:  searcher,
		webReader: webReader,
	}
}

// SetProgressObserver registra callback adicional de progresso (útil para testes).
func (w *DeepResearchWorkflow) SetProgressObserver(fn func(ctx context.Context, message string)) {
	w.onProgress = fn
}

// BuildADKDeepResearchPipeline constrói a árvore ADK nativa (SequentialAgent -> ParallelAgent -> Synthesizer).
func BuildADKDeepResearchPipeline(llm model.LLM, bridge *ToolsetBridge) (agent.Agent, error) {
	if llm == nil {
		return nil, fmt.Errorf("llm é obrigatório para construir pipeline Deep Research ADK")
	}
	var researchTools []tool.Tool
	if bridge != nil {
		researchTools = bridge.BuildDomainTools(domain.ToolsetWebSearch, domain.ToolsetBrowserAutomation)
	}
	planner, err := llmagent.New(llmagent.Config{
		Name:        "research_planner",
		Description: "Decompõe o tópico em 3 a 5 sub-consultas objetivas para coleta paralela.",
		Model:       llm,
		Instruction: "Gere sub-consultas curtas e objetivas cobrindo critérios distintos e janela temporal atual.",
		OutputKey:   "research_plan_queries",
	})
	if err != nil {
		return nil, err
	}

	g1, err := llmagent.New(llmagent.Config{
		Name:        "research_gatherer_overview",
		Description: "Coleta visão geral e fontes primárias.",
		Model:       llm,
		Instruction: "Pesquise fatos principais e especificações usando web_search/web_read_page.",
		Tools:       researchTools,
		OutputKey:   "research_findings_overview",
	})
	if err != nil {
		return nil, err
	}
	g2, err := llmagent.New(llmagent.Config{
		Name:        "research_gatherer_comparison",
		Description: "Coleta preços, comparativos e divergências.",
		Model:       llm,
		Instruction: "Pesquise preços no Brasil, comparativos e pontos críticos usando web_search.",
		Tools:       researchTools,
		OutputKey:   "research_findings_comparison",
	})
	if err != nil {
		return nil, err
	}

	parallelGatherers, err := parallelagent.New(parallelagent.Config{
		AgentConfig: agent.Config{
			Name:        "research_parallel_gatherers",
			Description: "Coleta paralela de frentes de pesquisa.",
			SubAgents:   []agent.Agent{g1, g2},
		},
	})
	if err != nil {
		return nil, err
	}

	synthesizer, err := llmagent.New(llmagent.Config{
		Name:        "research_verifier_synthesizer",
		Description: "Cruza fontes, aponta divergências e redige dossiê final com citações.",
		Model:       llm,
		Instruction: "Cruze {research_findings_overview?} e {research_findings_comparison?}, aponte divergências e cite todas as fontes.",
		OutputKey:   "research_final_report",
	})
	if err != nil {
		return nil, err
	}

	return sequentialagent.New(sequentialagent.Config{
		AgentConfig: agent.Config{
			Name:        "vito_deep_research_pipeline",
			Description: "Pipeline ADK de Deep Research multi-passo.",
			SubAgents:   []agent.Agent{planner, parallelGatherers, synthesizer},
		},
	})
}

// ExecuteDeepResearch implementa toolsets.DeepResearchRunner.
func (w *DeepResearchWorkflow) ExecuteDeepResearch(ctx context.Context, topic, depth, focus, channel string) (string, []domain.SearchSource, error) {
	return w.Run(ctx, DeepResearchRequest{
		Topic:   topic,
		Depth:   depth,
		Focus:   focus,
		Channel: channel,
	})
}

// Run executa planejamento -> coleta paralela (SearXNG + WebReader/CDP) -> verificação e síntese.
func (w *DeepResearchWorkflow) Run(ctx context.Context, req DeepResearchRequest) (string, []domain.SearchSource, error) {
	topic := strings.TrimSpace(req.Topic)
	if topic == "" {
		return "", nil, fmt.Errorf("tópico de pesquisa é obrigatório")
	}
	if strings.EqualFold(strings.TrimSpace(req.Channel), "voice") {
		return "A pesquisa profunda (Deep Research) consulta múltiplas fontes e é longa demais para o modo voz. Peça no chat de texto para receber o relatório completo com fontes.", nil, nil
	}

	numQueries, maxSources, timeout := 3, 6, 45*time.Second
	if strings.EqualFold(strings.TrimSpace(req.Depth), "deep") {
		numQueries, maxSources, timeout = 5, 12, 75*time.Second
	}

	runCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	w.emitProgress(runCtx, fmt.Sprintf("Planejando %d frentes de pesquisa...", numQueries))
	queries := w.planSubQueries(runCtx, topic, req.Focus, numQueries)

	w.emitProgress(runCtx, fmt.Sprintf("Consultando %d fontes em paralelo...", maxSources))
	findings, sources := w.gatherParallel(runCtx, queries, maxSources)

	w.emitProgress(runCtx, fmt.Sprintf("Verificando %d fontes e sintetizando relatório...", len(sources)))
	report := w.synthesizeReport(runCtx, topic, req.Focus, findings, sources)

	return report, sources, nil
}

func (w *DeepResearchWorkflow) emitProgress(ctx context.Context, message string) {
	if w.onProgress != nil {
		w.onProgress(ctx, message)
	}
	if meta := TurnExecutionMetaFromContext(ctx); meta != nil && meta.OnDelta != nil {
		_ = meta.OnDelta(ai.StreamDelta{
			Type:           "thought",
			ReasoningDelta: message + "\n",
		})
	}
}

func (w *DeepResearchWorkflow) planSubQueries(ctx context.Context, topic, focus string, limit int) []string {
	if w.llm != nil {
		prompt := fmt.Sprintf(
			"Decomponha o tema %q (foco: %q) em exatamente %d consultas curtas de busca em português para pesquisar na web em 2026. Responda APENAS um JSON array de strings.",
			topic, focus, limit,
		)
		if raw := w.generateSingleText(ctx, prompt); raw != "" {
			clean := strings.TrimSpace(raw)
			clean = strings.TrimPrefix(clean, "```json")
			clean = strings.TrimPrefix(clean, "```")
			clean = strings.TrimSuffix(clean, "```")
			var parsed []string
			if json.Unmarshal([]byte(strings.TrimSpace(clean)), &parsed) == nil && len(parsed) > 0 {
				var out []string
				for _, q := range parsed {
					if t := strings.TrimSpace(q); t != "" {
						out = append(out, t)
						if len(out) >= limit {
							return out
						}
					}
				}
			}
		}
	}

	base := []string{topic + " 2026"}
	if strings.TrimSpace(focus) != "" {
		base = append(base, topic+" "+strings.TrimSpace(focus))
	} else {
		base = append(base, topic+" comparativo prós e contras")
	}
	base = append(base, topic+" preço análise Brasil")
	base = append(base, topic+" especificações avaliação")
	base = append(base, topic+" alternativas recomendadas")
	if len(base) > limit {
		return base[:limit]
	}
	return base
}

type gatheredFinding struct {
	Query   string
	Summary string
	Sources []domain.SearchSource
}

func (w *DeepResearchWorkflow) gatherParallel(ctx context.Context, queries []string, maxSources int) ([]gatheredFinding, []domain.SearchSource) {
	results := make([]gatheredFinding, len(queries))
	readerSem := make(chan struct{}, 2) // Respeita teto de concorrência do Lightpanda/Obscura no Pi
	var wg sync.WaitGroup

	for i, q := range queries {
		wg.Add(1)
		go func(idx int, query string) {
			defer wg.Done()
			if w.searcher == nil {
				return
			}
			srcs, summary, err := w.searcher.Search(ctx, query, "general")
			if err != nil {
				return
			}
			// Leitura aprofundada da primeira fonte de cada frente sob semáforo
			if w.webReader != nil && len(srcs) > 0 {
				firstURL := strings.TrimSpace(srcs[0].URL)
				if strings.HasPrefix(firstURL, "http://") || strings.HasPrefix(firstURL, "https://") {
					select {
					case readerSem <- struct{}{}:
						readCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
						page, readErr := w.webReader.ReadURL(readCtx, firstURL)
						cancel()
						<-readerSem
						if readErr == nil && page != nil && strings.TrimSpace(page.Markdown) != "" {
							excerpt := search.TruncateMarkdown(page.Markdown, 1400)
							summary = fmt.Sprintf("%s\n\n[Leitura aprofundada (%s - %s)]:\n%s", summary, page.Title, page.Source, excerpt)
						}
					case <-ctx.Done():
					}
				}
			}
			results[idx] = gatheredFinding{Query: query, Summary: summary, Sources: srcs}
		}(i, q)
	}
	wg.Wait()

	seen := make(map[string]bool)
	var dedupSources []domain.SearchSource
	var validFindings []gatheredFinding
	for _, item := range results {
		if item.Query == "" && len(item.Sources) == 0 {
			continue
		}
		validFindings = append(validFindings, item)
		for _, src := range item.Sources {
			u := strings.TrimSpace(src.URL)
			if u == "" || seen[u] {
				continue
			}
			seen[u] = true
			dedupSources = append(dedupSources, src)
			if len(dedupSources) >= maxSources {
				break
			}
		}
		if len(dedupSources) >= maxSources {
			break
		}
	}
	return validFindings, dedupSources
}

func (w *DeepResearchWorkflow) synthesizeReport(ctx context.Context, topic, focus string, findings []gatheredFinding, sources []domain.SearchSource) string {
	if len(sources) == 0 {
		return fmt.Sprintf("Não foi possível coletar fontes web externas suficientes sobre %q neste momento.", topic)
	}

	var rawContext strings.Builder
	for _, f := range findings {
		if strings.TrimSpace(f.Summary) == "" {
			continue
		}
		rawContext.WriteString(fmt.Sprintf("### Frente: %s\n%s\n\n", f.Query, f.Summary))
	}
	rawContext.WriteString("### Fontes Numeradas:\n")
	for i, s := range sources {
		rawContext.WriteString(fmt.Sprintf("[%d] %s — %s\n", i+1, s.Title, s.URL))
	}

	if w.llm != nil {
		prompt := fmt.Sprintf(
			"Sintetize um relatório comparativo objetivo em português do Brasil sobre %q (foco: %q) usando EXCLUSIVAMENTE os dados coletados abaixo. Use citações numeradas [1], [2], destaque divergências entre fontes (preço/data) e inclua tabela comparativa em Markdown quando aplicável.\n\n%s",
			topic, focus, rawContext.String(),
		)
		if text := w.generateSingleText(ctx, prompt); strings.TrimSpace(text) != "" {
			return strings.TrimSpace(text)
		}
	}

	var out strings.Builder
	out.WriteString(fmt.Sprintf("## Pesquisa Profunda: %s\n\n", topic))
	for _, f := range findings {
		if strings.TrimSpace(f.Summary) != "" {
			out.WriteString(fmt.Sprintf("- **%s:** %s\n", f.Query, search.TruncateMarkdown(f.Summary, 400)))
		}
	}
	out.WriteString("\n### Fontes Verificadas\n")
	for i, s := range sources {
		out.WriteString(fmt.Sprintf("[%d] %s (%s)\n", i+1, s.Title, s.URL))
	}
	return out.String()
}

func (w *DeepResearchWorkflow) generateSingleText(ctx context.Context, prompt string) string {
	if w.llm == nil {
		return ""
	}
	req := &model.LLMRequest{
		Contents: []*genai.Content{genai.NewContentFromText(prompt, genai.RoleUser)},
	}
	for resp, err := range w.llm.GenerateContent(ctx, req, false) {
		if err != nil || resp == nil || resp.Content == nil {
			continue
		}
		var sb strings.Builder
		for _, p := range resp.Content.Parts {
			if p != nil && !p.Thought && p.Text != "" {
				sb.WriteString(p.Text)
			}
		}
		if s := strings.TrimSpace(sb.String()); s != "" {
			return s
		}
	}
	return ""
}
