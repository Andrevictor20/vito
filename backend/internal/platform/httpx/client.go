package httpx

import (
	"net"
	"net/http"
	"sync"
	"time"
)

var (
	sharedTransportOnce sync.Once
	sharedTransport     *http.Transport

	streamTransportOnce sync.Once
	streamTransport     *http.Transport

	defaultClientOnce sync.Once
	defaultClient     *http.Client

	fastWebhookClientOnce sync.Once
	fastWebhookClient     *http.Client

	streamClientOnce sync.Once
	streamClient     *http.Client
)

// NewSharedTransport cria um http.Transport tunado para Raspberry Pi (poucas
// conexões ociosas, HTTP/2 habilitado e reutilização de TLS/TCP).
func NewSharedTransport() *http.Transport {
	return &http.Transport{
		Proxy: http.ProxyFromEnvironment,
		DialContext: (&net.Dialer{
			Timeout:   10 * time.Second,
			KeepAlive: 30 * time.Second,
		}).DialContext,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          64,
		MaxIdleConnsPerHost:   8,
		MaxConnsPerHost:       16,
		IdleConnTimeout:       60 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
	}
}

// SharedTransport retorna o transport global singleton compartilhado entre clients.
func SharedTransport() *http.Transport {
	sharedTransportOnce.Do(func() {
		sharedTransport = NewSharedTransport()
	})
	return sharedTransport
}

// DefaultClient retorna um *http.Client compartilhado com timeout de 30s.
func DefaultClient() *http.Client {
	defaultClientOnce.Do(func() {
		defaultClient = &http.Client{
			Transport: SharedTransport(),
			Timeout:   30 * time.Second,
		}
	})
	return defaultClient
}

// FastWebhookClient retorna um *http.Client compartilhado com timeout curto (10s) para webhooks.
func FastWebhookClient() *http.Client {
	fastWebhookClientOnce.Do(func() {
		fastWebhookClient = &http.Client{
			Transport: SharedTransport(),
			Timeout:   10 * time.Second,
		}
	})
	return fastWebhookClient
}

// StreamClient retorna um *http.Client sem timeout global (respeita context) para SSE/streaming.
func StreamClient() *http.Client {
	streamClientOnce.Do(func() {
		streamTransportOnce.Do(func() {
			t := NewSharedTransport()
			t.ResponseHeaderTimeout = 30 * time.Second
			streamTransport = t
		})
		streamClient = &http.Client{
			Transport: streamTransport,
			Timeout:   0,
		}
	})
	return streamClient
}

// ClientWithTimeout cria um wrapper leve reutilizando o SharedTransport com timeout customizado.
func ClientWithTimeout(timeout time.Duration) *http.Client {
	if timeout <= 0 {
		return StreamClient()
	}
	if timeout == 30*time.Second {
		return DefaultClient()
	}
	if timeout == 10*time.Second {
		return FastWebhookClient()
	}
	return &http.Client{
		Transport: SharedTransport(),
		Timeout:   timeout,
	}
}

// NewClient cria um *http.Client exclusivo (não-singleton) reutilizando SharedTransport,
// seguro quando o chamador precisa customizar CheckRedirect.
func NewClient(timeout time.Duration, checkRedirect func(req *http.Request, via []*http.Request) error) *http.Client {
	return &http.Client{
		Transport:     SharedTransport(),
		Timeout:       timeout,
		CheckRedirect: checkRedirect,
	}
}
