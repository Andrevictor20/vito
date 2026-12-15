package voice

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type mockAudioTranscriber struct {
	txt string
	err error
}

func (m *mockAudioTranscriber) Transcribe(_ context.Context, _ io.Reader, _ string) (string, error) {
	return m.txt, m.err
}

func TestGeminiAudioTranscriber_Success(t *testing.T) {
	var requestedPath string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestedPath = r.URL.Path
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"candidates": []map[string]any{
				{
					"content": map[string]any{
						"parts": []map[string]any{
							{"text": "Agenda reunião amanhã às 10h."},
						},
					},
				},
			},
		})
	}))
	defer server.Close()

	tr := NewGeminiAudioTranscriber("test-key")
	tr.baseURL = server.URL
	tr.httpClient = server.Client()

	got, err := tr.Transcribe(context.Background(), bytes.NewReader([]byte("fake-wav-bytes")), "voice.wav")
	if err != nil {
		t.Fatalf("Transcribe falhou: %v", err)
	}
	if !strings.Contains(requestedPath, "gemini-3.8-flash-lite") {
		t.Errorf("esperava uso de gemini-3.8-flash-lite, path=%q", requestedPath)
	}
	if got != "Agenda reunião amanhã às 10h." {
		t.Errorf("transcrição inesperada: %q", got)
	}
}

func TestCascadeAudioTranscriber_FallbackOnPrimaryError(t *testing.T) {
	c := NewCascadeAudioTranscriber(
		&mockAudioTranscriber{err: errors.New("groq 429")},
		&mockAudioTranscriber{txt: "Texto via Gemini fallback"},
	)

	got, err := c.Transcribe(context.Background(), bytes.NewReader([]byte("abc")), "voice.wav")
	if err != nil {
		t.Fatalf("esperava sucesso no fallback, obteve %v", err)
	}
	if got != "Texto via Gemini fallback" {
		t.Errorf("esperava fallback, obteve %q", got)
	}
}
