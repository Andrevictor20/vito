package bots

import (
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestBuildBotForCreation_InfersGmailIntegrationAutomatically(t *testing.T) {
	ts := NewBotTriggerToolset()
	bot := ts.buildBotForCreation(
		"user-1",
		"Resumo Diário de E-mails",
		"Verificar diariamente os principais e-mails recebidos na caixa de entrada do Gmail e trazer um resumo consolidado.",
		"",
		"",
		nil,
	)

	if bot.Category != "Comunicação" {
		t.Fatalf("esperava categoria 'Comunicação', obteve %q", bot.Category)
	}
	hasMailr := false
	hasNotify := false
	for _, a := range bot.Actions {
		if a.ActionKey == "mailr" {
			hasMailr = true
			if a.Policy != domain.ActionPolicyAuto {
				t.Fatalf("esperava mailr com policy auto, obteve %q", a.Policy)
			}
		}
		if a.ActionKey == "notify" {
			hasNotify = true
		}
	}
	if !hasMailr || !hasNotify {
		t.Fatalf("esperava ações mailr e notify vinculadas automaticamente, obteve %+v", bot.Actions)
	}
}

func TestInferActionsAndCategoryFromIntent_MultipleDomains(t *testing.T) {
	cases := []struct {
		name     string
		text     string
		wantKey  string
		wantCat  string
	}{
		{"agenda", "Me avise dos compromissos e reuniões na agenda", "free", "Agenda"},
		{"whatsapp", "Ler mensagens importantes no WhatsApp", "waread", "Comunicação"},
		{"financas", "Vigiar meus gastos e orçamento mensal", "spend", "Finanças pessoais"},
		{"outlook", "Resumir e-mails do Outlook", "omail", "Comunicação"},
		{"transito", "Calcular rota e hora de sair para o escritório", "leave", "Rotina"},
		{"trello", "Criar cartão no Trello quando chegar prazo", "tcard", "Projetos"},
	}

	for _, tc := range cases {
		acts, cat := inferActionsAndCategoryFromIntent(tc.text)
		found := false
		for _, a := range acts {
			if a == tc.wantKey {
				found = true
				break
			}
		}
		if !found {
			t.Errorf("%s: esperava ação %q em %v", tc.name, tc.wantKey, acts)
		}
		if cat != tc.wantCat {
			t.Errorf("%s: esperava categoria %q, obteve %q", tc.name, tc.wantCat, cat)
		}
	}
}
