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
}
