package browser

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gorilla/websocket"
)

func TestCDPClient_ConnectFallbackViaJSONVersion(t *testing.T) {
	upgrader := websocket.Upgrader{CheckOrigin: func(r *http.Request) bool { return true }}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/json/version":
			w.Header().Set("Content-Type", "application/json")
			wsURL := "ws://127.0.0.1:" + strings.TrimPrefix(r.Host, "127.0.0.1:") + "/devtools/browser/abc-123"
			_ = json.NewEncoder(w).Encode(map[string]string{
				"webSocketDebuggerUrl": wsURL,
			})
		case "/devtools/browser/abc-123":
			conn, err := upgrader.Upgrade(w, r, nil)
			if err != nil {
				return
			}
			defer conn.Close()
			for {
				if _, _, err := conn.ReadMessage(); err != nil {
					return
				}
			}
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	// Conecta no path sem UUID (que retorna 404); deve descobrir o endpoint real via /json/version.
	wsBase := "ws" + strings.TrimPrefix(srv.URL, "http") + "/devtools/browser"
	client := NewCDPClient(wsBase, "")
	if err := client.Connect(context.Background()); err != nil {
		t.Fatalf("Connect com fallback /json/version falhou: %v", err)
	}
	defer client.Close()

	if !strings.HasSuffix(client.wsURL, "/devtools/browser/abc-123") {
		t.Fatalf("esperava wsURL descoberta com /abc-123, obteve %q", client.wsURL)
	}
}
