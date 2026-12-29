package service

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// CloudflareShortenerService encurta URLs via Cloudflare Worker + Workers KV (provedor principal, ex.: https://v.rasppi.cloud).
type CloudflareShortenerService struct {
	workerURL string
	apiToken  string
	client    *http.Client
}

// NewCloudflareShortenerService cria o cliente do encurtador Cloudflare Workers + KV.
func NewCloudflareShortenerService(workerURL, apiToken string) *CloudflareShortenerService {
	return &CloudflareShortenerService{
		workerURL: strings.TrimRight(strings.TrimSpace(workerURL), "/"),
		apiToken:  strings.TrimSpace(apiToken),
		client:    httpx.ClientWithTimeout(3 * time.Second),
	}
}

// SetTimeout ajusta o timeout HTTP (útil para testes).
func (s *CloudflareShortenerService) SetTimeout(d time.Duration) {
	if d > 0 {
		s.client.Timeout = d
	}
}

// Configured informa se URL e token do Worker foram definidos.
func (s *CloudflareShortenerService) Configured() bool {
	return s != nil && s.workerURL != "" && s.apiToken != ""
}

// ShortenLink cria/atualiza um link curto no Workers KV via POST {workerURL}/api/shorten.
func (s *CloudflareShortenerService) ShortenLink(ctx context.Context, targetURL, key string) (string, error) {
	if !s.Configured() {
		return "", fmt.Errorf("cloudflare shortener não configurado")
	}
	payload, err := json.Marshal(map[string]string{
		"key":        strings.TrimSpace(key),
		"target_url": strings.TrimSpace(targetURL),
	})
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.workerURL+"/api/shorten", bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.apiToken)

	resp, err := s.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("cloudflare shortener retornou status %d", resp.StatusCode)
	}
	var out struct {
		ShortURL string `json:"short_url"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", err
	}
	short := strings.TrimSpace(out.ShortURL)
	if short == "" {
		return "", fmt.Errorf("cloudflare shortener retornou short_url vazia")
	}
	return short, nil
}

// ChainedLinkShortener tenta o provedor principal (Cloudflare) e cai automaticamente no fallback (Short.io).
type ChainedLinkShortener struct {
	primary  LinkShortener
	fallback LinkShortener
}

// NewChainedLinkShortener cria o encurtador em cadeia (Cloudflare -> Short.io -> targetURL original).
func NewChainedLinkShortener(primary, fallback LinkShortener) *ChainedLinkShortener {
	return &ChainedLinkShortener{primary: primary, fallback: fallback}
}

// ShortenLink tenta primeiro Cloudflare; se falhar ou não estiver configurado, usa Short.io.
func (c *ChainedLinkShortener) ShortenLink(ctx context.Context, targetURL, key string) (string, error) {
	if c.primary != nil {
		if short, err := c.primary.ShortenLink(ctx, targetURL, key); err == nil && strings.TrimSpace(short) != "" {
			return short, nil
		}
	}
	if c.fallback != nil {
		if short, err := c.fallback.ShortenLink(ctx, targetURL, key); err == nil && strings.TrimSpace(short) != "" {
			return short, nil
		}
	}
	return targetURL, nil
}
