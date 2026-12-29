package adkengine

import (
	"context"
	"fmt"
	"iter"
	"strings"
	"testing"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/domain"
)

type fixedReplyLLM struct {
	reply string
	err   error
}

func (f *fixedReplyLLM) Name() string { return "fixed-reply" }
func (f *fixedReplyLLM) Capabilities() model.Capabilities { return model.Capabilities{} }

func (f *fixedReplyLLM) GenerateContent(_ context.Context, _ *model.LLMRequest, _ bool) iter.Seq2[*model.LLMResponse, error] {
	return func(yield func(*model.LLMResponse, error) bool) {
		if f.err != nil {
			yield(nil, f.err)
			return
		}
		yield(&model.LLMResponse{
			TurnComplete: true,
			Content:      genai.NewContentFromText(f.reply, genai.RoleModel),
		}, nil)
	}
}

func TestEtapa1_PruneLLMRequestToolsPreservesStructuralAndDomain(t *testing.T) {
	decls := []*genai.FunctionDeclaration{
		{Name: "notion_search"},
		{Name: "linear_list_issues"},
		{Name: "slack_send_message"},
		{Name: "trello_list_cards"},
		{Name: "outlook_list_emails"},
		{Name: "gdrive_search"},
		{Name: "gdocs_create"},
		{Name: "gsheets_read"},
		{Name: "util_weather"},
		{Name: "util_convert"},
		{Name: "util_exchange_rate"},
		{Name: "hub_discover_actions"},
		{Name: "telegram_send_message"},
		{Name: "transfer_to_agent"},
		{Name: "load_memory"},
		{Name: "finance_get_summary"},
		{Name: "finance_get_cards"},
		{Name: "finance_get_limits_status"},
	}

	req := &model.LLMRequest{
		Config: &genai.GenerateContentConfig{
			Tools: []*genai.Tool{{FunctionDeclarations: decls}},
		},
	}

	PruneLLMRequestTools(req, "como estão meus cartões e limites financeiros?", HardMaxToolsPerTurn)

	got := req.Config.Tools[0].FunctionDeclarations
	if len(got) != HardMaxToolsPerTurn {
		t.Fatalf("esperava %d tools após poda, obteve %d", HardMaxToolsPerTurn, len(got))
	}

	has := make(map[string]bool, len(got))
	for _, fd := range got {
		has[fd.Name] = true
	}
	for _, must := range []string{"transfer_to_agent", "load_memory", "finance_get_summary", "finance_get_cards", "finance_get_limits_status"} {
		if !has[must] {
			t.Fatalf("esperava tool %q preservada após poda; obtidas=%v", must, has)
		}
	}
}

func TestEtapa1_SelfCorrectVerifiedAnswerRewritesAndFallsBack(t *testing.T) {
	req := domain.UnifiedAssistantRequest{Message: "Marca reunião amanhã às 10h"}
	verRes := VerifyTurnOutcome(req, nil, nil, false, "Pronto, agendei sua reunião.")
	if verRes.Passed {
		t.Fatalf("esperava falha inicial na verificação")
	}

	// Caso 1: LLM corrige factualmente
	goodLLM := &fixedReplyLLM{reply: "Ainda não agendei a reunião porque preciso que você confirme os detalhes."}
	fixed := SelfCorrectVerifiedAnswer(context.Background(), goodLLM, req, nil, verRes, "Pronto, agendei sua reunião.")
	if strings.Contains(strings.ToLower(fixed), "agendei sua reunião") && !strings.Contains(fixed, "não agendei") {
		t.Fatalf("esperava reescrita factual sem falsa confirmação, obteve: %q", fixed)
	}

	// Caso 2: LLM volta a mentir -> cai no fallback seguro determinístico
	lyingLLM := &fixedReplyLLM{reply: "Agendei sua reunião agora mesmo!"}
	safe := SelfCorrectVerifiedAnswer(context.Background(), lyingLLM, req, nil, verRes, "Pronto, agendei sua reunião.")
	if !strings.Contains(safe, "Aviso de verificação") {
		t.Fatalf("esperava fallback determinístico quando LLM persiste em falsa confirmação, obteve: %q", safe)
	}

	// Caso 3: LLM falha -> fallback seguro
	errLLM := &fixedReplyLLM{err: fmt.Errorf("timeout")}
	safe2 := SelfCorrectVerifiedAnswer(context.Background(), errLLM, req, nil, verRes, "Pronto, agendei sua reunião.")
	if !strings.Contains(safe2, "Aviso de verificação") {
		t.Fatalf("esperava fallback determinístico em erro de LLM, obteve: %q", safe2)
	}
}
