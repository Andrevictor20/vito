package toolsets

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/ai/search"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// DeepResearchRunner abstrai a execução multi-passo ADK de pesquisa profunda sem ciclo de import.
type DeepResearchRunner interface {
	ExecuteDeepResearch(ctx context.Context, topic, depth, focus, channel string) (string, []domain.SearchSource, error)
}

// SearchToolset implementa a Macro-Ferramenta web_and_vertical_search com coletores especializados,
// leitor web aprofundado (read_page) e Deep Research multi-frentes.
type SearchToolset struct {
	subagent          *search.VerticalSearchSubagent
	financeCollector  *search.FinanceCollector
	shoppingCollector *search.ShoppingCollector
	webReader         search.WebReader
	deepResearcher    DeepResearchRunner
}

// NewSearchToolset instancia o toolset conectando os coletores verticais, o subagente factual e o leitor web.
func NewSearchToolset(subagent ...*search.VerticalSearchSubagent) *SearchToolset {
	var sub *search.VerticalSearchSubagent
	if len(subagent) > 0 && subagent[0] != nil {
		sub = subagent[0]
	} else {
		sub = search.NewVerticalSearchSubagent(search.DefaultSearXNGClient())
	}

	return &SearchToolset{
		subagent:          sub,
		financeCollector:  &search.FinanceCollector{},
		shoppingCollector: &search.ShoppingCollector{SearXNG: search.DefaultSearXNGClient()},
		webReader:         search.DefaultWebReader(),
	}
}

func (t *SearchToolset) SetFinanceCollector(fc *search.FinanceCollector) {
	t.financeCollector = fc
}

func (t *SearchToolset) SetWebReader(wr search.WebReader) {
	t.webReader = wr
}

func (t *SearchToolset) SetDeepResearcher(dr DeepResearchRunner) {
	t.deepResearcher = dr
}

func (t *SearchToolset) Name() domain.ToolsetName {
	return domain.ToolsetWebSearch
}

func (t *SearchToolset) Description() string {
	return "Realiza buscas factuais em tempo real na web, coletores verticais e leitura aprofundada de links/páginas web com extração de Markdown."
}

func (t *SearchToolset) IsWriteOperation(op string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	return false, false, nil // Busca e leitura web são operações puramente de leitura
}

