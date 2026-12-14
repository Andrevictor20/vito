package mcp

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
)

func boolPtr(v bool) *bool { return &v }

// TestAC00_2_SSRFBlockedAndAuthProbe (AC-00.2) valida bloqueio anti-SSRF e recusa de servidor sem auth.
func TestAC00_2_SSRFBlockedAndAuthProbe(t *testing.T) {
	adapter := NewGenericRemoteMCPAdapter()
	ctx := context.Background()

	blockedURLs := []string{
		"http://127.0.0.1/mcp",
		"http://localhost/mcp",
		"http://169.254.169.254/latest/meta-data",
		"http://10.0.0.5/mcp",
		"file:///etc/passwd",
		"https://user:pass@mcp.linear.app/mcp",
	}
	for _, u := range blockedURLs {
		if err := adapter.ValidateURL(u); err == nil {
			t.Fatalf("esperava bloqueio anti-SSRF para URL %q", u)
		}
	}

	// Servidor mock que aceita chamada privilegiada sem Authorization -> deve ser recusado no probe
	openServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":1,"result":{"tools":[]}}`))
	}))
	defer openServer.Close()

	// Adapter de teste permite URL do httptest, mas exige probe de autenticação 401/403
	testAdapter := NewGenericRemoteMCPAdapterWithValidator(func(raw string) (*url.URL, error) {
		return url.Parse(raw)
	})
	if _, err := testAdapter.ValidateAndProbe(ctx, openServer.URL, "Bearer tok", true); err == nil {
		t.Fatal("esperava recusa de servidor MCP que responde 200 sem autenticação quando RequireAuthProbe=true")
	}

	// Servidor mock protegido por Bearer token
	authServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer valid-tok" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		var rpc struct {
			ID     any    `json:"id"`
			Method string `json:"method"`
		}
		_ = json.NewDecoder(r.Body).Decode(&rpc)
		w.Header().Set("Content-Type", "application/json")
		if rpc.Method == "initialize" {
			_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2024-11-05","capabilities":{}}}`))
			return
		}
		_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"list_issues","description":"Lista issues","annotations":{"readOnlyHint":true}},{"name":"create_issue","description":"Cria issue"}]}}`))
	}))
	defer authServer.Close()

	tools, err := testAdapter.ValidateAndProbe(ctx, authServer.URL, "Bearer valid-tok", true)
	if err != nil {
		t.Fatalf("ValidateAndProbe com servidor autenticado falhou: %v", err)
	}
	if len(tools) != 2 {
		t.Fatalf("esperava 2 tools do servidor MCP, veio %d", len(tools))
	}
}

// TestAC00_3_MCPToolWriteClassification (AC-00.3) garante que tools sem readOnlyHint=true ou destructiveHint=true são escrita.
func TestAC00_3_MCPToolWriteClassification(t *testing.T) {
	cases := []struct {
		name            string
		tool            RemoteToolSpec
		wantWrite       bool
		wantDestructive bool
	}{
		{
			name:            "explicit readOnlyHint true",
			tool:            RemoteToolSpec{Name: "get_issue", Annotations: &ToolAnnotations{ReadOnlyHint: boolPtr(true)}},
			wantWrite:       false,
			wantDestructive: false,
		},
		{
			name:            "missing annotations",
			tool:            RemoteToolSpec{Name: "unknown_tool"},
			wantWrite:       true,
			wantDestructive: false,
		},
		{
			name:            "readOnlyHint false",
			tool:            RemoteToolSpec{Name: "update_issue", Annotations: &ToolAnnotations{ReadOnlyHint: boolPtr(false)}},
			wantWrite:       true,
			wantDestructive: false,
		},
		{
			name:            "readOnlyHint true mas destructiveHint true",
			tool:            RemoteToolSpec{Name: "weird_delete", Annotations: &ToolAnnotations{ReadOnlyHint: boolPtr(true), DestructiveHint: boolPtr(true)}},
			wantWrite:       true,
			wantDestructive: true,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			isWrite, isDestructive := ClassifyMCPToolWrite(tc.tool)
			if isWrite != tc.wantWrite || isDestructive != tc.wantDestructive {
				t.Fatalf("got (write=%v, destructive=%v), want (write=%v, destructive=%v)",
					isWrite, isDestructive, tc.wantWrite, tc.wantDestructive)
			}
		})
	}
}
