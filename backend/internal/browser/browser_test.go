package browser

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func newMockCDPServer(t *testing.T, lpSupported bool, pageURL, pageTitle, pageMarkdown string) *httptest.Server {
	t.Helper()
	upgrader := websocket.Upgrader{CheckOrigin: func(r *http.Request) bool { return true }}
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()

		for {
			_, data, err := conn.ReadMessage()
			if err != nil {
				return
			}
			var req cdpRequest
			if err := json.Unmarshal(data, &req); err != nil {
				continue
			}
			resp := cdpResponse{ID: req.ID}
			switch req.Method {
			case "Page.enable", "Page.navigate":
				resp.Result = json.RawMessage(`{"frameId":"f1"}`)
			case "LP.getMarkdown":
				if !lpSupported {
					resp.Error = &cdpError{Code: -32601, Message: "Method not found"}
				} else {
					b, _ := json.Marshal(map[string]string{"markdown": pageMarkdown})
					resp.Result = b
				}
			case "LP.getInteractiveElements":
				if !lpSupported {
					resp.Error = &cdpError{Code: -32601, Message: "Method not found"}
				} else {
					b, _ := json.Marshal(map[string]any{"elements": []InteractiveElement{{ID: "e1", Tag: "button", Text: "Filtrar"}}})
					resp.Result = b
				}
			case "Runtime.evaluate":
				expr, _ := req.Params["expression"].(string)
				var val any
				switch {
				case strings.Contains(expr, "window.location.href"):
					if strings.Contains(expr, "data-vito-id") {
						val = `{"ok":true,"url":"` + pageURL + `","title":"` + pageTitle + `"}`
					} else {
						val = `{"url":"` + pageURL + `","title":"` + pageTitle + `"}`
					}
				case strings.Contains(expr, "data-vito-id") && strings.Contains(expr, "querySelectorAll"):
					val = `[{"id":"e1","tag":"button","role":"button","text":"Filtrar"},{"id":"e2","tag":"input","type":"search","text":"Buscar"}]`
				case strings.Contains(expr, "querySelector('[data-vito-id='"):
					val = `{"ok":true,"url":"` + pageURL + `"}`
				default:
					val = pageMarkdown
				}
				b, _ := json.Marshal(map[string]any{"result": map[string]any{"value": val}})
				resp.Result = b
			default:
				resp.Error = &cdpError{Code: -32601, Message: "Method not found"}
			}
			_ = conn.WriteJSON(resp)
		}
	}))
}

func TestValidateBrowserURL_SSRFProtection(t *testing.T) {
	blocked := []string{
		"http://localhost:8180/api",
		"http://127.0.0.1:9222",
		"http://169.254.169.254/latest/meta-data",
		"http://10.0.0.5/admin",
		"http://evolution-api:8085/instance",
		"http://searxng:8080/search",
		"file:///etc/passwd",
		"javascript:alert(1)",
	}
	for _, raw := range blocked {
		if _, err := ValidateBrowserURL(context.Background(), raw); err == nil {
			t.Fatalf("esperava bloqueio anti-SSRF para %q, mas passou", raw)
		}
	}

	if got, err := ValidateBrowserURL(context.Background(), "https://93.184.216.34/docs"); err != nil || got == "" {
		t.Fatalf("esperava URL pública válida, err=%v", err)
	}
}

func TestBrowserToolset_AgnosticCDP_ObscuraFallbackAndTaint(t *testing.T) {
	srv := newMockCDPServer(t, false, "https://93.184.216.34/produtos", "Loja Teste", "# Loja Teste\n\nConteúdo dinâmico carregado via JS.")
	defer srv.Close()

	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http")
	mgr := NewSessionManager(SessionConfig{
		CDPURL:                wsURL,
		MaxConcurrentSessions: 2,
		ActionTimeout:         5 * time.Second,
		SessionTTL:            time.Minute,
	})
	defer mgr.Close()

	ts := NewBrowserToolset(mgr)
	execCtx := &domain.ToolExecutionContext{UserID: "u1", ThreadID: "t1"}

	res, err := ts.Execute(context.Background(), execCtx, "open", json.RawMessage(`{"url":"https://93.184.216.34/produtos"}`))
	if err != nil {
		t.Fatalf("open falhou: %v", err)
	}
	if !res.MarksContextAsTainted {
		t.Fatalf("esperava MarksContextAsTainted=true")
	}
	if !strings.Contains(res.SummaryForLLM, "Conteúdo dinâmico") {
		t.Fatalf("esperava markdown extraído via Runtime.evaluate fallback, obteve: %s", res.SummaryForLLM)
	}

	resInspect, err := ts.Execute(context.Background(), execCtx, "inspect", json.RawMessage(`{}`))
	if err != nil {
		t.Fatalf("inspect falhou: %v", err)
	}
	if !strings.Contains(resInspect.SummaryForLLM, "Filtrar") {
		t.Fatalf("esperava elementos indexados, obteve: %s", resInspect.SummaryForLLM)
	}

	if isWrite, _, _ := ts.IsWriteOperation("click", json.RawMessage(`{"element_id":"e1","intent":"paginação"}`)); isWrite {
		t.Fatalf("clique de paginação não deveria exigir HITL")
	}
	if isWrite, isDestr, _ := ts.IsWriteOperation("click", json.RawMessage(`{"element_id":"e1","intent":"comprar agora"}`)); !isWrite || !isDestr {
		t.Fatalf("clique de compra deveria exigir HITL")
	}

	if _, err := ts.Execute(context.Background(), execCtx, "close", json.RawMessage(`{}`)); err != nil {
		t.Fatalf("close falhou: %v", err)
	}
	if mgr.ActiveCount() != 0 {
		t.Fatalf("esperava 0 sessões após close, obteve %d", mgr.ActiveCount())
	}
}

