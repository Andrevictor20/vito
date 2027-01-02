package browser

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
)

const (
	// DefaultMaxExtractChars limita a saída extraída para não inflar o contexto do LLM.
	DefaultMaxExtractChars = 12000
)

// InteractiveElement descreve um elemento clicável/preenchível indexado com ID curto (e1, e2...).
type InteractiveElement struct {
	ID    string `json:"id"`
	Tag   string `json:"tag"`
	Role  string `json:"role,omitempty"`
	Type  string `json:"type,omitempty"`
	Text  string `json:"text,omitempty"`
	Href  string `json:"href,omitempty"`
	Name  string `json:"name,omitempty"`
	Value string `json:"value,omitempty"`
}

// CDPClient fala Chrome DevTools Protocol sobre WebSocket de forma agnóstica
// (compatível com Obscura, Lightpanda e Chromium local/remoto BYOK).
type CDPClient struct {
	wsURL      string
	token      string
	conn       *websocket.Conn
	writeMu    sync.Mutex
	pendingMu  sync.Mutex
	pending    map[int64]chan cdpResponse
	sessionMu  sync.Mutex
	sessionID  string
	nextID     atomic.Int64
	lpDisabled atomic.Bool
	closed     atomic.Bool
	closeCh    chan struct{}
}

type cdpRequest struct {
	ID        int64          `json:"id"`
	Method    string         `json:"method"`
	Params    map[string]any `json:"params,omitempty"`
	SessionID string         `json:"sessionId,omitempty"`
}

type cdpResponse struct {
	ID     int64           `json:"id"`
	Result json.RawMessage `json:"result,omitempty"`
	Error  *cdpError       `json:"error,omitempty"`
}

type cdpError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

func (e *cdpError) Error() string {
	return fmt.Sprintf("cdp error %d: %s", e.Code, e.Message)
}

// NewCDPClient cria um cliente CDP para o endpoint informado.
func NewCDPClient(wsURL, token string) *CDPClient {
	return &CDPClient{
		wsURL:   strings.TrimSpace(wsURL),
		token:   strings.TrimSpace(token),
		pending: make(map[int64]chan cdpResponse),
		closeCh: make(chan struct{}),
	}
}

// Connect abre a conexão WebSocket com o servidor CDP.
func (c *CDPClient) Connect(ctx context.Context) error {
	if c.wsURL == "" {
		return fmt.Errorf("BROWSER_CDP_URL não configurado")
	}
	headers := http.Header{}
	if c.token != "" {
		headers.Set("Authorization", "Bearer "+c.token)
	}
	dialer := websocket.Dialer{HandshakeTimeout: 10 * time.Second}
	conn, _, err := dialer.DialContext(ctx, c.wsURL, headers)
	if err != nil {
		discoveredURL, discErr := discoverCDPWebSocketURL(ctx, c.wsURL, headers)
		if discErr != nil || discoveredURL == "" || discoveredURL == c.wsURL {
			return fmt.Errorf("falha ao conectar no endpoint CDP %q: %w", c.wsURL, err)
		}
		conn2, _, err2 := dialer.DialContext(ctx, discoveredURL, headers)
		if err2 != nil {
			return fmt.Errorf("falha ao conectar no endpoint CDP %q (fallback %q): %w", c.wsURL, discoveredURL, err2)
		}
		conn = conn2
		c.wsURL = discoveredURL
	}
	c.conn = conn
	go c.readLoop()
	return nil
}

