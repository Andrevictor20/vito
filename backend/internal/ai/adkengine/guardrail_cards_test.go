package adkengine

import (
	"testing"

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
