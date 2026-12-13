package search

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestWebReaderService_UsesCDPBrowserBeforeJina(t *testing.T) {
	origLookup := lookupIPFunc
	defer func() { lookupIPFunc = origLookup }()
	lookupIPFunc = func(ctx context.Context, host string) ([]net.IP, error) {
		return []net.IP{net.ParseIP("93.184.216.34")}, nil
	}

	targetSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`<html><body><div id="root"></div><script src="/app.js"></script></body></html>`))
	}))
	defer targetSrv.Close()

	jinaCalled := false
	jinaSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		jinaCalled = true
		_, _ = w.Write([]byte("Title: Jina\nMarkdown Content:\nJina content"))
	}))
	defer jinaSrv.Close()

	mockClient := &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			if strings.Contains(req.URL.String(), "example.com") {
				testReq, _ := http.NewRequest(req.Method, targetSrv.URL, req.Body)
				return targetSrv.Client().Transport.RoundTrip(testReq)
			}
			return http.DefaultTransport.RoundTrip(req)
		}),
	}

	svc := NewWebReaderService(mockClient)
	svc.jinaBaseURL = jinaSrv.URL
	svc.SetBrowserFallback(func(ctx context.Context, targetURL string) (*WebPageContent, error) {
		return &WebPageContent{
			URL:       targetURL,
			Title:     "SPA Renderizada",
			Markdown:  strings.Repeat("Conteúdo renderizado pelo browser CDP com sucesso. ", 4),
			Source:    "cdp_browser",
			FetchedAt: time.Now(),
		}, nil
	})

	page, err := svc.ReadURL(context.Background(), "https://example.com/spa")
	if err != nil {
		t.Fatalf("ReadURL falhou: %v", err)
	}
	if page.Source != "cdp_browser" {
		t.Fatalf("esperava source=cdp_browser, obteve %q", page.Source)
	}
	if jinaCalled {
		t.Fatalf("Jina não deveria ser chamado quando o fallback CDP resolveu a página")
	}
}
