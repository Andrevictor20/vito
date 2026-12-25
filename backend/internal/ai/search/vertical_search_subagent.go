package search

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// VerticalSearchSubagent encapsula busca factual isolada via SearXNG ou Gemini Grounding com fallback para RSS.
type VerticalSearchSubagent struct {
	searxng    *SearXNGClient
	apiKey     string
	model      string
	baseURL    string
	httpClient *http.Client
}

// NewVerticalSearchSubagent cria um novo subagente de busca factual.
func NewVerticalSearchSubagent(searxng *SearXNGClient) *VerticalSearchSubagent {
	return &VerticalSearchSubagent{
		searxng:    searxng,
		httpClient: httpx.ClientWithTimeout(10 * time.Second),
	}
}

// SetGeminiConfig permite configurar as credenciais do Google AI Studio para Grounding.
func (s *VerticalSearchSubagent) SetGeminiConfig(apiKey, model, baseURL string) {
	s.apiKey = apiKey
	s.model = model
	s.baseURL = baseURL
}

// Search executa a busca factual isolada retornando fontes verificadas e um resumo factual.
func (s *VerticalSearchSubagent) Search(ctx context.Context, query, category string) ([]domain.SearchSource, string, error) {
	cleanQuery := strings.TrimSpace(query)
	if cleanQuery == "" {
		return nil, "", fmt.Errorf("termo de pesquisa não pode ser vazio")
	}

	cat := strings.TrimSpace(category)
	if cat == "" {
		cat = "general"
	}

	// 0. Se a query for uma URL direta, executa leitura aprofundada imediata via WebReader
	if strings.HasPrefix(cleanQuery, "http://") || strings.HasPrefix(cleanQuery, "https://") {
		reader := DefaultWebReader()
		if page, err := reader.ReadURL(ctx, cleanQuery); err == nil && page != nil {
			snippet := TruncateMarkdown(page.Markdown, 300)
			sources := []domain.SearchSource{
				{
					Title:   page.Title,
					URL:     page.URL,
					Snippet: snippet,
				},
			}
			summary := fmt.Sprintf("Conteúdo extraído da página %q (%s) via %s:\n%s", page.Title, page.URL, page.Source, page.Markdown)
			return sources, summary, nil
		}
	}

	// 1. Tentar SearXNG se disponível
	sClient := s.searxng
	if sClient == nil {
		sClient = DefaultSearXNGClient()
	}

	if sClient != nil {
		opts := SearXNGQueryOptions{
			Category: cat,
			Language: "pt-BR",
		}
		if cat == "news" {
			opts.TimeRange = "month"
		}
		results, err := sClient.Search(ctx, cleanQuery, opts)
		if (err != nil || len(results) == 0) && opts.TimeRange != "" {
			// Tenta novamente sem restrição temporal caso a busca restrita não encontre resultados
			optsNoTime := opts
			optsNoTime.TimeRange = ""
			if fallbackResults, fallbackErr := sClient.Search(ctx, cleanQuery, optsNoTime); fallbackErr == nil && len(fallbackResults) > 0 {
				results = fallbackResults
				err = nil
			}
		}

		if err == nil && len(results) > 0 {
			var sources []domain.SearchSource
			var snippets []string
			for _, r := range results {
				sources = append(sources, domain.SearchSource{
					Title:   r.Title,
					URL:     r.URL,
					Snippet: r.Content,
				})
				if len(snippets) < 3 && r.Content != "" {
					snippets = append(snippets, fmt.Sprintf("- %s: %s", r.Title, r.Content))
				}
			}
			summary := fmt.Sprintf("Informações apuradas via SearXNG (%s) para %q:\n%s", cat, cleanQuery, strings.Join(snippets, "\n"))
			return sources, summary, nil
		}
	}

	// 2. Tentar Gemini Grounding se configurado
	if s.apiKey != "" {
		sources, summary, err := s.searchViaGeminiGrounding(ctx, cleanQuery)
		if err == nil && len(sources) > 0 {
			return sources, summary, nil
		}
	}

	// 3. Fallback: Google News RSS
	newsItems, err := FetchGoogleNews(ctx, cleanQuery, 5, s.httpClient)
	if err == nil && len(newsItems) > 0 {
		var sources []domain.SearchSource
		var bullets []string
		for _, item := range newsItems {
			sources = append(sources, domain.SearchSource{
				Title:   item.Title,
				URL:     item.Link,
				Snippet: item.Source,
			})
			if len(bullets) < 3 {
				bullets = append(bullets, fmt.Sprintf("- %s (%s)", item.Title, item.Source))
			}
		}
		summary := fmt.Sprintf("Notícias factuais recentes encontradas para %q:\n%s", cleanQuery, strings.Join(bullets, "\n"))
		return sources, summary, nil
	}

	return nil, "", fmt.Errorf("nenhum resultado factual encontrado para %q", cleanQuery)
}

