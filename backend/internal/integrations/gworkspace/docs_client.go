package gworkspace

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
)

// DocsDocument representa um documento lido ou criado na Google Docs API v1.
type DocsDocument struct {
	DocumentID string `json:"documentId"`
	Title      string `json:"title"`
	Text       string `json:"text,omitempty"`
	EndIndex   int    `json:"endIndex,omitempty"`
	URL        string `json:"url,omitempty"`
}

type rawDocsResponse struct {
	DocumentID string `json:"documentId"`
	Title      string `json:"title"`
	Body       struct {
		Content []struct {
			EndIndex  int `json:"endIndex"`
			Paragraph *struct {
				Elements []struct {
					TextRun *struct {
						Content string `json:"content"`
					} `json:"textRun"`
				} `json:"elements"`
			} `json:"paragraph"`
		} `json:"content"`
	} `json:"body"`
}

// ReadDocument lê um Google Doc e extrai o texto plano + endIndex atual.
func (c *Client) ReadDocument(ctx context.Context, token, documentID string) (*DocsDocument, error) {
	cleanID := url.PathEscape(strings.TrimSpace(documentID))
	if cleanID == "" {
		return nil, fmt.Errorf("document_id é obrigatório")
	}

	var raw rawDocsResponse
	endpoint := fmt.Sprintf("%s/documents/%s", c.docsBaseURL, cleanID)
	if err := c.doJSON(ctx, http.MethodGet, endpoint, token, nil, &raw); err != nil {
		return nil, err
	}

	var sb strings.Builder
	endIdx := 1
	for _, block := range raw.Body.Content {
		if block.EndIndex > endIdx {
			endIdx = block.EndIndex
		}
		if block.Paragraph == nil {
			continue
		}
		for _, el := range block.Paragraph.Elements {
			if el.TextRun != nil {
				sb.WriteString(el.TextRun.Content)
			}
		}
	}

	return &DocsDocument{
		DocumentID: raw.DocumentID,
		Title:      raw.Title,
		Text:       truncateText(sb.String(), defaultMaxReadChars),
		EndIndex:   endIdx,
		URL:        fmt.Sprintf("https://docs.google.com/document/d/%s/edit", raw.DocumentID),
	}, nil
}

// CreateDocument cria um Google Doc e aplica o conteúdo Markdown inicial via batchUpdate.
func (c *Client) CreateDocument(ctx context.Context, token, title, markdown string) (*DocsDocument, error) {
	cleanTitle := strings.TrimSpace(title)
	if cleanTitle == "" {
		cleanTitle = "Documento Vito"
	}

	var created struct {
		DocumentID string `json:"documentId"`
		Title      string `json:"title"`
	}
	if err := c.doJSON(ctx, http.MethodPost, c.docsBaseURL+"/documents", token, map[string]any{"title": cleanTitle}, &created); err != nil {
		return nil, err
	}

	if reqs := MarkdownToDocsRequests(markdown, 1); len(reqs) > 0 {
		endpoint := fmt.Sprintf("%s/documents/%s:batchUpdate", c.docsBaseURL, url.PathEscape(created.DocumentID))
		if err := c.doJSON(ctx, http.MethodPost, endpoint, token, map[string]any{"requests": reqs}, nil); err != nil {
			return nil, fmt.Errorf("documento criado (%s), mas falha ao inserir conteúdo: %w", created.DocumentID, err)
		}
	}

	return &DocsDocument{
		DocumentID: created.DocumentID,
		Title:      created.Title,
		URL:        fmt.Sprintf("https://docs.google.com/document/d/%s/edit", created.DocumentID),
	}, nil
}

// AppendDocument adiciona uma seção Markdown ao final de um Google Doc existente.
func (c *Client) AppendDocument(ctx context.Context, token, documentID, markdown string) (*DocsDocument, error) {
	doc, err := c.ReadDocument(ctx, token, documentID)
	if err != nil {
		return nil, err
	}
	insertAt := doc.EndIndex - 1
	if insertAt < 1 {
		insertAt = 1
	}
	reqs := MarkdownToDocsRequests(markdown, insertAt)
	if len(reqs) > 0 {
		endpoint := fmt.Sprintf("%s/documents/%s:batchUpdate", c.docsBaseURL, url.PathEscape(doc.DocumentID))
		if err := c.doJSON(ctx, http.MethodPost, endpoint, token, map[string]any{"requests": reqs}, nil); err != nil {
			return nil, err
		}
	}
	return doc, nil
}
