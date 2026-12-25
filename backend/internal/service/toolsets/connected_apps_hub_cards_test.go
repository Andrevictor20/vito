package toolsets

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/integrations/mcp"
	"github.com/andrevmp/vito/backend/internal/service"
)

func TestExtractHubOutcomeCards_GmailInboxAndWriteAndIntegration(t *testing.T) {
	// 1. GMAIL_FETCH_EMAILS via COMPOSIO_MULTI_EXECUTE_TOOL com HTML e remetente formatado
	outcomes := []hubCallOutcome{{
		ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL",
		Result: map[string]any{
			"content": []any{
				map[string]any{
					"type": "text",
					"text": `{"data":{"results":[{"response":{"data":{"messages":[{"sender":"\"Nubank\" <todomundo@nubank.com.br>","subject":"Sua fatura fechou","snippet":"<p>Ol&aacute; <b>Andr&eacute;</b> &amp; fam&iacute;lia&nbsp;https://example.com/very/long/tracking/url/that/should/be/removed/12345</p>","messageTimestamp":"2026-12-20T18:30:00Z"},{"sender":"Maria Silva <maria@empresa.com>","subject":"Reunião amanhã","snippet":"Confirmando o horário às 10h.","date":"2026-12-20T16:15:00Z"}]}}}]}}`,
				},
			},
		},
	}}
	calls := []hubInvokeCall{{
		ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL",
		Params: map[string]any{
			"tools": []any{
				map[string]any{"tool_slug": "GMAIL_FETCH_EMAILS", "arguments": map[string]any{"max_results": 5}},
			},
		},
	}}

	cards := extractHubOutcomeCards(outcomes, calls)
	if len(cards) != 1 {
		t.Fatalf("esperava 1 card gmail_inbox, obteve %d: %+v", len(cards), cards)
	}
	c := cards[0]
	if c.Type != "gmail_inbox" || c.ID != "gmail-inbox" {
		t.Fatalf("tipo/id inesperado: %+v", c)
	}
	emails, ok := c.Data["emails"].([]map[string]any)
	if !ok || len(emails) != 2 {
		t.Fatalf("esperava 2 e-mails sanitizados, obteve %#v", c.Data["emails"])
	}
	if emails[0]["from"] != "Nubank" {
		t.Fatalf("esperava remetente limpo 'Nubank', obteve %q", emails[0]["from"])
	}
	snip, _ := emails[0]["snippet"].(string)
	if strings.Contains(snip, "<") || strings.Contains(snip, "&amp;") || strings.Contains(snip, "https://") {
		t.Fatalf("snippet ainda contém HTML/entidade/URL longa: %q", snip)
	}
	if emails[0]["date"] != "20/12 15:30" {
		t.Fatalf("data formatada inesperada (esperava BRT 20/12 15:30): %q", emails[0]["date"])
	}

	// 2. GMAIL_SEND_EMAIL gera card gmail
	sendCards := extractHubOutcomeCards(
		[]hubCallOutcome{{ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL", Result: map[string]any{"ok": true}}},
		[]hubInvokeCall{{
			ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL",
			Params: map[string]any{
				"tools": []any{
					map[string]any{
						"tool_slug": "GMAIL_SEND_EMAIL",
						"arguments": map[string]any{"recipient_email": "joao@teste.com", "subject": "Proposta"},
					},
				},
			},
		}},
	)
	if len(sendCards) != 1 || sendCards[0].Type != "gmail" || sendCards[0].Title != "Proposta" {
		t.Fatalf("esperava card gmail para envio, obteve %+v", sendCards)
	}

	// 3. Leitura genérica (Notion/Drive) NÃO deve gerar card ruidoso "Ação concluída" / "Atualizado no"
	readCards := extractHubOutcomeCards(
		[]hubCallOutcome{{ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL", Result: map[string]any{"raw": `{"secret":1}`}}},
		[]hubInvokeCall{{
			ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL",
			Params: map[string]any{
				"tools": []any{
					map[string]any{"tool_slug": "NOTION_SEARCH_PAGES"},
					map[string]any{"tool_slug": "GOOGLEDRIVE_FIND_FILE"},
				},
			},
		}},
	)
	if len(readCards) != 0 {
		t.Fatalf("não esperava card ruidoso em leitura Notion/Drive, obteve %+v", readCards)
	}

	// 3b. Escrita bem-sucedida (Notion) gera card integration sem JSON bruto
	intCards := extractHubOutcomeCards(
		[]hubCallOutcome{{ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL", Result: map[string]any{"raw": `{"secret":1}`}}},
		[]hubInvokeCall{{
			ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL",
			Params: map[string]any{
				"tools": []any{map[string]any{"tool_slug": "NOTION_CREATE_PAGE"}},
			},
		}},
	)
	if len(intCards) != 1 || intCards[0].Type != "integration" || intCards[0].ActionValue != "notion" {
		t.Fatalf("esperava card integration para notion write, obteve %+v", intCards)
	}
	if strings.HasPrefix(strings.TrimSpace(intCards[0].Subtitle), "{") {
		t.Fatalf("subtítulo não pode conter JSON bruto: %q", intCards[0].Subtitle)
	}

	// 3c. Sub-tool com response.successful=false (ex.: Notion 401) NÃO pode emitir card CONCLUÍDO
	failedSubCards := extractHubOutcomeCards(
		[]hubCallOutcome{{
			ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL",
			Result: map[string]any{
				"content": []any{
					map[string]any{
						"type": "text",
						"text": `{"data":{"results":[{"tool_slug":"NOTION_CREATE_PAGE","response":{"successful":false,"error":"401 unauthorized"}}]}}`,
					},
				},
			},
		}},
		[]hubInvokeCall{{
			ActionID: "composio:COMPOSIO_MULTI_EXECUTE_TOOL",
			Params: map[string]any{
				"tools": []any{map[string]any{"tool_slug": "NOTION_CREATE_PAGE"}},
			},
		}},
	)
	if len(failedSubCards) != 0 {
		t.Fatalf("sub-tool com erro não pode emitir card CONCLUÍDO, obteve %+v", failedSubCards)
	}

	// 3d. _WHO_AM_I é read-only e GOOGLEDRIVE_FIND_FILE recebe trashed = false por padrão
	if !isReadOnlyComposioToolSlug("GITHUB_WHO_AM_I") || !isReadOnlyComposioToolSlug("LINKEDIN_WHO_AM_I") {
		t.Fatal("esperava _WHO_AM_I classificado como read-only")
	}
	driveParams := normalizeComposioMultiExecuteParams("COMPOSIO_MULTI_EXECUTE_TOOL", map[string]any{
		"tools": []any{map[string]any{"tool_slug": "GOOGLEDRIVE_FIND_FILE", "arguments": map[string]any{}}},
	})
	driveArgs := driveParams["tools"].([]any)[0].(map[string]any)["arguments"].(map[string]any)
	if driveArgs["q"] != "trashed = false" {
		t.Fatalf("esperava trashed = false padrão em GOOGLEDRIVE_FIND_FILE, obteve %#v", driveArgs["q"])
	}

	// 4. Meta-tools de descoberta e erros não emitem cards
	emptyCards := extractHubOutcomeCards(
		[]hubCallOutcome{
			{ActionID: "composio:COMPOSIO_SEARCH_TOOLS", Result: map[string]any{"ok": true}},
			{ActionID: "notion:search", Error: "falha"},
		},
		nil,
	)
	if len(emptyCards) != 0 {
		t.Fatalf("não esperava cards para meta-tool ou erro, obteve %+v", emptyCards)
	}
}

func TestConnectedAppsHub_GmailDiscoveryAliasAndReadOnlyMultiExecute(t *testing.T) {
	var mcpSrvURL string
	mcpSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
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
						{"name": "COMPOSIO_SEARCH_TOOLS", "description": "Busca tools"},
						{"name": "COMPOSIO_MULTI_EXECUTE_TOOL", "description": "Executa tools"},
					},
				},
			})
		case "tools/call":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"jsonrpc": "2.0",
				"id":      rpcReq.ID,
				"result": map[string]any{
					"data": map[string]any{
						"messages": []map[string]any{
							{"sender": "Alice <alice@ex.com>", "subject": "Oi", "snippet": "Tudo bem?", "messageTimestamp": "2026-12-20T12:00:00Z"},
						},
					},
				},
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
			_, _ = w.Write([]byte(`{"items":[{"id":"ca_g1","user_id":"u1","status":"ACTIVE","toolkit":{"slug":"gmail"}}]}`))
		case r.Method == http.MethodPost && r.URL.Path == "/api/v3.1/tool_router/session":
			_, _ = w.Write([]byte(`{"session_id":"trs_g1","mcp":{"type":"http","url":"` + mcpSrvURL + `"}}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer composioAPI.Close()

	cClient := composio.NewClient("comp-test-key", composioAPI.Client())
	cClient.SetBaseURL(composioAPI.URL)
	allowLocal := func(raw string) (*url.URL, error) { return url.Parse(raw) }
	hub := NewConnectedAppsHubToolset(nil, mcp.NewGenericRemoteMCPAdapterWithValidator(allowLocal), nil, service.NewMemoryScopeGuard())
	hub.SetComposioClient(cClient, "https://vito.rasppi.cloud")

	// discover_actions com provider="gmail" deve achar as meta-tools do Composio
	discProv, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "discover_actions", json.RawMessage(`{"provider":"gmail"}`))
	if err != nil {
		t.Fatalf("discover_actions provider=gmail falhou: %v", err)
	}
	actionsProv, _ := discProv.Data.([]HubActionSummary)
	if len(actionsProv) != 2 {
		t.Fatalf("esperava 2 ações composio para provider=gmail, veio %d", len(actionsProv))
	}

	// discover_actions com query="email" deve achar via alias
	discQ, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "discover_actions", json.RawMessage(`{"query":"email"}`))
	if err != nil {
		t.Fatalf("discover_actions query=email falhou: %v", err)
	}
	actionsQ, _ := discQ.Data.([]HubActionSummary)
	if len(actionsQ) != 2 {
		t.Fatalf("esperava 2 ações composio para query=email, veio %d", len(actionsQ))
	}

	// COMPOSIO_MULTI_EXECUTE_TOOL com GMAIL_FETCH_EMAILS deve ser leitura (sem pedir confirmação) e emitir card gmail_inbox
	readRes, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "invoke_actions", json.RawMessage(`{"action_id":"composio:COMPOSIO_MULTI_EXECUTE_TOOL","params":{"tools":[{"tool_slug":"GMAIL_FETCH_EMAILS","arguments":{}}]}}`))
	if err != nil || readRes.Status != "COMPLETED" {
		t.Fatalf("esperava leitura direta para GMAIL_FETCH_EMAILS, veio status=%s err=%v", readRes.Status, err)
	}
	if len(readRes.Cards) != 1 || readRes.Cards[0].Type != "gmail_inbox" {
		t.Fatalf("esperava card gmail_inbox no retorno de invoke_actions, veio %+v", readRes.Cards)
	}

	// COMPOSIO_MULTI_EXECUTE_TOOL com GMAIL_SEND_EMAIL continua exigindo confirmação humana
	writeRes, err := hub.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "invoke_actions", json.RawMessage(`{"action_id":"composio:COMPOSIO_MULTI_EXECUTE_TOOL","params":{"tools":[{"tool_slug":"GMAIL_SEND_EMAIL","arguments":{"recipient_email":"a@b.com"}}]}}`))
	if err != nil || writeRes.Status != "AWAITING_USER_CONFIRMATION" || !writeRes.RequiresConfirmation {
		t.Fatalf("esperava AWAITING_USER_CONFIRMATION para GMAIL_SEND_EMAIL, veio status=%s req=%v err=%v", writeRes.Status, writeRes.RequiresConfirmation, err)
	}
}
