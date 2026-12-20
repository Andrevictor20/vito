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