func discoverCDPWebSocketURL(ctx context.Context, rawWSURL string, headers http.Header) (string, error) {
	u, err := url.Parse(rawWSURL)
	if err != nil || u.Host == "" {
		return "", fmt.Errorf("url CDP inválida")
	}
	httpScheme := "http"
	if strings.EqualFold(u.Scheme, "wss") {
		httpScheme = "https"
	}
	versionURL := fmt.Sprintf("%s://%s/json/version", httpScheme, u.Host)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, versionURL, nil)
	if err != nil {
		return "", err
	}
	for k, vals := range headers {
		for _, v := range vals {
			req.Header.Add(k, v)
		}
	}
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("status %d em %s", resp.StatusCode, versionURL)
	}
	var payload struct {
		WebSocketDebuggerURL string `json:"webSocketDebuggerUrl"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return "", err
	}
	wsTarget := strings.TrimSpace(payload.WebSocketDebuggerURL)
	if wsTarget == "" {
		return "", fmt.Errorf("webSocketDebuggerUrl vazio")
	}
	tu, err := url.Parse(wsTarget)
	if err != nil {
		return wsTarget, nil
	}
	if host := tu.Hostname(); host == "127.0.0.1" || host == "localhost" {
		tu.Host = u.Host
	}
	return tu.String(), nil
}

// Close encerra a conexão WebSocket.
func (c *CDPClient) Close() error {
	if !c.closed.CompareAndSwap(false, true) {
		return nil
	}
	close(c.closeCh)
	if c.conn != nil {
		return c.conn.Close()
	}
	return nil
}

func (c *CDPClient) readLoop() {
	for {
		_, data, err := c.conn.ReadMessage()
		if err != nil {
			c.failAllPending(err)
			return
		}
		var resp cdpResponse
		if err := json.Unmarshal(data, &resp); err != nil || resp.ID == 0 {
			continue
		}
		c.pendingMu.Lock()
		ch, ok := c.pending[resp.ID]
		if ok {
			delete(c.pending, resp.ID)
		}
		c.pendingMu.Unlock()
		if ok {
			ch <- resp
			close(ch)
		}
	}
}

func (c *CDPClient) failAllPending(err error) {
	c.pendingMu.Lock()
	defer c.pendingMu.Unlock()
	for id, ch := range c.pending {
		delete(c.pending, id)
		ch <- cdpResponse{ID: id, Error: &cdpError{Code: -1, Message: err.Error()}}
		close(ch)
	}
}

// Call envia um comando CDP genérico e aguarda a resposta.
func (c *CDPClient) Call(ctx context.Context, method string, params map[string]any) (json.RawMessage, error) {
	if c.conn == nil || c.closed.Load() {
		return nil, fmt.Errorf("conexão CDP não está ativa")
	}
	id := c.nextID.Add(1)
	ch := make(chan cdpResponse, 1)

	c.pendingMu.Lock()
	c.pending[id] = ch
	c.pendingMu.Unlock()

	c.sessionMu.Lock()
	sid := c.sessionID
	c.sessionMu.Unlock()
	if strings.HasPrefix(method, "Target.") {
		sid = ""
	}

	c.writeMu.Lock()
	err := c.conn.WriteJSON(cdpRequest{ID: id, Method: method, Params: params, SessionID: sid})
	c.writeMu.Unlock()
	if err != nil {
		c.pendingMu.Lock()
		delete(c.pending, id)
		c.pendingMu.Unlock()
		return nil, err
	}

	select {
	case resp := <-ch:
		if resp.Error != nil {
			return nil, resp.Error
		}
		return resp.Result, nil
	case <-ctx.Done():
		c.pendingMu.Lock()
		delete(c.pending, id)
		c.pendingMu.Unlock()
		return nil, ctx.Err()
	case <-c.closeCh:
		return nil, fmt.Errorf("conexão CDP encerrada")
	}
}

// ensurePageSession cria/anexa um target de página quando conectado a um endpoint browser-level
// (ex.: ws://obscura:9222/devtools/browser ou Chromium remoto). Degrada graciosamente se o servidor já for page-level.
func (c *CDPClient) ensurePageSession(ctx context.Context) error {
	c.sessionMu.Lock()
	already := c.sessionID != ""
	c.sessionMu.Unlock()
	if already {
		return nil
	}

	resCreate, err := c.Call(ctx, "Target.createTarget", map[string]any{"url": "about:blank"})
	if err != nil {
		if isMethodNotFound(err) {
			return nil
		}
		return nil
	}
	var created struct {
		TargetID string `json:"targetId"`
	}
	if json.Unmarshal(resCreate, &created) != nil || strings.TrimSpace(created.TargetID) == "" {
		return nil
	}

	resAttach, err := c.Call(ctx, "Target.attachToTarget", map[string]any{
		"targetId": created.TargetID,
		"flatten":  true,
	})
	if err != nil {
		return nil
	}
	var attached struct {
		SessionID string `json:"sessionId"`
	}
	if json.Unmarshal(resAttach, &attached) == nil && strings.TrimSpace(attached.SessionID) != "" {
		c.sessionMu.Lock()
		c.sessionID = strings.TrimSpace(attached.SessionID)
		c.sessionMu.Unlock()
	}
	return nil
}

// Navigate navega para a URL e retorna título e URL final observada.
func (c *CDPClient) Navigate(ctx context.Context, targetURL string) (finalURL, title string, err error) {
	_ = c.ensurePageSession(ctx)
	_, _ = c.Call(ctx, "Page.enable", nil)
	if _, err := c.Call(ctx, "Page.navigate", map[string]any{"url": targetURL}); err != nil {
		return "", "", err
	}
	raw, err := c.Evaluate(ctx, `JSON.stringify({url: window.location.href || "", title: document.title || ""})`)
	if err != nil {
		return targetURL, "", nil
	}
	var meta struct {
		URL   string `json:"url"`
		Title string `json:"title"`
	}
	if json.Unmarshal([]byte(raw), &meta) == nil {
		if strings.TrimSpace(meta.URL) != "" {
			finalURL = meta.URL
		} else {
			finalURL = targetURL
		}
		title = meta.Title
		return finalURL, title, nil
	}
	return targetURL, "", nil
}

// Evaluate executa expressão JavaScript via Runtime.evaluate retornando valor string.
func (c *CDPClient) Evaluate(ctx context.Context, expr string) (string, error) {
	res, err := c.Call(ctx, "Runtime.evaluate", map[string]any{
		"expression":    expr,
		"returnByValue": true,
	})
	if err != nil {
		return "", err
	}
	var out struct {
		Result struct {
			Value any `json:"value"`
		} `json:"result"`
	}
	if err := json.Unmarshal(res, &out); err != nil {
		return "", err
	}
	if out.Result.Value == nil {
		return "", nil
	}
	switch v := out.Result.Value.(type) {
	case string:
		return v, nil
	default:
		b, _ := json.Marshal(v)
		return string(b), nil
	}
}

// ExtractMarkdown extrai texto limpo/Markdown via domínio LP.* (se suportado) ou fallback JS padrão (Obscura/Chromium).
func (c *CDPClient) ExtractMarkdown(ctx context.Context) (string, error) {
	if !c.lpDisabled.Load() {
		if res, err := c.Call(ctx, "LP.getMarkdown", nil); err == nil {
			var lpOut struct {
				Markdown string `json:"markdown"`
			}
			if json.Unmarshal(res, &lpOut) == nil && strings.TrimSpace(lpOut.Markdown) != "" {
				return truncateBrowserText(lpOut.Markdown, DefaultMaxExtractChars), nil
			}
		} else if isMethodNotFound(err) {
			c.lpDisabled.Store(true)
		}
	}

	js := `(() => {
		const title = document.title || "";
		const root = document.querySelector("main, article") || document.body;
		const text = root ? (root.innerText || root.textContent || "") : "";
		return (title ? "# " + title + "\n\n" : "") + text.replace(/\n{3,}/g, "\n\n").trim();
	})()`
	md, err := c.Evaluate(ctx, js)
	if err != nil {
		return "", err
	}
	return truncateBrowserText(md, DefaultMaxExtractChars), nil
}

// ExtractSemanticTree lista elementos interativos indexados (e1, e2...) via LP.* ou fallback DOM JS.
func (c *CDPClient) ExtractSemanticTree(ctx context.Context, filter string) ([]InteractiveElement, error) {
	if !c.lpDisabled.Load() {
		if res, err := c.Call(ctx, "LP.getInteractiveElements", map[string]any{"filter": filter}); err == nil {
			var lpOut struct {
				Elements []InteractiveElement `json:"elements"`
			}
			if json.Unmarshal(res, &lpOut) == nil {
				return lpOut.Elements, nil
			}
		} else if isMethodNotFound(err) {
			c.lpDisabled.Store(true)
		}
	}

	js := `(() => {
		const nodes = Array.from(document.querySelectorAll('a, button, input, select, textarea, [role="button"]'));
		return JSON.stringify(nodes.slice(0, 60).map((el, idx) => {
			const id = 'e' + (idx + 1);
			el.setAttribute('data-vito-id', id);
			return {
				id,
				tag: (el.tagName || '').toLowerCase(),
				role: el.getAttribute('role') || '',
				type: el.getAttribute('type') || '',
				text: (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').trim().slice(0, 100),
				href: el.getAttribute('href') || '',
				name: el.getAttribute('name') || '',
				value: (el.value || '').toString().slice(0, 80)
			};
		}));
	})()`
	raw, err := c.Evaluate(ctx, js)
	if err != nil {
		return nil, err
	}
	var els []InteractiveElement
	if err := json.Unmarshal([]byte(raw), &els); err != nil {
		return nil, err
	}
	if f := strings.ToLower(strings.TrimSpace(filter)); f != "" {
		var filtered []InteractiveElement
		for _, el := range els {
			if strings.Contains(strings.ToLower(el.Text+" "+el.Tag+" "+el.Role+" "+el.Name), f) {
				filtered = append(filtered, el)
			}
		}
		return filtered, nil
	}
	return els, nil
}

// ClickElement dispara clique no elemento previamente indexado com data-vito-id.
func (c *CDPClient) ClickElement(ctx context.Context, elementID string) (string, error) {
	safeID, _ := json.Marshal(strings.TrimSpace(elementID))
	js := fmt.Sprintf(`(() => {
		const el = document.querySelector('[data-vito-id=' + %s + ']');
		if (!el) return JSON.stringify({ok: false, error: 'elemento não encontrado'});
		el.click();
		return JSON.stringify({ok: true, url: window.location.href || '', title: document.title || ''});
	})()`, string(safeID))
	return c.Evaluate(ctx, js)
}

// FillElement preenche um campo indexado e opcionalmente submete.
func (c *CDPClient) FillElement(ctx context.Context, elementID, value string, submit bool) (string, error) {
	safeID, _ := json.Marshal(strings.TrimSpace(elementID))
	safeVal, _ := json.Marshal(value)
	js := fmt.Sprintf(`(() => {
		const el = document.querySelector('[data-vito-id=' + %s + ']');
		if (!el) return JSON.stringify({ok: false, error: 'campo não encontrado'});
		el.focus();
		el.value = %s;
		el.dispatchEvent(new Event('input', {bubbles: true}));
		el.dispatchEvent(new Event('change', {bubbles: true}));
		if (%t && el.form) { el.form.submit(); }
		return JSON.stringify({ok: true, url: window.location.href || ''});
	})()`, string(safeID), string(safeVal), submit)
	return c.Evaluate(ctx, js)
}

func isMethodNotFound(err error) bool {
	if err == nil {
		return false
	}
	lower := strings.ToLower(err.Error())
	return strings.Contains(lower, "not found") || strings.Contains(lower, "-32601")
}

func truncateBrowserText(s string, maxChars int) string {
	trimmed := strings.TrimSpace(s)
	if maxChars <= 0 || len(trimmed) <= maxChars {
		return trimmed
	}
	return strings.TrimSpace(trimmed[:maxChars]) + "\n\n[... conteúdo truncado em 12.000 caracteres ...]"
}
