package gworkspace

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

const (
	mimeGoogleDoc   = "application/vnd.google-apps.document"
	mimeGoogleSheet = "application/vnd.google-apps.spreadsheet"
)

// DriveFile representa um item retornado pela Drive API v3.
type DriveFile struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	MimeType     string `json:"mimeType"`
	WebViewLink  string `json:"webViewLink"`
	ModifiedTime string `json:"modifiedTime"`
	Shared       bool   `json:"shared"`
	OwnedByMe    bool   `json:"ownedByMe"`
}

// SearchFiles busca arquivos no Google Drive por nome/conteúdo e tipo opcional.
func (c *Client) SearchFiles(ctx context.Context, token, query, mimeType string, limit int) ([]DriveFile, error) {
	if limit <= 0 || limit > 25 {
		limit = 10
	}

	var clauses []string
	clauses = append(clauses, "trashed = false")
	if q := strings.TrimSpace(query); q != "" {
		escaped := strings.ReplaceAll(q, `'`, `\'`)
		clauses = append(clauses, fmt.Sprintf("(name contains '%s' or fullText contains '%s')", escaped, escaped))
	}
	switch strings.ToLower(strings.TrimSpace(mimeType)) {
	case "docs", "doc", "document":
		clauses = append(clauses, fmt.Sprintf("mimeType = '%s'", mimeGoogleDoc))
	case "sheets", "sheet", "spreadsheet":
		clauses = append(clauses, fmt.Sprintf("mimeType = '%s'", mimeGoogleSheet))
	case "pdf":
		clauses = append(clauses, "mimeType = 'application/pdf'")
	case "":
	default:
		escapedMime := strings.ReplaceAll(strings.TrimSpace(mimeType), `'`, `\'`)
		clauses = append(clauses, fmt.Sprintf("mimeType = '%s'", escapedMime))
	}

	params := url.Values{}
	params.Set("q", strings.Join(clauses, " and "))
	params.Set("pageSize", strconv.Itoa(limit))
	params.Set("fields", "files(id,name,mimeType,webViewLink,modifiedTime,shared,ownedByMe)")
	params.Set("orderBy", "modifiedTime desc")

	var res struct {
		Files []DriveFile `json:"files"`
	}
	if err := c.doJSON(ctx, http.MethodGet, c.driveBaseURL+"/files?"+params.Encode(), token, nil, &res); err != nil {
		return nil, err
	}
	return res.Files, nil
}

// ReadFile obtém metadados e exporta conteúdo de Docs (texto) ou Sheets (CSV) com truncamento seguro.
func (c *Client) ReadFile(ctx context.Context, token, fileID string, maxChars int) (*DriveFile, string, error) {
	cleanID := url.PathEscape(strings.TrimSpace(fileID))
	if cleanID == "" {
		return nil, "", fmt.Errorf("file_id é obrigatório")
	}

	var meta DriveFile
	metaURL := fmt.Sprintf("%s/files/%s?fields=id,name,mimeType,webViewLink,modifiedTime,shared,ownedByMe", c.driveBaseURL, cleanID)
	if err := c.doJSON(ctx, http.MethodGet, metaURL, token, nil, &meta); err != nil {
		return nil, "", err
	}

	var contentURL string
	switch meta.MimeType {
	case mimeGoogleDoc:
		contentURL = fmt.Sprintf("%s/files/%s/export?mimeType=text/plain", c.driveBaseURL, cleanID)
	case mimeGoogleSheet:
		contentURL = fmt.Sprintf("%s/files/%s/export?mimeType=text/csv", c.driveBaseURL, cleanID)
	default:
		contentURL = fmt.Sprintf("%s/files/%s?alt=media", c.driveBaseURL, cleanID)
	}

	text, err := c.doText(ctx, contentURL, token)
	if err != nil {
		return &meta, "", err
	}
	return &meta, truncateText(text, maxChars), nil
}
