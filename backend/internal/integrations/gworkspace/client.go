package gworkspace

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
)

const (
	defaultDriveBaseURL  = "https://www.googleapis.com/drive/v3"
	defaultDocsBaseURL   = "https://docs.googleapis.com/v1"
	defaultSheetsBaseURL = "https://sheets.googleapis.com/v4"
	defaultMaxReadChars  = 12000
)

// Client encapsula clientes REST leves em Go puro para Drive v3, Docs v1 e Sheets v4.
type Client struct {
	httpClient    *http.Client
	driveBaseURL  string
	docsBaseURL   string
	sheetsBaseURL string
}

// NewClient instancia o cliente HTTP com timeouts seguros e URLs oficiais Google.
func NewClient(httpClient *http.Client) *Client {
	if httpClient == nil {
		httpClient = httpx.ClientWithTimeout(15 * time.Second)
	}
	return &Client{
		httpClient:    httpClient,
		driveBaseURL:  defaultDriveBaseURL,
		docsBaseURL:   defaultDocsBaseURL,
		sheetsBaseURL: defaultSheetsBaseURL,
	}
}

func (c *Client) doJSON(ctx context.Context, method, fullURL, token string, body any, out any) error {
	var reader io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, fullURL, reader)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
	if err != nil {
		return err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("google api %s (%d): %s", method, resp.StatusCode, strings.TrimSpace(string(raw)))
	}
	if out != nil && len(raw) > 0 {
		return json.Unmarshal(raw, out)
	}
	return nil
}

func (c *Client) doText(ctx context.Context, fullURL, token string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, fullURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
	if err != nil {
		return "", err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("google api GET (%d): %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}
	return string(raw), nil
}

func truncateText(s string, maxChars int) string {
	if maxChars <= 0 {
		maxChars = defaultMaxReadChars
	}
	trimmed := strings.TrimSpace(s)
	if len(trimmed) <= maxChars {
		return trimmed
	}
	return strings.TrimSpace(trimmed[:maxChars]) + "\n\n[... conteúdo truncado ...]"
}