func TestSessionManager_ConcurrencySemaphoreAndTTL(t *testing.T) {
	var dialed atomic.Int32
	mgr := NewSessionManager(SessionConfig{
		CDPURL:                "ws://mock:9222",
		MaxConcurrentSessions: 2,
		ActionTimeout:         time.Second,
		SessionTTL:            60 * time.Millisecond,
		CleanupInterval:       20 * time.Millisecond,
		DialFunc: func(ctx context.Context) (*CDPClient, error) {
			dialed.Add(1)
			return NewCDPClient("ws://mock:9222", ""), nil
		},
	})
	defer mgr.Close()

	ctx := context.Background()
	if _, err := mgr.GetOrCreate(ctx, "u1", "t1"); err != nil {
		t.Fatalf("sessão 1 falhou: %v", err)
	}
	if _, err := mgr.GetOrCreate(ctx, "u1", "t2"); err != nil {
		t.Fatalf("sessão 2 falhou: %v", err)
	}

	shortCtx, cancel := context.WithTimeout(ctx, 30*time.Millisecond)
	defer cancel()
	if _, err := mgr.GetOrCreate(shortCtx, "u1", "t3"); err == nil {
		t.Fatalf("esperava bloqueio pela cota máxima de 2 sessões")
	}

	time.Sleep(120 * time.Millisecond)
	if mgr.ActiveCount() != 0 {
		t.Fatalf("esperava expiração automática pelo TTL, restaram %d", mgr.ActiveCount())
	}
	if dialed.Load() != 2 {
		t.Fatalf("esperava 2 dials realizados, obteve %d", dialed.Load())
	}
}

func TestCDPClient_BrowserLevelTargetAttachAndSessionID(t *testing.T) {
	upgrader := websocket.Upgrader{CheckOrigin: func(r *http.Request) bool { return true }}
	var sawCreate, sawAttach, sawSessionOnNav atomic.Bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		for {
			_, data, err := conn.ReadMessage()
			if err != nil {
				return
			}
			var req cdpRequest
			_ = json.Unmarshal(data, &req)
			resp := cdpResponse{ID: req.ID}
			switch req.Method {
			case "Target.createTarget":
				sawCreate.Store(true)
				resp.Result = json.RawMessage(`{"targetId":"tgt-1"}`)
			case "Target.attachToTarget":
				sawAttach.Store(true)
				resp.Result = json.RawMessage(`{"sessionId":"sess-99"}`)
			case "Page.enable":
				resp.Result = json.RawMessage(`{}`)
			case "Page.navigate":
				if req.SessionID == "sess-99" {
					sawSessionOnNav.Store(true)
				}
				resp.Result = json.RawMessage(`{"frameId":"f1"}`)
			case "Runtime.evaluate":
				resp.Result = json.RawMessage(`{"result":{"value":"{\"url\":\"https://93.184.216.34\",\"title\":\"Obscura\"}"}}`)
			}
			_ = conn.WriteJSON(resp)
		}
	}))
	defer srv.Close()

	client := NewCDPClient("ws"+strings.TrimPrefix(srv.URL, "http"), "")
	if err := client.Connect(context.Background()); err != nil {
		t.Fatal(err)
	}
	defer client.Close()

	finalURL, title, err := client.Navigate(context.Background(), "https://93.184.216.34")
	if err != nil {
		t.Fatalf("Navigate falhou: %v", err)
	}
	if !sawCreate.Load() || !sawAttach.Load() || !sawSessionOnNav.Load() {
		t.Fatalf("esperava Target.createTarget, Target.attachToTarget e sessionId em Page.navigate (create=%v attach=%v navSess=%v)",
			sawCreate.Load(), sawAttach.Load(), sawSessionOnNav.Load())
	}
	if finalURL == "" || title != "Obscura" {
		t.Fatalf("metadados inesperados: url=%q title=%q", finalURL, title)
	}
}

func TestBrowserToolset_PageCircuitBreakerAfterTwoFailures(t *testing.T) {
	mgr := NewSessionManager(SessionConfig{
		CDPURL:        "ws://unreachable:9222",
		ActionTimeout: 50 * time.Millisecond,
		DialFunc: func(ctx context.Context) (*CDPClient, error) {
			return nil, context.DeadlineExceeded
		},
	})
	defer mgr.Close()

	ts := NewBrowserToolset(mgr)
	execCtx := &domain.ToolExecutionContext{UserID: "u1", ThreadID: "t1", TurnID: "turn-cb"}
	params := json.RawMessage(`{"url":"https://93.184.216.34/page"}`)

	if _, err := ts.Execute(context.Background(), execCtx, "open", params); err == nil {
		t.Fatal("esperava falha 1")
	}
	if _, err := ts.Execute(context.Background(), execCtx, "open", params); err == nil {
		t.Fatal("esperava falha 2")
	}
	_, err3 := ts.Execute(context.Background(), execCtx, "open", params)
	if err3 == nil || !strings.Contains(err3.Error(), "circuit breaker") {
		t.Fatalf("esperava circuit breaker aberto na 3a tentativa, obteve: %v", err3)
	}
}
