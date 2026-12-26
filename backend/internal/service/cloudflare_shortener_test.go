package service

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

type stubShortener struct {
	url   string
	err   error
	calls int
}

func (s *stubShortener) ShortenLink(_ context.Context, _, _ string) (string, error) {
	s.calls++
	return s.url, s.err
}

func TestChainedLinkShortener_CloudflarePrimaryThenShortIoFallback(t *testing.T) {
	cfServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/shorten" || r.Header.Get("Authorization") != "Bearer secret-cf" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"short_url": "https://go.rasppi.cloud/floripa"})
	}))
	defer cfServer.Close()

	cf := NewCloudflareShortenerService(cfServer.URL, "secret-cf")
	fallback := &stubShortener{url: "https://link.vito.cloud/floripa"}
	chain := NewChainedLinkShortener(cf, fallback)

	// 1. Cloudflare OK -> usa Cloudflare e NÃO chama Short.io.
	got, err := chain.ShortenLink(context.Background(), "https://vito.rasppi.cloud/s/floripa-123", "floripa")
	if err != nil || got != "https://go.rasppi.cloud/floripa" {
		t.Fatalf("esperava URL do Cloudflare, veio %q err=%v", got, err)
	}
	if fallback.calls != 0 {
		t.Fatalf("fallback Short.io não deveria ser chamado quando Cloudflare funciona")
	}

	// 2. Cloudflare falha/timeout -> cai automaticamente no fallback Short.io.
	slowCF := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(80 * time.Millisecond)
		w.WriteHeader(http.StatusGatewayTimeout)
	}))
	defer slowCF.Close()

	cfFail := NewCloudflareShortenerService(slowCF.URL, "secret-cf")
	cfFail.SetTimeout(20 * time.Millisecond)
	chain2 := NewChainedLinkShortener(cfFail, fallback)
	got2, err := chain2.ShortenLink(context.Background(), "https://vito.rasppi.cloud/s/floripa-123", "floripa")
	if err != nil || got2 != "https://link.vito.cloud/floripa" || fallback.calls != 1 {
		t.Fatalf("esperava fallback Short.io após falha do Cloudflare: got=%q calls=%d err=%v", got2, fallback.calls, err)
	}

	// 3. Ambos falham -> retorna URL original sem erro fatal.
	chain3 := NewChainedLinkShortener(cfFail, &stubShortener{err: errors.New("shortio down")})
	orig := "https://vito.rasppi.cloud/s/floripa-123"
	got3, err := chain3.ShortenLink(context.Background(), orig, "floripa")
	if err != nil || got3 != orig {
		t.Fatalf("esperava fallback para URL original %q, veio %q err=%v", orig, got3, err)
	}
}
