package mcp

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync/atomic"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai/search"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// ToolAnnotations espelha as dicas MCP padrão para classificação segura leitura vs escrita.
type ToolAnnotations struct {
	ReadOnlyHint    *bool `json:"readOnlyHint,omitempty"`
	DestructiveHint *bool `json:"destructiveHint,omitempty"`
}

// RemoteToolSpec descreve uma ferramenta descoberta via tools/list em um servidor MCP remoto.
type RemoteToolSpec struct {
	Name        string           `json:"name"`
	Description string           `json:"description,omitempty"`
	InputSchema map[string]any   `json:"inputSchema,omitempty"`
	Annotations *ToolAnnotations `json:"annotations,omitempty"`
}

// RemoteServerConfig representa a configuração de conexão com um servidor MCP remoto.
type RemoteServerConfig struct {
	Slug       string
	URL        string
	AuthHeader string
	Headers    map[string]string
}

// ClassifyMCPToolWrite aplica a regra fail-safe (AC-00.3):
// ferramentas sem readOnlyHint: true ou com destructiveHint: true são sempre tratadas como escrita.
func ClassifyMCPToolWrite(tool RemoteToolSpec) (isWrite bool, isDestructive bool) {
	if tool.Annotations == nil {
		return true, false
	}
	if tool.Annotations.DestructiveHint != nil && *tool.Annotations.DestructiveHint {
		return true, true
	}
	if tool.Annotations.ReadOnlyHint == nil || !*tool.Annotations.ReadOnlyHint {
		return true, false
	}
	return false, false
}

// URLValidator valida uma URL contra SSRF antes de conectar ou redirecionar.
type URLValidator func(rawURL string) (*url.URL, error)

// GenericRemoteMCPAdapter implementa cliente Streamable HTTP / SSE MCP em Go puro com proteção anti-SSRF.
type GenericRemoteMCPAdapter struct {
	validator  URLValidator
	httpClient *http.Client
	seq        uint64
}

// NewGenericRemoteMCPAdapter cria o adaptador usando ValidateSafeURL como guardião anti-SSRF obrigatório.
func NewGenericRemoteMCPAdapter() *GenericRemoteMCPAdapter {
	return NewGenericRemoteMCPAdapterWithValidator(search.ValidateSafeURL)
}

// NewGenericRemoteMCPAdapterWithValidator permite injetar validador em testes mantendo check em redirects.
func NewGenericRemoteMCPAdapterWithValidator(validator URLValidator) *GenericRemoteMCPAdapter {
	if validator == nil {
		validator = search.ValidateSafeURL
	}
	a := &GenericRemoteMCPAdapter{validator: validator}
	a.httpClient = httpx.NewClient(20*time.Second, func(req *http.Request, via []*http.Request) error {
		if len(via) >= 5 {
			return errors.New("excesso de redirecionamentos HTTP")
		}
		if _, err := a.validator(req.URL.String()); err != nil {
			return fmt.Errorf("redirect bloqueado por anti-SSRF: %w", err)
		}
		return nil
	})
	return a
}

// ValidateURL verifica se a URL é segura (HTTPS/HTTP público, sem loopback/RFC1918/metadata).
func (a *GenericRemoteMCPAdapter) ValidateURL(rawURL string) error {
	_, err := a.validator(rawURL)
	return err
}

// ValidateAndProbe valida anti-SSRF, garante recusa sem auth quando exigido e lista ferramentas.
func (a *GenericRemoteMCPAdapter) ValidateAndProbe(ctx context.Context, serverURL, authHeader string, requireAuthProbe bool) ([]RemoteToolSpec, error) {
	if err := a.ValidateURL(serverURL); err != nil {
		return nil, err
	}

	if requireAuthProbe {
		statusCode, _, err := a.rawRPC(ctx, serverURL, "", nil, "tools/list", map[string]any{})
		if err == nil && statusCode != http.StatusUnauthorized && statusCode != http.StatusForbidden {
			return nil, fmt.Errorf("servidor MCP recusado: aceitou chamada sem autenticação (HTTP %d)", statusCode)
		}
	}

	return a.ListTools(ctx, RemoteServerConfig{
		URL:        serverURL,
		AuthHeader: authHeader,
	})
}