func (t *SearchToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, op string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	var params struct {
		Query    string `json:"query"`
		Category string `json:"category"`
		URL      string `json:"url"`
		Topic    string `json:"topic"`
		Depth    string `json:"depth"`
		Focus    string `json:"focus"`
		Params   *struct {
			Query    string `json:"query"`
			Category string `json:"category"`
			URL      string `json:"url"`
			Topic    string `json:"topic"`
			Depth    string `json:"depth"`
			Focus    string `json:"focus"`
		} `json:"params"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
		if params.Params != nil {
			if params.Query == "" {
				params.Query = params.Params.Query
			}
			if params.Category == "" {
				params.Category = params.Params.Category
			}
			if params.URL == "" {
				params.URL = params.Params.URL
			}
			if params.Topic == "" {
				params.Topic = params.Params.Topic
			}
			if params.Depth == "" {
				params.Depth = params.Params.Depth
			}
			if params.Focus == "" {
				params.Focus = params.Params.Focus
			}
		}
	}

	normOp := strings.ToLower(strings.TrimSpace(op))

	if normOp == "deep_research" {
		topic := strings.TrimSpace(params.Topic)
		if topic == "" {
			topic = strings.TrimSpace(params.Query)
		}
		if topic == "" {
			return nil, fmt.Errorf("parâmetro topic é obrigatório para deep_research")
		}
		channel := ""
		if execCtx != nil {
			channel = execCtx.Channel
		}
		if strings.EqualFold(strings.TrimSpace(channel), "voice") {
			return &domain.ToolExecutionResult{
				Status:        "COMPLETED",
				SummaryForLLM: "Pesquisa profunda (Deep Research) está disponível apenas no chat de texto.",
			}, nil
		}
		if t.deepResearcher == nil {
			return nil, fmt.Errorf("motor de deep_research não configurado")
		}
		summary, sources, err := t.deepResearcher.ExecuteDeepResearch(ctx, topic, params.Depth, params.Focus, channel)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:                "COMPLETED",
			SummaryForLLM:         summary,
			Sources:               sources,
			MarksContextAsTainted: true,
			TaintSourceLabel:      "web_deep_research",
		}, nil
	}

	// Roteamento para Leitura Aprofundada de Página (read_page)
	if normOp == "read_page" || (normOp == "search" && strings.TrimSpace(params.URL) != "" && strings.TrimSpace(params.Query) == "") {
		targetURL := strings.TrimSpace(params.URL)
		if targetURL == "" && strings.HasPrefix(strings.TrimSpace(params.Query), "http") {
			targetURL = strings.TrimSpace(params.Query)
		}
		if targetURL == "" {
			return nil, fmt.Errorf("parâmetro url é obrigatório para a operação read_page")
		}

		reader := t.webReader
		if reader == nil {
			reader = search.DefaultWebReader()
		}

		page, err := reader.ReadURL(ctx, targetURL)
		if err != nil {
			return nil, fmt.Errorf("falha ao ler página %q: %w", targetURL, err)
		}

		snippetLen := 300
		if len(page.Markdown) < snippetLen {
			snippetLen = len(page.Markdown)
		}

		summary := fmt.Sprintf("Conteúdo completo extraído da página %q (%s) via %s:\n\n%s", page.Title, page.URL, page.Source, page.Markdown)
		sources := []domain.SearchSource{
			{
				Title:   page.Title,
				URL:     page.URL,
				Snippet: page.Markdown[:snippetLen],
			},
		}

		return &domain.ToolExecutionResult{
			Status:                "COMPLETED",
			SummaryForLLM:         summary,
			Sources:               sources,
			MarksContextAsTainted: true,
			TaintSourceLabel:      "web_read_page",
		}, nil
	}

	query := strings.TrimSpace(params.Query)
	if query == "" {
		return nil, fmt.Errorf("termo de pesquisa query é obrigatório")
	}

	cat := strings.ToLower(strings.TrimSpace(params.Category))
	if cat == "" || cat == "general" {
		if len(search.DetectCurrencies(query)) > 0 || (t.financeCollector != nil && t.financeCollector.Supports(&domain.Trigger{Title: query, Query: query})) {
			cat = "finance"
		} else if cat == "" {
			cat = "general"
		}
	}

	var sources []domain.SearchSource
	var summary string
	var searchErr error

	// 1. Roteamento por Categoria Vertical
	switch cat {
	case "finance":
		if t.financeCollector != nil {
			trigger := &domain.Trigger{
				Title:    query,
				Query:    query,
				Category: domain.CategoryFinance,
			}
			points, err := t.financeCollector.Fetch(ctx, trigger)
			if err == nil && len(points) > 0 {
				var summaries []string
				for _, pt := range points {
					url := pt.Link
					if url == "" {
						url = "https://economia.awesomeapi.com.br"
					}
					sources = append(sources, domain.SearchSource{
						Title:   pt.Title,
						URL:     url,
						Snippet: fmt.Sprintf("%s (Valor: %s)", pt.Source, pt.Value),
					})
					summaries = append(summaries, pt.Title)
				}
				summary = fmt.Sprintf("Cotações financeiras apuradas para %q:\n- %s", query, strings.Join(summaries, "\n- "))
			} else {
				searchErr = err
			}
		}

	case "shopping":
		if t.shoppingCollector != nil {
			trigger := &domain.Trigger{
				Title:    query,
				Query:    query,
				Category: domain.CategoryShopping,
			}
			points, err := t.shoppingCollector.Fetch(ctx, trigger)
			if err == nil && len(points) > 0 {
				var summaries []string
				for _, pt := range points {
					sources = append(sources, domain.SearchSource{
						Title:   pt.Title,
						URL:     pt.Link,
						Snippet: pt.Source,
					})
					if len(summaries) < 5 {
						summaries = append(summaries, pt.Title)
					}
				}
				summary = fmt.Sprintf("Produtos e preços encontrados para %q:\n- %s", query, strings.Join(summaries, "\n- "))
			} else {
				searchErr = err
			}
		}

	case "news":
		items, err := search.FetchGoogleNews(ctx, query, 5)
		if err == nil && len(items) > 0 {
			var summaries []string
			for _, it := range items {
				sources = append(sources, domain.SearchSource{
					Title:   it.Title,
					URL:     it.Link,
					Snippet: it.Source,
				})
				if len(summaries) < 3 {
					summaries = append(summaries, fmt.Sprintf("%s (%s)", it.Title, it.Source))
				}
			}
			summary = fmt.Sprintf("Notícias factuais recentes sobre %q:\n- %s", query, strings.Join(summaries, "\n- "))
		} else {
			searchErr = err
		}
	}

	// 2. Fallback para VerticalSearchSubagent se a categoria vertical falhou ou for "general"
	if len(sources) == 0 && t.subagent != nil {
		subSources, subSummary, err := t.subagent.Search(ctx, query, cat)
		if err == nil && len(subSources) > 0 {
			sources = subSources
			summary = subSummary
			searchErr = nil
		} else if searchErr == nil {
			searchErr = err
		}
	}

	// 3. Fallback informativo caso nada tenha retornado
	if len(sources) == 0 {
		summary = fmt.Sprintf("A busca externa em tempo real para %q na vertical %s não retornou páginas indexadas imediatas. Responda ao usuário com clareza utilizando sua base de conhecimento consolidada sobre o assunto de forma honesta e transparente.", query, cat)
	} else if t.webReader != nil && (cat == "general" || shouldDeepScrape(query, op)) {
		// Aprofundamento com Web Scraping sob demanda da fonte principal encontrada (máx 2.5s)
		firstURL := strings.TrimSpace(sources[0].URL)
		if strings.HasPrefix(firstURL, "http://") || strings.HasPrefix(firstURL, "https://") {
			if !strings.Contains(firstURL, "awesomeapi.com.br") && !strings.Contains(firstURL, "brapi.dev") {
				readCtx, readCancel := context.WithTimeout(ctx, 2500*time.Millisecond)
				page, err := t.webReader.ReadURL(readCtx, firstURL)
				readCancel()
				if err == nil && page != nil && strings.TrimSpace(page.Markdown) != "" {
					cleanMd := strings.TrimSpace(page.Markdown)
					runes := []rune(cleanMd)
					maxRunes := 1500
					if len(runes) > maxRunes {
						cleanMd = string(runes[:maxRunes]) + "\n... [conteúdo truncado para síntese]"
					}
					summary = fmt.Sprintf("%s\n\n[Conteúdo Aprofundado da Fonte Principal (%s - %s)]:\n%s", summary, page.Title, page.URL, cleanMd)
				}
			}
		}
	}

	return &domain.ToolExecutionResult{
		Status:                "COMPLETED",
		SummaryForLLM:         summary,
		Sources:               sources,
		MarksContextAsTainted: true, // Dados da web aberta contaminam o contexto contra injeção de prompt
		TaintSourceLabel:      "web_search_results",
	}, nil
}

func shouldDeepScrape(query, op string) bool {
	normOp := strings.ToLower(strings.TrimSpace(op))
	if normOp == "read_page" {
		return true
	}
	q := strings.ToLower(query)
	return strings.Contains(q, "ler página") || strings.Contains(q, "leia a página") || strings.Contains(q, "resuma o link") || strings.Contains(q, "abrir link") || strings.Contains(q, "conteúdo completo") || strings.Contains(q, "detalhes do link")
}

// BotActions declara as ações de pesquisa web disponíveis para Bots (Plano 04 §3 / Fase 5).
func (t *SearchToolset) BotActions() []domain.BotActionSpec {
	return []domain.BotActionSpec{
		{
			AppKey:      "web",
			ActionKey:   "web:search",
			Label:       "Pesquisar fontes",
			Description: "Pesquisa informações em tempo real e lê páginas da web.",
			IsWrite:     false,
			AlwaysAsk:   false,
			Operations:  []string{"search", "read_page"},
		},
	}
}
