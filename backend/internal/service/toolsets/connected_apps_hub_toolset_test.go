package toolsets

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/integrations/mcp"
	"github.com/andrevmp/vito/backend/internal/integrations/restengine"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/service"
)

// TestAC00_5_ConnectedAppsHubDiscoveryAndParallelInvoke (AC-00.5) valida descoberta por usuário, describe e invoke paralelo.
func TestAC00_5_ConnectedAppsHubDiscoveryAndParallelInvoke(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "hub.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES
		('u1', 'U1', 'u1@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
		('u2', 'U2', 'u2@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)

	var concurrent int32
	var maxConcurrent int32
	bothArrived := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cur := atomic.AddInt32(&concurrent, 1)
		for {
			prev := atomic.LoadInt32(&maxConcurrent)
			if cur <= prev || atomic.CompareAndSwapInt32(&maxConcurrent, prev, cur) {
				break
			}
		}
		if cur >= 2 {
			select {
			case <-bothArrived:
			default:
				close(bothArrived)
			}
		}
		select {
		case <-bothArrived:
		case <-time.After(300 * time.Millisecond):
		}
		atomic.AddInt32(&concurrent, -1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true,"path":"` + r.URL.Path + `"}`))
	}))
	defer srv.Close()

	reg := vault.NewProviderRegistry()
	repo := vault.NewVaultRepository(db)
	vaultSvc := vault.NewVaultService(repo, reg, "test-secret-key-at-least-32-bytes-long")
	_, _ = vaultSvc.SaveSecretAccount(context.Background(), "u1", vault.SaveSecretAccountInput{
		ProviderKey: "trello",
		Label:       "Meu Trello",
		Secrets:     map[string]string{"api_key": "k", "api_token": "t"},
	})

	manifest := &restengine.ConnectorManifest{
		ProviderKey: "trello",
		ToolsetName: "trello_workspace",
		DisplayName: "Trello",
		BaseURL:     srv.URL,
		Auth:        restengine.CredentialBinding{Type: "bearer", SecretKey: "api_token"},
		Operations: []restengine.OperationSpec{
			{Name: "list_boards", Description: "Lista quadros", Method: http.MethodGet, Path: "/boards", Kind: restengine.KindRead},
			{Name: "list_lists", Description: "Lista listas", Method: http.MethodGet, Path: "/lists", Kind: restengine.KindRead},
			{Name: "create_card", Description: "Cria cartão", Method: http.MethodPost, Path: "/cards", Kind: restengine.KindWrite},
		},
	}

	mcpAdapter := mcp.NewGenericRemoteMCPAdapter()
	scopeGuard := service.NewMemoryScopeGuard()
	hub := NewConnectedAppsHubToolset(vaultSvc, mcpAdapter, []*restengine.ConnectorManifest{manifest}, scopeGuard)
	hub.SetHTTPClient(srv.Client())

	// 1. u2 não tem conta conectada -> discover_actions vazio
	resU2, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u2"}, "discover_actions", json.RawMessage(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	actionsU2, _ := resU2.Data.([]HubActionSummary)
	if len(actionsU2) != 0 {
		t.Fatalf("u2 não deveria enxergar ações de u1, veio %d", len(actionsU2))
	}

	// 2. u1 enxerga apenas ações do trello
	resU1, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "discover_actions", json.RawMessage(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	actionsU1, _ := resU1.Data.([]HubActionSummary)
	if len(actionsU1) != 3 {
		t.Fatalf("esperava 3 ações do trello para u1, veio %d", len(actionsU1))
	}

	// 3. describe_action retorna detalhes
	descRes, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "describe_action", json.RawMessage(`{"action_id":"trello:list_boards"}`))
	if err != nil {
		t.Fatal(err)
	}
	if descRes.Status != "COMPLETED" {
		t.Fatalf("describe_action falhou: %s", descRes.SummaryForLLM)
	}

	// 4. invoke_actions com 2 leituras executa em paralelo
	invRes, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "invoke_actions", json.RawMessage(`{"calls":[{"action_id":"trello:list_boards"},{"action_id":"trello:list_lists"}]}`))
	if err != nil {
		t.Fatal(err)
	}
	if invRes.Status != "COMPLETED" {
		t.Fatalf("esperava COMPLETED, veio %s (%s)", invRes.Status, invRes.SummaryForLLM)
	}
	if atomic.LoadInt32(&maxConcurrent) < 2 {
		t.Fatalf("esperava execução paralela de leituras (maxConcurrent=%d)", maxConcurrent)
	}

	// 5. invoke_actions com escrita sem confirmação retorna AWAITING_USER_CONFIRMATION
	writeRes, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "invoke_actions", json.RawMessage(`{"calls":[{"action_id":"trello:create_card","params":{"name":"Card"}}]}`))
	if err != nil {
		t.Fatal(err)
	}
	if writeRes.Status != "AWAITING_USER_CONFIRMATION" || !writeRes.RequiresConfirmation {
		t.Fatalf("esperava AWAITING_USER_CONFIRMATION para escrita no hub, veio status=%s req=%v", writeRes.Status, writeRes.RequiresConfirmation)
	}
}

func TestConnectedAppsHub_ComposioMCPRouterAndScopeGuard(t *testing.T) {
	var sawAPIKeyHeader atomic.Value
	var mcpSrvURL string

	mcpSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sawAPIKeyHeader.Store(r.Header.Get("x-api-key"))
		var rpcReq struct {
			ID     any            `json:"id"`
			Method string         `json:"method"`
			Params map[string]any `json:"params"`
		}
		_ = json.NewDecoder(r.Body).Decode(&rpcReq)
		w.Header().Set("Content-Type", "application/json")
		switch rpcReq.Method {
		case "initialize":
			_ = json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": rpcReq.ID, "result": map[string]any{"protocolVersion": "2024-11-05"}})
		case "tools/list":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"jsonrpc": "2.0",
				"id":      rpcReq.ID,
				"result": map[string]any{
					"tools": []map[string]any{
						{"name": "COMPOSIO_SEARCH_TOOLS", "description": "Busca tools e skills"},
						{"name": "COMPOSIO_MULTI_EXECUTE_TOOL", "description": "Executa tools"},
					},
				},
			})
		case "tools/call":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"jsonrpc": "2.0",
				"id":      rpcReq.ID,
				"result":  map[string]any{"ok": true, "tool": rpcReq.Params["name"]},
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer mcpSrv.Close()
	mcpSrvURL = mcpSrv.URL + "/mcp"

	composioAPI := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/api/v3/connected_accounts":
			_, _ = w.Write([]byte(`{"items":[{"id":"ca_f1","user_id":"u1","status":"ACTIVE","toolkit":{"slug":"fathom"}}]}`))
		case r.Method == http.MethodPost && r.URL.Path == "/api/v3.1/tool_router/session":
			_, _ = w.Write([]byte(`{"session_id":"trs_1","mcp":{"type":"http","url":"` + mcpSrvURL + `"}}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer composioAPI.Close()

	cClient := composio.NewClient("comp-test-key", composioAPI.Client())
	cClient.SetBaseURL(composioAPI.URL)

	allowLocal := func(raw string) (*url.URL, error) { return url.Parse(raw) }
	mcpAdapter := mcp.NewGenericRemoteMCPAdapterWithValidator(allowLocal)
	hub := NewConnectedAppsHubToolset(nil, mcpAdapter, nil, service.NewMemoryScopeGuard())
	hub.SetComposioClient(cClient, "https://vito.rasppi.cloud")

	// 1. discover_actions lista meta-tools com classificação fail-safe
	disc, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "discover_actions", json.RawMessage(`{"provider":"composio"}`))
	if err != nil {
		t.Fatalf("discover_actions falhou: %v", err)
	}
	actions, _ := disc.Data.([]HubActionSummary)
	if len(actions) != 2 {
		t.Fatalf("esperava 2 meta-tools composio, veio %d", len(actions))
	}
	for _, a := range actions {
		if a.ActionID == "composio:COMPOSIO_SEARCH_TOOLS" && a.IsWrite {
			t.Fatalf("COMPOSIO_SEARCH_TOOLS deveria ser leitura")
		}
		if a.ActionID == "composio:COMPOSIO_MULTI_EXECUTE_TOOL" && !a.IsWrite {
			t.Fatalf("COMPOSIO_MULTI_EXECUTE_TOOL deveria ser escrita")
		}
	}

	// 2. Header x-api-key deve chegar no servidor MCP
	if got, _ := sawAPIKeyHeader.Load().(string); got != "comp-test-key" {
		t.Fatalf("esperava header x-api-key=comp-test-key no MCP, veio %q", got)
	}

	// 3. Busca (leitura) executa direto
	searchRes, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "invoke_actions", json.RawMessage(`{"action_id":"composio:COMPOSIO_SEARCH_TOOLS","params":{"query":"fathom"}}`))
	if err != nil || searchRes.Status != "COMPLETED" {
		t.Fatalf("COMPOSIO_SEARCH_TOOLS falhou: res=%#v err=%v", searchRes, err)
	}

	// 4. Multi-execute (escrita) exige confirmação quando não confirmado
	execBlocked, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "invoke_actions", json.RawMessage(`{"action_id":"composio:COMPOSIO_MULTI_EXECUTE_TOOL","params":{}}`))
	if err != nil || execBlocked.Status != "AWAITING_USER_CONFIRMATION" || !execBlocked.RequiresConfirmation {
		t.Fatalf("esperava AWAITING_USER_CONFIRMATION, veio res=%#v err=%v", execBlocked, err)
	}

	// 5. Quando confirmado explicitamente, executa normalmente
	execOK, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1", AutonomyLevel: "confirmed"}, "invoke_actions", json.RawMessage(`{"action_id":"composio:COMPOSIO_MULTI_EXECUTE_TOOL","params":{}}`))
	if err != nil || execOK.Status != "COMPLETED" {
		t.Fatalf("esperava COMPLETED com AutonomyLevel=confirmed, veio res=%#v err=%v", execOK, err)
	}
}