// ListTools executa initialize + tools/list via Streamable HTTP/SSE JSON-RPC 2.0.
func (a *GenericRemoteMCPAdapter) ListTools(ctx context.Context, cfg RemoteServerConfig) ([]RemoteToolSpec, error) {
	if err := a.ValidateURL(cfg.URL); err != nil {
		return nil, err
	}
	_, _, _ = a.callRPC(ctx, cfg.URL, cfg.AuthHeader, cfg.Headers, "initialize", map[string]any{
		"protocolVersion": "2024-11-05",
		"capabilities":    map[string]any{},
		"clientInfo":      map[string]any{"name": "vito-mcp-client", "version": "1.0.0"},
	})

	rawResult, err := a.callRPCResult(ctx, cfg.URL, cfg.AuthHeader, cfg.Headers, "tools/list", map[string]any{})
	if err != nil {
		return nil, err
	}
	var parsed struct {
		Tools []RemoteToolSpec `json:"tools"`
	}
	if err := json.Unmarshal(rawResult, &parsed); err != nil {
		return nil, fmt.Errorf("falha ao decodificar tools/list MCP: %w", err)
	}
	return parsed.Tools, nil
}

// CallTool invoca uma ferramenta remota via tools/call.
func (a *GenericRemoteMCPAdapter) CallTool(ctx context.Context, cfg RemoteServerConfig, toolName string, arguments map[string]any) (map[string]any, error) {
	if err := a.ValidateURL(cfg.URL); err != nil {
		return nil, err
	}
	if arguments == nil {
		arguments = map[string]any{}
	}
	rawResult, err := a.callRPCResult(ctx, cfg.URL, cfg.AuthHeader, cfg.Headers, "tools/call", map[string]any{
		"name":      toolName,
		"arguments": arguments,
	})
	if err != nil {
		return nil, err
	}
	var out map[string]any
	if err := json.Unmarshal(rawResult, &out); err != nil {
		return map[string]any{"raw": string(rawResult)}, nil
	}
	return out, nil
}

func (a *GenericRemoteMCPAdapter) callRPCResult(ctx context.Context, serverURL, authHeader string, extraHeaders map[string]string, method string, params any) (json.RawMessage, error) {
	statusCode, body, err := a.callRPC(ctx, serverURL, authHeader, extraHeaders, method, params)
	if err != nil {
		return nil, err
	}
	if statusCode >= 400 {
		return nil, fmt.Errorf("servidor MCP retornou HTTP %d", statusCode)
	}
	var rpcResp struct {
		Result json.RawMessage `json:"result"`
		Error  *struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.Unmarshal(body, &rpcResp); err != nil {
		return nil, fmt.Errorf("resposta JSON-RPC inválida: %w", err)
	}
	if rpcResp.Error != nil {
		return nil, fmt.Errorf("erro MCP (%d): %s", rpcResp.Error.Code, rpcResp.Error.Message)
	}
	return rpcResp.Result, nil
}

func (a *GenericRemoteMCPAdapter) callRPC(ctx context.Context, serverURL, authHeader string, extraHeaders map[string]string, method string, params any) (int, []byte, error) {
	return a.rawRPC(ctx, serverURL, authHeader, extraHeaders, method, params)
}

func (a *GenericRemoteMCPAdapter) rawRPC(ctx context.Context, serverURL, authHeader string, extraHeaders map[string]string, method string, params any) (int, []byte, error) {
	id := atomic.AddUint64(&a.seq, 1)
	payload, err := json.Marshal(map[string]any{
		"jsonrpc": "2.0",
		"id":      id,
		"method":  method,
		"params":  params,
	})
	if err != nil {
		return 0, nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, serverURL, bytes.NewReader(payload))
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	if strings.TrimSpace(authHeader) != "" {
		req.Header.Set("Authorization", strings.TrimSpace(authHeader))
	}
	for k, v := range extraHeaders {
		if strings.TrimSpace(k) != "" && strings.TrimSpace(v) != "" {
			req.Header.Set(strings.TrimSpace(k), strings.TrimSpace(v))
		}
	}

	resp, err := a.httpClient.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()

	ct := strings.ToLower(resp.Header.Get("Content-Type"))
	if strings.Contains(ct, "text/event-stream") {
		data, sseErr := readFirstSSEData(resp.Body)
		return resp.StatusCode, data, sseErr
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	return resp.StatusCode, body, err
}

func readFirstSSEData(r io.Reader) ([]byte, error) {
	scanner := bufio.NewScanner(io.LimitReader(r, 2<<20))
	var lines []string
	for scanner.Scan() {
		line := scanner.Text()
		if strings.HasPrefix(line, "data:") {
			lines = append(lines, strings.TrimSpace(strings.TrimPrefix(line, "data:")))
		} else if line == "" && len(lines) > 0 {
			return []byte(strings.Join(lines, "\n")), nil
		}
	}
	if len(lines) > 0 {
		return []byte(strings.Join(lines, "\n")), nil
	}
	if err := scanner.Err(); err != nil {
		return nil, err
	}
	return nil, errors.New("stream SSE MCP vazio")
}
