package composio

import (
	"context"
	"encoding/json"
	"errors"
	"sync/atomic"
	"testing"
	"time"
)

type mockRouterBackend struct {
	inFlight atomic.Int32
	maxConc  atomic.Int32
}

func (m *mockRouterBackend) SearchTools(_ context.Context, _, query, hint string) ([]map[string]any, error) {
	return []map[string]any{{"tool_name": hint + "_SEARCH", "query": query}}, nil
}

func (m *mockRouterBackend) GetToolSchemas(_ context.Context, names []string) (map[string]json.RawMessage, error) {
	out := make(map[string]json.RawMessage, len(names))
	for _, n := range names {
		out[n] = json.RawMessage(`{"type":"object"}`)
	}
	return out, nil
}

func (m *mockRouterBackend) ExecuteTool(_ context.Context, _ string, call ToolCallRequest) (any, error) {
	if call.ToolName == "FAIL_TOOL" {
		return nil, errors.New("boom")
	}
	if call.ReadOnly {
		cur := m.inFlight.Add(1)
		for {
			prev := m.maxConc.Load()
			if cur <= prev || m.maxConc.CompareAndSwap(prev, cur) {
				break
			}
		}
		time.Sleep(25 * time.Millisecond)
		m.inFlight.Add(-1)
	}
	return map[string]any{"tool": call.ToolName, "ok": true}, nil
}

func (m *mockRouterBackend) RunWorkbench(_ context.Context, _, code string, _ map[string]any) (any, error) {
	return map[string]any{"ran": code}, nil
}

func TestFixedMetaToolSpecsAndParallelReads(t *testing.T) {
	specs := FixedMetaToolSpecs()
	if len(specs) != 4 {
		t.Fatalf("esperava 4 meta-tools fixas, veio %d", len(specs))
	}
	for _, s := range specs {
		if !IsMetaTool(s.Name) {
			t.Fatalf("IsMetaTool(%s) deveria ser true", s.Name)
		}
	}

	mock := &mockRouterBackend{}
	rt := NewRouterTools(mock)
	results := rt.MultiExecute(context.Background(), "u1", []ToolCallRequest{
		{ToolName: "GMAIL_LIST", Toolkit: "gmail", ReadOnly: true},
		{ToolName: "NOTION_SEARCH", Toolkit: "notion", ReadOnly: true},
		{ToolName: "FAIL_TOOL", Toolkit: "linear", ReadOnly: false},
	})
	if len(results) != 3 {
		t.Fatalf("esperava 3 resultados, veio %d", len(results))
	}
	if !results[0].OK || !results[1].OK || results[2].OK {
		t.Fatalf("resultados inesperados: %+v", results)
	}
	if mock.maxConc.Load() < 2 {
		t.Fatalf("esperava leituras em paralelo (maxConc >= 2), veio %d", mock.maxConc.Load())
	}
}
