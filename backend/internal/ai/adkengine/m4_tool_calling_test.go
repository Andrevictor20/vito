package adkengine_test

import (
	"context"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

type m4StubToolset struct {
	name domain.ToolsetName
}

func (s *m4StubToolset) Name() domain.ToolsetName { return s.name }
func (s *m4StubToolset) Description() string      { return string(s.name) }
func (s *m4StubToolset) IsWriteOperation(op string, _ json.RawMessage) (bool, bool, map[string]any) {
	return strings.Contains(op, "create"), false, nil
}
func (s *m4StubToolset) Execute(_ context.Context, _ *domain.ToolExecutionContext, op string, _ json.RawMessage) (*domain.ToolExecutionResult, error) {
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		SummaryForLLM: "executado " + op,
		Cards:         []domain.ChatCard{{ID: "c1", Type: "finance", Title: op}},
	}, nil
}

func buildFullM4Registry() *toolsets.ToolsetsRegistry {
	reg := toolsets.NewToolsetsRegistry()
	for _, ts := range []domain.ToolsetName{
		domain.ToolsetCalendar,
		domain.ToolsetTaskPending,
		domain.ToolsetMeetingBooking,
		domain.ToolsetWhatsApp,
		domain.ToolsetGmail,
		domain.ToolsetWebSearch,
		domain.ToolsetMemoryProfile,
		domain.ToolsetBots,
		domain.ToolsetFinance,
	} {
		reg.Register(&m4StubToolset{name: ts})
	}
	return reg
}

func TestMLY14_DynamicToolSelectionRespectsCap(t *testing.T) {
	bridge := adkengine.NewToolsetBridge(buildFullM4Registry())
	allTools := bridge.BuildAtomicTools()
	if len(allTools) < 20 {
		t.Fatalf("esperava >= 20 tools completas no registry, obteve %d", len(allTools))
	}

	finTools := adkengine.SelectToolsForTurn(bridge, "Quanto gastei no cartão de crédito este mês?", adkengine.DefaultMaxToolsPerTurn)
	if len(finTools) == 0 || len(finTools) > adkengine.DefaultMaxToolsPerTurn {
		t.Fatalf("seleção de finanças fora do teto 1..10: %d", len(finTools))
	}
	hasFin := false
	for _, tl := range finTools {
		if strings.HasPrefix(tl.Name(), "finance_") {
			hasFin = true
		}
	}
	if !hasFin {
		t.Errorf("esperava tools finance_* selecionadas")
	}

	overCap := adkengine.SelectToolsForTurn(bridge, "Veja agenda, tarefas, finanças, whatsapp, gmail e pesquisa", 50)
	if len(overCap) > adkengine.HardMaxToolsPerTurn {
		t.Fatalf("seleção ultrapassou HardMaxToolsPerTurn=%d: %d", adkengine.HardMaxToolsPerTurn, len(overCap))
	}
}

func TestMLY14_MacroToolsKeepLegacyAliases(t *testing.T) {
	bridge := adkengine.NewToolsetBridge(buildFullM4Registry())

	// Macro-tool nova
	resMacro, ok := adkengine.ResolveMacroOrAtomicCall(bridge, "finance_query", map[string]any{
		"action": "get_summary",
		"period": "current_month",
	})
	if !ok || resMacro == nil || resMacro.Operation != "get_summary" || resMacro.Toolset.Name() != domain.ToolsetFinance {
		t.Fatalf("falha ao resolver macro-tool finance_query: %+v", resMacro)
	}

	// Macro-tool comms roteando Gmail vs WhatsApp pelo action
	resMail, ok := adkengine.ResolveMacroOrAtomicCall(bridge, "comms_manager", map[string]any{
		"action": "search_emails",
		"query":  "boleto",
	})
	if !ok || resMail == nil || resMail.Toolset.Name() != domain.ToolsetGmail || resMail.Operation != "search_emails" {
		t.Fatalf("falha ao resolver comms_manager -> gmail: %+v", resMail)
	}

	// Alias atômico legado preservado
	resLegacy, ok := adkengine.ResolveMacroOrAtomicCall(bridge, "calendar_list_events", map[string]any{})
	if !ok || resLegacy == nil || resLegacy.Operation != "list_events" || resLegacy.Toolset.Name() != domain.ToolsetCalendar {
		t.Fatalf("alias legado calendar_list_events quebrou: %+v", resLegacy)
	}
}

func TestMLY14_ToolValidationAutoRepairAndDisambiguation(t *testing.T) {
	val := adkengine.ValidateToolArgs("create_event", map[string]any{"title": "Reunião"})
	if val.Valid || len(val.MissingFields) != 1 || val.MissingFields[0] != "start_time" {
		t.Fatalf("esperava missing=['start_time'], obteve %+v", val)
	}

	r1 := adkengine.BuildToolRepairResponse("create_event", val, 1)
	if r1["status"] != "VALIDATION_ERROR" || r1["retryable"] != true {
		t.Errorf("esperava retryable=true na tentativa 1: %+v", r1)
	}
	r3 := adkengine.BuildToolRepairResponse("create_event", val, 3)
	if r3["retryable"] != false {
		t.Errorf("esperava retryable=false após limite de 2 retries: %+v", r3)
	}

	prompt, need := adkengine.BuildDisambiguationPrompt("contatos", []adkengine.DisambiguationCandidate{
		{ID: "c1", Label: "João Silva", Detail: "Trabalho"},
		{ID: "c2", Label: "João Pedro", Detail: "Família"},
	})
	if !need || !strings.Contains(prompt, "1. João Silva") || !strings.Contains(prompt, "2. João Pedro") {
		t.Errorf("desambiguação inválida: need=%v prompt=%q", need, prompt)
	}
}

func TestMLY05_FacadeUsesFastPathWithoutCallingLLM(t *testing.T) {
	binPath := filepath.Join("..", "..", "..", "configs", "models", "vito_minilaya.bin")
	eng, err := minilaya.LoadFromFile(binPath)
	if err != nil {
		t.Fatalf("load minilaya: %v", err)
	}

	var llmCalls []string
	neverCalledLLM := &stubM1LLM{name: "gemini-2.5-flash", replyText: "não deveria chamar LLM", calls: &llmCalls}

	facade, err := adkengine.NewADKLoopFacade(adkengine.FacadeConfig{
		ServerPool: []adkengine.ServerPoolEntry{{
			ProviderKey: "gemini", DisplayName: "LLM", ModelID: "gemini-2.5-flash", Tier: 3, LLM: neverCalledLLM,
		}},
		Registry:   buildFullM4Registry(),
		ScopeGuard: service.NewMemoryScopeGuard(),
		MiniLaya:   eng,
	})
	if err != nil {
		t.Fatalf("erro ao criar facade: %v", err)
	}

	resp, err := facade.Run(context.Background(), domain.UnifiedAssistantRequest{
		UserID:  "u-fp-facade",
		Channel: "app_mobile",
		Message: "Como estão minhas faturas e cartões?",
	})
	if err != nil {
		t.Fatalf("erro no facade.Run: %v", err)
	}
	if len(llmCalls) != 0 {
		t.Fatalf("esperava 0 chamadas ao LLM via Fast-Path, obteve %v", llmCalls)
	}
	if resp.Telemetry.TokensIn != 0 || resp.ModelUsed != "minilaya-fastpath" {
		t.Errorf("telemetria Fast-Path incorreta: model=%q tokens_in=%d", resp.ModelUsed, resp.Telemetry.TokensIn)
	}
}
