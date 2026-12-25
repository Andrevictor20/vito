package voice

import (
	"context"
	"errors"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"io"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"google.golang.org/genai"
)

// GeminiAudioTranscriber transcreve arquivos de áudio usando o SDK google.golang.org/genai.
type GeminiAudioTranscriber struct {
	apiKey     string
	baseURL    string
	httpClient *http.Client
}

// NewGeminiAudioTranscriber cria um transcritor de áudio via Gemini Flash/Lite.
func NewGeminiAudioTranscriber(apiKey string) *GeminiAudioTranscriber {
	return &GeminiAudioTranscriber{
		apiKey:     apiKey,
		baseURL:    "https://generativelanguage.googleapis.com",
		httpClient: httpx.ClientWithTimeout(45 * time.Second),
	}
}

func resolveAudioMime(filename string) string {
	switch strings.ToLower(filepath.Ext(strings.TrimSpace(filename))) {
	case ".wav":
		return "audio/wav"
	case ".mp3":
		return "audio/mpeg"
	case ".ogg", ".opus":
		return "audio/ogg"
	case ".webm":
		return "audio/webm"
	case ".flac":
		return "audio/flac"
	default:
		return "audio/mp4"
	}
}

// Transcribe envia os bytes de áudio ao Gemini e retorna apenas a transcrição limpa em PT-BR.
func (g *GeminiAudioTranscriber) Transcribe(ctx context.Context, audioReader io.Reader, filename string) (string, error) {
	if strings.TrimSpace(g.apiKey) == "" {
		return "", errors.New("gemini api key não configurada para transcrição de áudio")
	}

	audioBytes, err := io.ReadAll(io.LimitReader(audioReader, 25<<20))
	if err != nil {
		return "", fmt.Errorf("falha ao ler áudio para transcrição Gemini: %w", err)
	}
	if len(audioBytes) == 0 {
		return "", errors.New("áudio vazio para transcrição")
	}

	client, err := genai.NewClient(ctx, &genai.ClientConfig{
		APIKey:     g.apiKey,
		Backend:    genai.BackendGeminiAPI,
		HTTPClient: g.httpClient,
		HTTPOptions: genai.HTTPOptions{
			BaseURL:    g.baseURL,
			APIVersion: "v1beta",
		},
	})
	if err != nil {
		return "", fmt.Errorf("falha ao criar cliente genai para transcrição: %w", err)
	}

	mime := resolveAudioMime(filename)
	contents := []*genai.Content{
		{
			Role: genai.RoleUser,
			Parts: []*genai.Part{
				genai.NewPartFromText("Transcreva fielmente a fala deste áudio em Português do Brasil (PT-BR). Retorne apenas o texto transcrito, sem comentários ou aspas."),
				genai.NewPartFromBytes(audioBytes, mime),
			},
		},
	}

	models := []string{"gemini-3.8-flash-lite", "gemini-3.8-flash"}
	var lastErr error
	for _, m := range models {
		res, genErr := client.Models.GenerateContent(ctx, m, contents, nil)
		if genErr != nil {
			lastErr = genErr
			continue
		}
		txt := strings.TrimSpace(res.Text())
		if txt != "" {
			return txt, nil
		}
		lastErr = errors.New("resposta vazia do Gemini na transcrição")
	}
	return "", fmt.Errorf("falha na transcrição via Gemini: %w", lastErr)
}

// CascadeAudioTranscriber tenta o transcritor primário e aciona o fallback em caso de falha.
type CascadeAudioTranscriber struct {
	primary  AudioTranscriber
	fallback AudioTranscriber
}

// NewCascadeAudioTranscriber cria um transcritor em cascata resiliente.
func NewCascadeAudioTranscriber(primary, fallback AudioTranscriber) *CascadeAudioTranscriber {
	return &CascadeAudioTranscriber{primary: primary, fallback: fallback}
}

// Transcribe executa primary e cai para fallback se primary falhar ou retornar texto vazio.
func (c *CascadeAudioTranscriber) Transcribe(ctx context.Context, audioReader io.Reader, filename string) (string, error) {
	audioBytes, err := io.ReadAll(io.LimitReader(audioReader, 25<<20))
	if err != nil {
		return "", err
	}

	if c.primary != nil {
		txt, pErr := c.primary.Transcribe(ctx, strings.NewReader(string(audioBytes)), filename)
		if pErr == nil && strings.TrimSpace(txt) != "" {
			return txt, nil
		}
		if c.fallback == nil {
			return txt, pErr
		}
	}
	if c.fallback != nil {
		return c.fallback.Transcribe(ctx, strings.NewReader(string(audioBytes)), filename)
	}
	return "", errors.New("nenhum transcritor de áudio disponível")
}
