package utilities

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

const imageRateLimitPerHour = 5

// ImageKeyResolver resolve a chave BYOK ativa do usuário para geração de imagem ("openai" ou "gemini").
type ImageKeyResolver interface {
	ResolveImageBYOKKey(ctx context.Context, userID string) (provider string, apiKey string, ok bool)
}

// GeneratedImage representa o resultado da geração de imagem via BYOK.
type GeneratedImage struct {
	Provider string `json:"provider"`
	ImageURL string `json:"image_url"`
	Prompt   string `json:"prompt"`
}

// ImageGenerator gera imagens sob demanda usando exclusivamente chaves BYOK e limite 5/hora.
type ImageGenerator struct {
	resolver   ImageKeyResolver
	httpClient *http.Client
	openAIURL  string
	geminiURL  string
	mu         sync.Mutex
	usage      map[string][]time.Time
	nowFn      func() time.Time
}

// NewImageGenerator instancia o gerador de imagem BYOK com rate limit.
func NewImageGenerator(resolver ImageKeyResolver, httpClient *http.Client) *ImageGenerator {
	if httpClient == nil {
		httpClient = httpx.ClientWithTimeout(30 * time.Second)
	}
	return &ImageGenerator{
		resolver:   resolver,
		httpClient: httpClient,
		openAIURL:  "https://api.openai.com/v1/images/generations",
		geminiURL:  "https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict",
		usage:      make(map[string][]time.Time),
		nowFn:      time.Now,
	}
}

// Generate gera uma imagem respeitando rate limit (5/hora) e ausência graciosa de chave BYOK.
func (g *ImageGenerator) Generate(ctx context.Context, userID, prompt, aspectRatio string) (*GeneratedImage, string, error) {
	cleanPrompt := strings.TrimSpace(prompt)
	if cleanPrompt == "" {
		return nil, "", fmt.Errorf("prompt da imagem é obrigatório")
	}
	if g.resolver == nil {
		return nil, "Geração de imagens requer uma chave BYOK própria (OpenAI ou Gemini) configurada em Perfil > Provedores de IA.", nil
	}
	provider, apiKey, ok := g.resolver.ResolveImageBYOKKey(ctx, userID)
	if !ok || strings.TrimSpace(apiKey) == "" {
		return nil, "Nenhuma chave BYOK compatível com geração de imagens (OpenAI ou Gemini) foi encontrada na sua conta. Adicione sua chave em Perfil > Provedores de IA para gerar imagens.", nil
	}

	if !g.allowRateLimit(userID) {
		return nil, "Limite horário de geração de imagens atingido (5 por hora). Tente novamente mais tarde.", nil
	}

	switch strings.ToLower(strings.TrimSpace(provider)) {
	case "openai":
		imgURL, err := g.generateOpenAI(ctx, apiKey, cleanPrompt, aspectRatio)
		if err != nil {
			return nil, "", err
		}
		return &GeneratedImage{Provider: "openai", ImageURL: imgURL, Prompt: cleanPrompt}, "", nil
	case "gemini", "google":
		imgURL, err := g.generateGemini(ctx, apiKey, cleanPrompt, aspectRatio)
		if err != nil {
			return nil, "", err
		}
		return &GeneratedImage{Provider: "gemini", ImageURL: imgURL, Prompt: cleanPrompt}, "", nil
	default:
		return nil, fmt.Sprintf("Provedor BYOK %q não suporta geração de imagens no momento.", provider), nil
	}
}

func (g *ImageGenerator) allowRateLimit(userID string) bool {
	now := g.nowFn()
	cutoff := now.Add(-1 * time.Hour)

	g.mu.Lock()
	defer g.mu.Unlock()
	prev := g.usage[userID]
	kept := prev[:0]
	for _, ts := range prev {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= imageRateLimitPerHour {
		g.usage[userID] = kept
		return false
	}
	kept = append(kept, now)
	g.usage[userID] = kept
	return true
}

func (g *ImageGenerator) generateOpenAI(ctx context.Context, apiKey, prompt, aspectRatio string) (string, error) {
	size := "1024x1024"
	switch strings.TrimSpace(aspectRatio) {
	case "16:9":
		size = "1792x1024"
	case "9:16":
		size = "1024x1792"
	}
	body, _ := json.Marshal(map[string]any{
		"model":  "dall-e-3",
		"prompt": prompt,
		"n":      1,
		"size":   size,
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.openAIURL, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+apiKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := g.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("erro OpenAI Images (%d): %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}
	var out struct {
		Data []struct {
			URL     string `json:"url"`
			B64JSON string `json:"b64_json"`
		} `json:"data"`
	}
	if err := json.Unmarshal(raw, &out); err != nil || len(out.Data) == 0 {
		return "", fmt.Errorf("resposta inesperada da API de imagens OpenAI")
	}
	if out.Data[0].URL != "" {
		return out.Data[0].URL, nil
	}
	if out.Data[0].B64JSON != "" {
		return "data:image/png;base64," + out.Data[0].B64JSON, nil
	}
	return "", fmt.Errorf("API de imagens OpenAI não retornou URL")
}

func (g *ImageGenerator) generateGemini(ctx context.Context, apiKey, prompt, aspectRatio string) (string, error) {
	ar := strings.TrimSpace(aspectRatio)
	if ar == "" {
		ar = "1:1"
	}
	body, _ := json.Marshal(map[string]any{
		"instances":  []map[string]any{{"prompt": prompt}},
		"parameters": map[string]any{"sampleCount": 1, "aspectRatio": ar},
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.geminiURL, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("x-goog-api-key", apiKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := g.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("erro Gemini Imagen (%d): %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}
	var out struct {
		Predictions []struct {
			BytesBase64Encoded string `json:"bytesBase64Encoded"`
			MimeType           string `json:"mimeType"`
		} `json:"predictions"`
	}
	if err := json.Unmarshal(raw, &out); err != nil || len(out.Predictions) == 0 || out.Predictions[0].BytesBase64Encoded == "" {
		return "", fmt.Errorf("resposta inesperada do Gemini Imagen")
	}
	mime := out.Predictions[0].MimeType
	if mime == "" {
		mime = "image/png"
	}
	return fmt.Sprintf("data:%s;base64,%s", mime, out.Predictions[0].BytesBase64Encoded), nil
}
