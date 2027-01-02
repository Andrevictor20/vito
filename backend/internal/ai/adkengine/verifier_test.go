package adkengine

import (
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestVerifyTurnOutcome_RejectsUnverifiedMeetLink(t *testing.T) {
	req := domain.UnifiedAssistantRequest{Message: "marca reunião com link do meet"}
	res := VerifyTurnOutcome(req, nil, nil, false, "Pronto, aqui está o link do meet: https://meet.google.com/abc-defg-hij")
	if res.Passed {
		t.Fatalf("esperava falha para URL do Meet não retornada por tool")
	}
	found := false
	for _, d := range res.Discrepancies {
		if strings.Contains(strings.ToLower(d), "meet") {
			found = true
		}
	}
	if !found {
		t.Fatalf("esperava discrepância sobre Meet, obteve %v", res.Discrepancies)
	}
}

func TestVerifyTurnOutcome_AllowsRealMeetLinkFromTool(t *testing.T) {
	req := domain.UnifiedAssistantRequest{Message: "marca reunião com link do meet"}
	tools := []domain.ExecutedTool{
		{Tool: "calendar", Operation: "create_event", Status: "COMPLETED"},
	}
	toolSummaries := []string{"Reunião criada com link https://meet.google.com/xyz-uvwx-rst"}
	res := VerifyTurnOutcomeWithEvidence(req, nil, tools, toolSummaries, false, "Pronto! Segue o link do meet: https://meet.google.com/xyz-uvwx-rst")
	if !res.Passed {
		t.Fatalf("esperava aprovação quando tool retornou Meet URL real, obteve %v", res.Discrepancies)
	}
}

func TestVerifyTurnOutcome_RejectsMeetLinkWhenCreateEventHasNoURL(t *testing.T) {
	req := domain.UnifiedAssistantRequest{Message: "marca reunião com link do meet"}
	tools := []domain.ExecutedTool{
		{Tool: "calendar", Operation: "create_event", Status: "COMPLETED"},
	}
	res := VerifyTurnOutcomeWithEvidence(req, nil, tools, []string{"Evento criado sem link de vídeo"}, false, "Pronto! Segue o link do meet: https://meet.google.com/fake-abc-def")
	if res.Passed {
		t.Fatalf("esperava falha quando create_event concluiu sem URL meet.google.com real")
	}
	found := false
	for _, d := range res.Discrepancies {
		if strings.Contains(strings.ToLower(d), "meet") {
			found = true
		}
	}
	if !found {
		t.Fatalf("esperava discrepância sobre Meet, obteve %v", res.Discrepancies)
	}
}

func TestVerifyTurnOutcome_RejectsMostlyEnglishResponse(t *testing.T) {
	req := domain.UnifiedAssistantRequest{Message: "qual minha agenda?"}
	res := VerifyTurnOutcome(req, nil, nil, false, "Here is your schedule for today and you have a meeting with the team.")
	if res.Passed {
		t.Fatalf("esperava falha para resposta majoritariamente em inglês")
	}
	found := false
	for _, d := range res.Discrepancies {
		if strings.Contains(strings.ToLower(d), "inglês") {
			found = true
		}
	}
	if !found {
		t.Fatalf("esperava discrepância de idioma PT-BR, obteve %v", res.Discrepancies)
	}
}

func TestVerifyTurnOutcome_RejectsMeetRoomClaimWithoutRealURL(t *testing.T) {
	req := domain.UnifiedAssistantRequest{Message: "agenda reunião com meet"}
	tools := []domain.ExecutedTool{
		{Tool: "calendar", Operation: "create_event", Status: "COMPLETED"},
	}
	res := VerifyTurnOutcomeWithEvidence(req, nil, tools, []string{"Evento criado sem link."}, false, "Evento criado já com a sala do Google Meet gerada.")
	if res.Passed {
		t.Fatalf("esperava falha para afirmação de sala do Google Meet gerada sem URL real")
	}
}

func TestVerifyTurnOutcome_IgnoresVaultToolErrorWhenHubRecovered(t *testing.T) {
	req := domain.UnifiedAssistantRequest{Message: "lista meus quadros do trello"}
	tools := []domain.ExecutedTool{
		{Tool: "trello_list_boards", Operation: "trello_list_boards", Status: "ERROR"},
		{Tool: "connected_apps_hub", Operation: "invoke_actions", Status: "COMPLETED"},
	}
	res := VerifyTurnOutcomeWithEvidence(req, nil, tools, []string{"Quadros listados via hub."}, false, "Encontrei seus quadros no Trello.")
	if !res.Passed {
		t.Fatalf("esperava aprovação quando erro de tool Vault-only foi recuperado via hub, obteve %v", res.Discrepancies)
	}
}

func TestVerifyTurnOutcome_RejectsHallucinatedRoutineCreation(t *testing.T) {
	req := domain.UnifiedAssistantRequest{Message: "Quero criar uma rotina monitorando o preço do Kindle Paperwhite abaixo de R$ 700 todo dia às 9h"}
	res := VerifyTurnOutcome(req, nil, nil, false, "Pronto! Rotina de monitoramento do Kindle Paperwhite abaixo de R$ 700 configurada para rodar todo dia às 9h.")
	if res.Passed {
		t.Fatalf("esperava falha quando o modelo afirma ter configurado rotina sem executar create_bot/create_trigger")
	}
	found := false
	for _, m := range res.MissingWriteActions {
		if m == "criação/alteração de rotina" {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("esperava MissingWriteActions contendo 'criação/alteração de rotina', obteve %v", res.MissingWriteActions)
	}
	if strings.Contains(res.CorrectedAnswer, "configurada para rodar") || strings.Contains(res.CorrectedAnswer, "Pronto!") {
		t.Fatalf("CorrectedAnswer deveria substituir o texto alucinado, obteve %q", res.CorrectedAnswer)
	}
}
