package composio

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
)

// Constantes canônicas das meta-tools fixas do Composio Tool Router v3.
const (
	MetaToolSearchTools     = "COMPOSIO_SEARCH_TOOLS"
	MetaToolGetToolSchemas  = "COMPOSIO_GET_TOOL_SCHEMAS"
	MetaToolMultiExecute    = "COMPOSIO_MULTI_EXECUTE_TOOL"
	MetaToolRemoteWorkbench = "COMPOSIO_REMOTE_WORKBENCH"
)

// MetaToolSpec define a assinatura estável exposta ao LLM (Prefix Cache).
type MetaToolSpec struct {
	Name        string
	Description string
	Parameters  map[string]any
}

// FixedMetaToolSpecs retorna sempre o mesmo conjunto enxuto de 4 meta-tools.
func FixedMetaToolSpecs() []MetaToolSpec {
	return []MetaToolSpec{
		{
			Name:        MetaToolSearchTools,
			Description: "Busca ferramentas disponíveis nos aplicativos conectados via Composio. Use toolkit_hint para restringir ao app desejado.",
			Parameters: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"query":        map[string]any{"type": "string", "description": "Descrição da ação desejada."},
					"toolkit_hint": map[string]any{"type": "string", "description": "Slug opcional do app (ex.: notion, linear, gmail)."},
				},
				"required": []string{"query"},
			},
		},
		{
			Name:        MetaToolGetToolSchemas,
			Description: "Retorna o JSON Schema exato das ferramentas solicitadas antes da execução.",
			Parameters: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"tool_names": map[string]any{
						"type":        "array",
						"items":       map[string]any{"type": "string"},
						"description": "Lista de nomes de ferramentas retornados por COMPOSIO_SEARCH_TOOLS.",
					},
				},
				"required": []string{"tool_names"},
			},
		},
		{
			Name:        MetaToolMultiExecute,
			Description: "Executa uma ou mais chamadas de ferramenta. Leituras independentes rodam em paralelo.",
			Parameters: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"calls": map[string]any{
						"type": "array",
						"items": map[string]any{
							"type": "object",
							"properties": map[string]any{
								"tool_name": map[string]any{"type": "string"},
								"toolkit":   map[string]any{"type": "string"},
								"arguments": map[string]any{"type": "object"},
								"read_only": map[string]any{"type": "boolean"},
							},
							"required": []string{"tool_name", "arguments"},
						},
					},
				},
				"required": []string{"calls"},
			},
		},
		{
			Name:        MetaToolRemoteWorkbench,
			Description: "Processa grandes listas ou transformações em sandbox remoto sem poluir o contexto do LLM.",
			Parameters: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"code":   map[string]any{"type": "string"},
					"inputs": map[string]any{"type": "object"},
				},
				"required": []string{"code"},
			},
		},
	}
}

// ToolCallRequest representa um item de COMPOSIO_MULTI_EXECUTE_TOOL.
type ToolCallRequest struct {
	ToolName  string         `json:"tool_name"`
	Toolkit   string         `json:"toolkit,omitempty"`
	Arguments map[string]any `json:"arguments"`
	ReadOnly  bool           `json:"read_only,omitempty"`
}

// ToolCallResult representa o resultado individual de uma execução paralela ou sequencial.
type ToolCallResult struct {
	ToolName string `json:"tool_name"`
	Toolkit  string `json:"toolkit,omitempty"`
	OK       bool   `json:"ok"`
	Output   any    `json:"output,omitempty"`
	Error    string `json:"error,omitempty"`
}

// ToolRouterBackend abstrai a execução real (REST/MCP v3 ou mock em testes).
type ToolRouterBackend interface {
	SearchTools(ctx context.Context, userID, query, toolkitHint string) ([]map[string]any, error)
	GetToolSchemas(ctx context.Context, toolNames []string) (map[string]json.RawMessage, error)
	ExecuteTool(ctx context.Context, userID string, call ToolCallRequest) (any, error)
	RunWorkbench(ctx context.Context, userID, code string, inputs map[string]any) (any, error)
}

// RouterTools despacha as 4 meta-tools mantendo concorrência segura em leituras.
type RouterTools struct {
	backend ToolRouterBackend
}

// NewRouterTools cria o despachante de meta-tools.
func NewRouterTools(backend ToolRouterBackend) *RouterTools {
	return &RouterTools{backend: backend}
}

// IsMetaTool indica se o nome pertence ao conjunto fixo do Tool Router v3.
func IsMetaTool(name string) bool {
	switch strings.ToUpper(strings.TrimSpace(name)) {
	case MetaToolSearchTools, MetaToolGetToolSchemas, MetaToolMultiExecute, MetaToolRemoteWorkbench:
		return true
	default:
		return false
	}
}

// MultiExecute executa leituras independentes em paralelo e escritas em sequência.
func (r *RouterTools) MultiExecute(ctx context.Context, userID string, calls []ToolCallRequest) []ToolCallResult {
	results := make([]ToolCallResult, len(calls))
	if r == nil || r.backend == nil {
		for i, c := range calls {
			results[i] = ToolCallResult{ToolName: c.ToolName, Toolkit: c.Toolkit, Error: "backend Composio não configurado"}
		}
		return results
	}

	var readIdx []int
	var writeIdx []int
	for i, c := range calls {
		if c.ReadOnly {
			readIdx = append(readIdx, i)
		} else {
			writeIdx = append(writeIdx, i)
		}
	}

	var wg sync.WaitGroup
	for _, idx := range readIdx {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			c := calls[i]
			out, err := r.backend.ExecuteTool(ctx, userID, c)
			if err != nil {
				results[i] = ToolCallResult{ToolName: c.ToolName, Toolkit: c.Toolkit, OK: false, Error: err.Error()}
				return
			}
			results[i] = ToolCallResult{ToolName: c.ToolName, Toolkit: c.Toolkit, OK: true, Output: out}
		}(idx)
	}
	wg.Wait()

	for _, i := range writeIdx {
		c := calls[i]
		out, err := r.backend.ExecuteTool(ctx, userID, c)
		if err != nil {
			results[i] = ToolCallResult{ToolName: c.ToolName, Toolkit: c.Toolkit, OK: false, Error: err.Error()}
			continue
		}
		results[i] = ToolCallResult{ToolName: c.ToolName, Toolkit: c.Toolkit, OK: true, Output: out}
	}
	return results
}

// SearchTools encaminha a busca de ferramentas para o backend.
func (r *RouterTools) SearchTools(ctx context.Context, userID, query, toolkitHint string) ([]map[string]any, error) {
	if r == nil || r.backend == nil {
		return nil, fmt.Errorf("backend Composio não configurado")
	}
	return r.backend.SearchTools(ctx, userID, query, strings.ToLower(strings.TrimSpace(toolkitHint)))
}

// GetToolSchemas retorna schemas de ferramentas.
func (r *RouterTools) GetToolSchemas(ctx context.Context, toolNames []string) (map[string]json.RawMessage, error) {
	if r == nil || r.backend == nil {
		return nil, fmt.Errorf("backend Composio não configurado")
	}
	return r.backend.GetToolSchemas(ctx, toolNames)
}

// RunWorkbench executa código de pós-processamento pesado.
func (r *RouterTools) RunWorkbench(ctx context.Context, userID, code string, inputs map[string]any) (any, error) {
	if r == nil || r.backend == nil {
		return nil, fmt.Errorf("backend Composio não configurado")
	}
	return r.backend.RunWorkbench(ctx, userID, code, inputs)
}
