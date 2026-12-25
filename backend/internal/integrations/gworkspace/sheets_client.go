package gworkspace

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
)

// SpreadsheetInfo representa metadados de uma planilha no Google Sheets.
type SpreadsheetInfo struct {
	SpreadsheetID string  `json:"spreadsheetId"`
	Title         string  `json:"title"`
	URL           string  `json:"url"`
	Values        [][]any `json:"values,omitempty"`
}

// ReadRange lê os valores de um intervalo A1 na Google Sheets API v4.
func (c *Client) ReadRange(ctx context.Context, token, spreadsheetID, cellRange string) ([][]any, error) {
	cleanID := url.PathEscape(strings.TrimSpace(spreadsheetID))
	if cleanID == "" {
		return nil, fmt.Errorf("spreadsheet_id é obrigatório")
	}
	r := strings.TrimSpace(cellRange)
	if r == "" {
		r = "A1:Z50"
	}

	endpoint := fmt.Sprintf("%s/spreadsheets/%s/values/%s", c.sheetsBaseURL, cleanID, url.PathEscape(r))
	var res struct {
		Values [][]any `json:"values"`
	}
	if err := c.doJSON(ctx, http.MethodGet, endpoint, token, nil, &res); err != nil {
		return nil, err
	}
	return res.Values, nil
}

// CreateSpreadsheet cria uma nova planilha e opcionalmente grava cabeçalhos na primeira linha.
func (c *Client) CreateSpreadsheet(ctx context.Context, token, title, sheetName string, headers []string) (*SpreadsheetInfo, error) {
	cleanTitle := strings.TrimSpace(title)
	if cleanTitle == "" {
		cleanTitle = "Planilha Vito"
	}
	cleanSheet := strings.TrimSpace(sheetName)
	if cleanSheet == "" {
		cleanSheet = "Dados"
	}

	payload := map[string]any{
		"properties": map[string]any{"title": cleanTitle},
		"sheets": []map[string]any{
			{"properties": map[string]any{"title": cleanSheet}},
		},
	}

	var created struct {
		SpreadsheetID  string `json:"spreadsheetId"`
		SpreadsheetURL string `json:"spreadsheetUrl"`
		Properties     struct {
			Title string `json:"title"`
		} `json:"properties"`
	}
	if err := c.doJSON(ctx, http.MethodPost, c.sheetsBaseURL+"/spreadsheets", token, payload, &created); err != nil {
		return nil, err
	}

	if len(headers) > 0 {
		row := make([]any, len(headers))
		for i, h := range headers {
			row[i] = h
		}
		_ = c.AppendRows(ctx, token, created.SpreadsheetID, cleanSheet+"!A1", [][]any{row})
	}

	docURL := created.SpreadsheetURL
	if docURL == "" {
		docURL = fmt.Sprintf("https://docs.google.com/spreadsheets/d/%s/edit", created.SpreadsheetID)
	}
	return &SpreadsheetInfo{
		SpreadsheetID: created.SpreadsheetID,
		Title:         created.Properties.Title,
		URL:           docURL,
	}, nil
}

// AppendRows adiciona linhas ao final da tabela usando USER_ENTERED.
func (c *Client) AppendRows(ctx context.Context, token, spreadsheetID, cellRange string, rows [][]any) error {
	cleanID := url.PathEscape(strings.TrimSpace(spreadsheetID))
	if cleanID == "" {
		return fmt.Errorf("spreadsheet_id é obrigatório")
	}
	if len(rows) == 0 {
		return fmt.Errorf("rows não pode ser vazio")
	}
	r := strings.TrimSpace(cellRange)
	if r == "" {
		r = "A:Z"
	}
	endpoint := fmt.Sprintf("%s/spreadsheets/%s/values/%s:append?valueInputOption=USER_ENTERED", c.sheetsBaseURL, cleanID, url.PathEscape(r))
	return c.doJSON(ctx, http.MethodPost, endpoint, token, map[string]any{"values": rows}, nil)
}

// UpdateRange sobrescreve um intervalo específico usando USER_ENTERED (exige HITL no toolset).
func (c *Client) UpdateRange(ctx context.Context, token, spreadsheetID, cellRange string, values [][]any) error {
	cleanID := url.PathEscape(strings.TrimSpace(spreadsheetID))
	if cleanID == "" || strings.TrimSpace(cellRange) == "" {
		return fmt.Errorf("spreadsheet_id e range são obrigatórios")
	}
	endpoint := fmt.Sprintf("%s/spreadsheets/%s/values/%s?valueInputOption=USER_ENTERED", c.sheetsBaseURL, cleanID, url.PathEscape(strings.TrimSpace(cellRange)))
	return c.doJSON(ctx, http.MethodPut, endpoint, token, map[string]any{"values": values}, nil)
}