func (s *VerticalSearchSubagent) searchViaGeminiGrounding(ctx context.Context, query string) ([]domain.SearchSource, string, error) {
	apiKey := s.apiKey
	model := s.model
	baseURL := s.baseURL
	if baseURL == "" {
		baseURL = "https://generativelanguage.googleapis.com"
	}
	if model == "" {
		model = "gemini-3.5-flash-lite"
	}
	if apiKey == "" {
		return nil, "", fmt.Errorf("chave de api do gemini não fornecida")
	}

	prompt := fmt.Sprintf("Pesquise dados reais e atualizados na web brasileira sobre: %s. Resuma os fatos em 2 a 3 frases objetivas.", query)
	reqBody := map[string]any{
		"contents": []map[string]any{
			{"role": "user", "parts": []map[string]string{{"text": prompt}}},
		},
		"tools": []map[string]any{
			{"googleSearch": map[string]any{}},
		},
	}
	jsonBytes, err := json.Marshal(reqBody)
	if err != nil {
		return nil, "", err
	}

	reqURL := fmt.Sprintf("%s/v1beta/models/%s:generateContent?key=%s", baseURL, model, apiKey)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, reqURL, bytes.NewBuffer(jsonBytes))
	if err != nil {
		return nil, "", err
	}
	httpReq.Header.Set("Content-Type", "application/json")

	resp, err := s.httpClient.Do(httpReq)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		respBytes, _ := io.ReadAll(resp.Body)
		return nil, "", fmt.Errorf("gemini grounding error %d: %s", resp.StatusCode, string(respBytes))
	}

	var gResp struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
			GroundingMetadata *struct {
				GroundingChunks []struct {
					Web struct {
						URI   string `json:"uri"`
						Title string `json:"title"`
					} `json:"web"`
				} `json:"groundingChunks"`
			} `json:"groundingMetadata"`
		} `json:"candidates"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&gResp); err != nil {
		return nil, "", err
	}

	if len(gResp.Candidates) == 0 {
		return nil, "", fmt.Errorf("nenhum candidato retornado pelo grounding")
	}

	cand := gResp.Candidates[0]
	var text string
	if len(cand.Content.Parts) > 0 {
		text = strings.TrimSpace(cand.Content.Parts[0].Text)
	}

	var sources []domain.SearchSource
	if cand.GroundingMetadata != nil {
		for _, chunk := range cand.GroundingMetadata.GroundingChunks {
			if chunk.Web.URI != "" {
				sources = append(sources, domain.SearchSource{
					Title:   chunk.Web.Title,
					URL:     chunk.Web.URI,
					Snippet: "Google Search Grounding",
				})
			}
		}
	}

	if len(sources) == 0 {
		sources = append(sources, domain.SearchSource{
			Title:   "Google Search",
			URL:     "https://www.google.com/search?q=" + query,
			Snippet: text,
		})
	}

	return sources, text, nil
}