func TestComposioCirclebackAliasesAndReadOnlyClassification(t *testing.T) {
	if got := resolveComposioAlias("circleback"); got != "circleback_mcp" {
		t.Fatalf("esperava alias circleback -> circleback_mcp, veio %q", got)
	}
	readSlugs := []string{
		"CIRCLEBACK_MCP_SEARCH_MEETINGS",
		"SEARCH_MEETINGS",
		"GET_MEETING_NOTES",
		"QUERY_MEETINGS",
		"LIST_TRANSCRIPTS",
	}
	for _, slug := range readSlugs {
		if !isReadOnlyComposioToolSlug(slug) {
			t.Fatalf("esperava %s classificado como leitura", slug)
		}
	}
	writeSlugs := []string{
		"CIRCLEBACK_MCP_CREATE_MEETING",
		"DELETE_MEETING",
		"UPDATE_MEETING_NOTES",
	}
	for _, slug := range writeSlugs {
		if isReadOnlyComposioToolSlug(slug) {
			t.Fatalf("esperava %s classificado como escrita", slug)
		}
	}
}

func TestNormalizeComposioMultiExecuteParamsCirclebackPageIndex(t *testing.T) {
	// Injeta pageIndex: 0 quando arguments está ausente ou nil
	paramsMissing := map[string]any{
		"tools": []any{
			map[string]any{
				"tool_slug": "CIRCLEBACK_MCP_SEARCH_MEETINGS",
			},
		},
	}
	gotMissing := normalizeComposioMultiExecuteParams("COMPOSIO_MULTI_EXECUTE_TOOL", paramsMissing)
	args0 := gotMissing["tools"].([]any)[0].(map[string]any)["arguments"].(map[string]any)
	if args0["pageIndex"] != 0 {
		t.Fatalf("esperava pageIndex=0 injetado, veio %#v", args0["pageIndex"])
	}

	// Injeta pageIndex: 0 quando arguments está presente mas pageIndex é nil
	paramsNil := map[string]any{
		"tools": []any{
			map[string]any{
				"tool_slug": "circleback_mcp_search_meetings",
				"arguments": map[string]any{"pageIndex": nil, "query": "teste"},
			},
		},
	}
	gotNil := normalizeComposioMultiExecuteParams("COMPOSIO_MULTI_EXECUTE_TOOL", paramsNil)
	args1 := gotNil["tools"].([]any)[0].(map[string]any)["arguments"].(map[string]any)
	if args1["pageIndex"] != 0 || args1["query"] != "teste" {
		t.Fatalf("esperava pageIndex=0 preservando query, veio %#v", args1)
	}

	// Preserva pageIndex já informado pelo modelo
	paramsSet := map[string]any{
		"tools": []any{
			map[string]any{
				"tool_slug": "CIRCLEBACK_MCP_SEARCH_MEETINGS",
				"arguments": map[string]any{"pageIndex": 2},
			},
		},
	}
	gotSet := normalizeComposioMultiExecuteParams("COMPOSIO_MULTI_EXECUTE_TOOL", paramsSet)
	args2 := gotSet["tools"].([]any)[0].(map[string]any)["arguments"].(map[string]any)
	if args2["pageIndex"] != 2 {
		t.Fatalf("esperava pageIndex=2 preservado, veio %#v", args2["pageIndex"])
	}
}

