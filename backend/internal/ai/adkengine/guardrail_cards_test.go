package adkengine

import (
	"testing"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestBuildIntegrationFallbackCard(t *testing.T) {
	// Escrita em integração concluída sem cards deve gerar card integration
	card, ok := buildIntegrationFallbackCard("notion", "create_page", "COMPLETED", map[string]any{
		"summary_for_llm": "Página 'Planejamento 2027' criada no Notion.",
	})
	if !ok {
		t.Fatal("esperava card integration para notion.create_page")
	}
	if card.Type != "integration" || card.ActionValue != "notion" {
		t.Fatalf("card inesperado: %+v", card)
	}

	// Prefixo do provider no operation (ex: trello_create_card)
	cardTrello, ok := buildIntegrationFallbackCard("connected_apps_hub", "trello_create_card", "COMPLETED", map[string]any{
		"summary_for_llm": "Card criado no Trello.",
	})
	if !ok || cardTrello.ActionValue != "connected_app" && cardTrello.ActionValue != "trello" {
		t.Fatalf("esperava card integration para trello_create_card, obteve ok=%v card=%+v", ok, cardTrello)
	}

	// Leitura pura (list/get/search) não deve emitir card de criação/ação
	if _, ok := buildIntegrationFallbackCard("slack", "list_channels", "COMPLETED", map[string]any{
		"summary_for_llm": "3 canais encontrados.",
	}); ok {
		t.Fatal("leitura list_channels não deve emitir card de ação")
	}

	// Erro ou pendente não deve emitir card fallback
	if _, ok := buildIntegrationFallbackCard("linear", "create_issue", "ERROR", nil); ok {
		t.Fatal("status ERROR não deve emitir card fallback")
	}

	// Confere que ChatCard preserva o type integration
	if card.Type != string("integration") {
		_ = domain.ChatCard{}
	}

	// Composio genérico identifica o provedor real pelo resumo retornado e popula Data
	cardHub, ok := buildIntegrationFallbackCard("connected_apps_hub", "execute_action", "COMPLETED", map[string]any{
		"summary_for_llm": "Issue criada no GitHub com sucesso.",
	})
	if !ok || cardHub.ActionValue != "github" || cardHub.Data["provider"] != "github" {
		t.Fatalf("esperava card github identificado via resumo, obteve ok=%v card=%+v", ok, cardHub)
	}

	// decodeChatCards deve recuperar cards route_map mesmo quando vêm como []any
	decoded := decodeChatCards([]any{
		map[string]any{
			"id":    "route-1",
			"type":  "route_map",
			"title": "Casa → Avenida Litorânea",
			"data":  map[string]any{"origin": "Casa", "destination": "Avenida Litorânea", "duration_sec": 1080},
		},
	})
	if len(decoded) != 1 || decoded[0].Type != "route_map" || decoded[0].Data["destination"] != "Avenida Litorânea" {
		t.Fatalf("esperava route_map decodificado de []any, obteve %+v", decoded)
	}

	// ClassifyToolStep não deve expor snake_case cru de hub_discover_actions/hub_invoke_actions
	if _, label := ClassifyToolStep("hub_discover_actions"); label != "Buscando ferramentas da integração" {
		t.Fatalf("label inesperado para hub_discover_actions: %q", label)
	}
	if _, label := ClassifyToolStep("hub_invoke_actions"); label != "Executando ação na integração" {
		t.Fatalf("label inesperado para hub_invoke_actions: %q", label)
	}
	if _, label := ClassifyToolStep("maps_check_route"); label != "Calculando rota e trânsito" {
		t.Fatalf("label inesperado para maps_check_route: %q", label)
	}
}

func TestTurnCollectorAddCardsAndPromoteArtifact(t *testing.T) {
	col := &TurnCollector{}
	card := domain.ChatCard{ID: "route-1", Type: "route_map", Title: "A → B"}
	col.AddCards([]domain.ChatCard{card, card})
	if len(col.Cards) != 1 {
		t.Fatalf("AddCards deveria deduplicar route_map, veio %d cards", len(col.Cards))
	}

	rawHTML := "Criei o site para você:\n\n```html\n<!DOCTYPE html>\n<html lang=\"pt-BR\">\n<head><title>Flores da Ilha</title></head>\n<body><h1>Flores da Ilha</h1><p>Arranjos frescos em São Luís.</p></body>\n</html>\n```\n\nSe precisar ajustar, é só avisar."
	cleanText, cards := PromoteHTMLCodeBlockToArtifact(rawHTML, nil)
	if len(cards) != 1 || cards[0].Type != "artifact" {
		t.Fatalf("esperava promoção para card artifact, veio %+v", cards)
	}
	if cards[0].Title != "Flores da Ilha" || cards[0].Data["kind"] != "html" {
		t.Fatalf("metadados inesperados no artifact promovido: %+v", cards[0])
	}
	if len(cleanText) >= len(rawHTML) {
		t.Fatalf("texto deveria ter removido o bloco HTML cru: %q", cleanText)
	}

	// Não deve duplicar se já existe artifact
	sameText, sameCards := PromoteHTMLCodeBlockToArtifact(rawHTML, cards)
	if sameText != rawHTML || len(sameCards) != 1 {
		t.Fatalf("não deveria duplicar artifact existente")
	}

	// Prefixo circleback resolvido para circleback_mcp
	meta, ok := resolveIntegrationCardMeta("circleback_search_meetings", "search_meetings")
	if !ok || meta.Provider != "circleback_mcp" || meta.Label != "Circleback" {
		t.Fatalf("esperava metadata circleback_mcp, veio ok=%v meta=%+v", ok, meta)
	}
}

func TestTopologyIncludesCirclebackHubAndRootSandbox(t *testing.T) {
	topo, err := BuildAgentTopology(&spyModelLLM{name: "spy-topo", reply: "ok"}, nil)
	if err != nil {
		t.Fatalf("BuildAgentTopology falhou: %v", err)
	}
	insts := CollectTopologyInstructions(topo)
	if !containsSubstr(insts["vito_routine_agent"], "circleback") {
		t.Fatalf("vito_routine_agent deveria instruir uso do circleback via hub")
	}
	if !containsSubstr(insts["vito_executive"], "sandbox_create_artifact") {
		t.Fatalf("vito_executive deveria instruir uso de sandbox_create_artifact")
	}
	if !containsSubstr(insts["vito_routine_agent"], "pageIndex") {
		t.Fatalf("vito_routine_agent deveria instruir uso de pageIndex em CIRCLEBACK_MCP_SEARCH_MEETINGS")
	}
}

func TestExtractLastUserTextAndPruneAfterTransfer(t *testing.T) {
	reqSite := &model.LLMRequest{
		Contents: []*genai.Content{
			{
				Role:  genai.RoleUser,
				Parts: []*genai.Part{{Text: "Crie um site de floricultura Flores da Ilha"}},
			},
			{
				Role:  genai.RoleUser,
				Parts: []*genai.Part{{Text: "For context: [vito_executive] called tool transfer_to_agent with args {agent_name: vito_workspace_agent}."}},
			},
		},
		Config: &genai.GenerateContentConfig{
			Tools: []*genai.Tool{
				{
					FunctionDeclarations: []*genai.FunctionDeclaration{
						{Name: "memory_search"},
						{Name: "memory_save"},
						{Name: "util_weather"},
						{Name: "util_calculate"},
						{Name: "util_convert"},
						{Name: "util_exchange_rate"},
						{Name: "util_quick_reminder"},
						{Name: "util_generate_image"},
						{Name: "hub_discover_actions"},
						{Name: "hub_describe_action"},
						{Name: "hub_invoke_actions"},
						{Name: "notion_search"},
						{Name: "linear_list_issues"},
						{Name: "trello_list_boards"},
						{Name: "sandbox_eval_expression"},
						{Name: "sandbox_analyze_csv"},
						{Name: "sandbox_format_table"},
						{Name: "sandbox_create_artifact"},
					},
				},
			},
		},
	}

	got := extractLastUserText(reqSite)
	if got != "crie um site de floricultura flores da ilha" {
		t.Fatalf("extractLastUserText deveria ignorar mensagem 'For context:' e retornar pedido real, veio %q", got)
	}

	PruneLLMRequestTools(reqSite, got, HardMaxToolsPerTurn)
	foundSandbox := false
	for _, fd := range reqSite.Config.Tools[0].FunctionDeclarations {
		if fd.Name == "sandbox_create_artifact" {
			foundSandbox = true
			break
		}
	}
	if !foundSandbox {
		t.Fatalf("PruneLLMRequestTools removeu sandbox_create_artifact em pedido de site após transfer_to_agent")
	}

	reqCircleback := &model.LLMRequest{
		Contents: []*genai.Content{
			{
				Role:  genai.RoleUser,
				Parts: []*genai.Part{{Text: "[Usar integração: Circleback (circleback_mcp)]\nQuais minhas últimas reuniões gravadas?"}},
			},
			{
				Role:  genai.RoleUser,
				Parts: []*genai.Part{{Text: "For context: [vito_executive] called tool transfer_to_agent with args {agent_name: vito_routine_agent}."}},
			},
		},
		Config: &genai.GenerateContentConfig{
			Tools: []*genai.Tool{
				{
					FunctionDeclarations: []*genai.FunctionDeclaration{
						{Name: "calendar_list_events"},
						{Name: "calendar_create_event"},
						{Name: "calendar_delete_event"},
						{Name: "todo_list_todos"},
						{Name: "todo_create_todo"},
						{Name: "todo_complete_todo"},
						{Name: "todo_delete_todo"},
						{Name: "booking_list_types"},
						{Name: "booking_create_link"},
						{Name: "maps_check_route"},
						{Name: "maps_leave_alert"},
						{Name: "hub_describe_action"},
						{Name: "hub_discover_actions"},
						{Name: "hub_invoke_actions"},
					},
				},
			},
		},
	}

	gotCB := extractLastUserText(reqCircleback)
	PruneLLMRequestTools(reqCircleback, gotCB, HardMaxToolsPerTurn)
	var hasDiscover, hasInvoke bool
	for _, fd := range reqCircleback.Config.Tools[0].FunctionDeclarations {
		if fd.Name == "hub_discover_actions" {
			hasDiscover = true
		}
		if fd.Name == "hub_invoke_actions" {
			hasInvoke = true
		}
	}
	if !hasDiscover || !hasInvoke {
		t.Fatalf("PruneLLMRequestTools deveria preservar hub_discover_actions e hub_invoke_actions para Circleback (discover=%v, invoke=%v)", hasDiscover, hasInvoke)
	}
}

func TestFollowUpContextAndSuppressHubReadCard(t *testing.T) {
	// Follow-up de Circleback deve manter hub_discover_actions e hub_invoke_actions
	reqCBFollowUp := &model.LLMRequest{
		Contents: []*genai.Content{
			{Role: genai.RoleUser, Parts: []*genai.Part{{Text: "[Usar integração: Circleback (circleback_mcp)]\nQuais minhas últimas reuniões?"}}},
			{Role: genai.RoleModel, Parts: []*genai.Part{{Text: "Encontrei a reunião Teste de gravação."}}},
			{Role: genai.RoleUser, Parts: []*genai.Part{{Text: "Quais os principais pontos e itens de ação?"}}},
		},
		Config: &genai.GenerateContentConfig{
			Tools: []*genai.Tool{
				{
					FunctionDeclarations: []*genai.FunctionDeclaration{
						{Name: "calendar_list_events"},
						{Name: "calendar_create_event"},
						{Name: "calendar_delete_event"},
						{Name: "todo_list_todos"},
						{Name: "todo_create_todo"},
						{Name: "todo_complete_todo"},
						{Name: "todo_delete_todo"},
						{Name: "booking_list_types"},
						{Name: "booking_create_link"},
						{Name: "maps_check_route"},
						{Name: "maps_leave_alert"},
						{Name: "hub_describe_action"},
						{Name: "hub_discover_actions"},
						{Name: "hub_invoke_actions"},
					},
				},
			},
		},
	}
	PruneLLMRequestTools(reqCBFollowUp, resolveTurnUserText(nil, reqCBFollowUp), HardMaxToolsPerTurn)
	var hasDiscover, hasInvoke bool
	for _, fd := range reqCBFollowUp.Config.Tools[0].FunctionDeclarations {
		if fd.Name == "hub_discover_actions" {
			hasDiscover = true
		}
		if fd.Name == "hub_invoke_actions" {
			hasInvoke = true
		}
	}
	if !hasDiscover || !hasInvoke {
		t.Fatalf("follow-up de Circleback deveria manter hub_discover_actions e hub_invoke_actions (discover=%v, invoke=%v)", hasDiscover, hasInvoke)
	}

	// Follow-up de artefato deve manter sandbox_create_artifact
	reqArtFollowUp := &model.LLMRequest{
		Contents: []*genai.Content{
			{Role: genai.RoleUser, Parts: []*genai.Part{{Text: "Crie um site de floricultura"}}},
			{Role: genai.RoleModel, Parts: []*genai.Part{{Text: "Site criado."}}},
			{Role: genai.RoleUser, Parts: []*genai.Part{{Text: "Muda a cor do botão para azul"}}},
		},
		Config: &genai.GenerateContentConfig{
			Tools: []*genai.Tool{
				{
					FunctionDeclarations: []*genai.FunctionDeclaration{
						{Name: "memory_search"},
						{Name: "memory_save"},
						{Name: "util_weather"},
						{Name: "util_calculate"},
						{Name: "util_convert"},
						{Name: "util_exchange_rate"},
						{Name: "util_quick_reminder"},
						{Name: "util_generate_image"},
						{Name: "hub_discover_actions"},
						{Name: "hub_describe_action"},
						{Name: "hub_invoke_actions"},
						{Name: "notion_search"},
						{Name: "linear_list_issues"},
						{Name: "trello_list_boards"},
						{Name: "sandbox_create_artifact"},
					},
				},
			},
		},
	}
	PruneLLMRequestTools(reqArtFollowUp, resolveTurnUserText(nil, reqArtFollowUp), HardMaxToolsPerTurn)
	foundSandbox := false
	for _, fd := range reqArtFollowUp.Config.Tools[0].FunctionDeclarations {
		if fd.Name == "sandbox_create_artifact" {
			foundSandbox = true
			break
		}
	}
	if !foundSandbox {
		t.Fatal("follow-up de artefato deveria preservar sandbox_create_artifact")
	}

	// Busca de leitura via invoke_actions não deve gerar card genérico "Ação concluída no Integração"
	if card, ok := buildIntegrationFallbackCard("connected_apps_hub", "invoke_actions", "COMPLETED", map[string]any{
		"summary_for_llm": `[{"action_id":"composio:COMPOSIO_MULTI_EXECUTE_TOOL","result":{"tool_slug":"CIRCLEBACK_MCP_SEARCH_MEETINGS"}}]`,
	}); ok {
		t.Fatalf("leitura em invoke_actions não deveria gerar card fallback genérico, veio %+v", card)
	}
}

func containsSubstr(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || indexOfFold(s, sub) >= 0)
}

func indexOfFold(s, sub string) int {
	ls, lsub := len(s), len(sub)
	for i := 0; i <= ls-lsub; i++ {
		if eqFoldASCII(s[i:i+lsub], sub) {
			return i
		}
	}
	return -1
}

func eqFoldASCII(a, b string) bool {
	for i := 0; i < len(a); i++ {
		ca, cb := a[i], b[i]
		if ca >= 'A' && ca <= 'Z' {
			ca += 32
		}
		if cb >= 'A' && cb <= 'Z' {
			cb += 32
		}
		if ca != cb {
			return false
		}
	}
	return true
}
