package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestServer_GzipCompressesJSONAndSkipsSSE(t *testing.T) {
	srv := New()
	srv.router.Get("/test-json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"msg":"` + strings.Repeat("vito-payload-", 40) + `"}`))
	})
	srv.router.Get("/test-sse/stream", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = w.Write([]byte("data: hello\n\n"))
	})

	reqJSON := httptest.NewRequest(http.MethodGet, "/test-json", nil)
	reqJSON.Header.Set("Accept-Encoding", "gzip")
	recJSON := httptest.NewRecorder()
	srv.Router().ServeHTTP(recJSON, reqJSON)
	if got := recJSON.Header().Get("Content-Encoding"); got != "gzip" {
		t.Fatalf("expected gzip Content-Encoding for JSON, got %q", got)
	}

	reqSSE := httptest.NewRequest(http.MethodGet, "/test-sse/stream", nil)
	reqSSE.Header.Set("Accept-Encoding", "gzip")
	reqSSE.Header.Set("Accept", "text/event-stream")
	recSSE := httptest.NewRecorder()
	srv.Router().ServeHTTP(recSSE, reqSSE)
	if got := recSSE.Header().Get("Content-Encoding"); got == "gzip" {
		t.Fatalf("expected SSE NOT to be gzip-compressed")
	}
}