func TestDiscoverActions_ComposioParamHints(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/api/v3/connected_accounts":
			_, _ = w.Write([]byte(`{"items":[{"id":"ca_1","user_id":"user-hints","status":"ACTIVE","toolkit":{"slug":"fathom"}}]}`))
		case r.Method == http.MethodPost && r.URL.Path == "/api/v3.1/tool_router/session":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"session_id": "sess_hints",
				"mcp":        map[string]any{"type": "http", "url": "http://" + r.Host + "/mcp"},
			})
		case r.URL.Path == "/mcp":
			var rpcReq struct {
				ID     any    `json:"id"`
				Method string `json:"method"`
			}
			_ = json.NewDecoder(r.Body).Decode(&rpcReq)
			if rpcReq.Method == "initialize" {
				_ = json.NewEncoder(w).Encode(map[string]any{
					"jsonrpc": "2.0",
					"id":      rpcReq.ID,
					"result":  map[string]any{"protocolVersion": "2024-11-05"},
				})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"jsonrpc": "2.0",
				"id":      rpcReq.ID,
				"result": map[string]any{
					"tools": []map[string]any{
						{
							"name":        "COMPOSIO_SEARCH_TOOLS",
							"description": strings.Repeat("descricao longa ", 20),
						},
						{
							"name":        "COMPOSIO_MULTI_EXECUTE_TOOL",
							"description": strings.Repeat("outra descricao longa ", 20),
						},
					},
				},
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	allowLocal := func(raw string) (*url.URL, error) { return url.Parse(raw) }
	mcpAdapter := mcp.NewGenericRemoteMCPAdapterWithValidator(allowLocal)
	hub := NewConnectedAppsHubToolset(nil, mcpAdapter, nil, nil)
	compClient := composio.NewClient("test-key", srv.Client())
	compClient.SetBaseURL(srv.URL)
	hub.SetComposioClient(compClient, "")

	res, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "user-hints"}, "discover_actions", nil)
	if err != nil {
		t.Fatalf("discover_actions falhou: %v", err)
	}
	actions, ok := res.Data.([]HubActionSummary)
	if !ok {
		t.Fatalf("esperava []HubActionSummary, veio %T", res.Data)
	}

	want := map[string]string{
		"composio:COMPOSIO_SEARCH_TOOLS":        `Descobre slugs Composio. Params: {"queries": [{"use_case": "..."}]}`,
		"composio:COMPOSIO_MULTI_EXECUTE_TOOL": `Executa slugs Composio direto (pule describe_action). Params: {"tools": [{"tool_slug": "SLUG", "arguments": {}}]}`,
	}
	got := make(map[string]string, len(actions))
	for _, a := range actions {
		got[a.ActionID] = a.Description
	}
	for actionID, wantDesc := range want {
		if got[actionID] != wantDesc {
			t.Fatalf("descrição inesperada para %s:\nwant: %s\ngot:  %s", actionID, wantDesc, got[actionID])
		}
		if strings.HasSuffix(got[actionID], "...") {
			t.Fatalf("descrição de %s foi truncada: %s", actionID, got[actionID])
		}
	}
}
