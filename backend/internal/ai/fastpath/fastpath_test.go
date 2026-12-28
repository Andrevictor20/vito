package fastpath_test

import (
	"context"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai/fastpath"
	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

type stubFastToolset struct {
	name  domain.ToolsetName
	calls *[]string
}

func (s *stubFastToolset) Name() domain.ToolsetName { return s.name }
func (s *stubFastToolset) Description() string      { return string(s.name) }
func (s *stubFastToolset) IsWriteOperation(op string, _ json.RawMessage) (bool, bool, map[string]any) {
	isWrite := strings.Contains(op, "create") || strings.Contains(op, "complete") || strings.Contains(op, "delete")
	return isWrite, strings.Contains(op, "delete"), nil
}
func (s *stubFastToolset) Execute(_ context.Context, _ *domain.ToolExecutionContext, op string, _ json.RawMessage) (*domain.ToolExecutionResult, error) {
	if s.calls != nil {
		*s.calls = append(*s.calls, string(s.name)+"."+op)
	}
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		SummaryForLLM: "Resultado determinístico de " + op,
		Cards:         []domain.ChatCard{{ID: "card-1", Type: "todo", Title: op}},
	}, nil
}

type blockingScopeGuard struct{}

func (blockingScopeGuard) CanExecute(_ context.Context, _ *domain.ToolExecutionContext, _ string, isWrite bool) (bool, string) {
	if isWrite {
		return false, "exige aprovação HITL"
	}
	return true, ""
}
func (blockingScopeGuard) MarkTainted(_ context.Context, _ string, _ string) {}
func (blockingScopeGuard) IsTainted(_ context.Context, _ string) bool        { return false }

func loadMiniLayaForFastPathTest(t *testing.T) minilaya.DecisionEngine {
	t.Helper()
	binPath := filepath.Join("..", "..", "..", "configs", "models", "vito_minilaya.bin")
	eng, err := minilaya.LoadFromFile(binPath)
	if err != nil {
		t.Fatalf("falha ao carregar vito_minilaya.bin: %v", err)
	}
	return eng
}

func TestMLY05_FastPathZeroLLMAgendaTodosFinanceAndCalc(t *testing.T) {
	eng := loadMiniLayaForFastPathTest(t)
	var calls []string
	reg := toolsets.NewToolsetsRegistry()
	reg.Register(&stubFastToolset{name: domain.ToolsetCalendar, calls: &calls})
	reg.Register(&stubFastToolset{name: domain.ToolsetTaskPending, calls: &calls})
	reg.Register(&stubFastToolset{name: domain.ToolsetFinance, calls: &calls})

	router := fastpath.NewRouter(eng, reg, service.NewMemoryScopeGuard())

	prompts := []string{
		"O que tenho na agenda hoje?",
		"Quais tarefas estão pendentes?",
		"qto gastei no ifood esse mês?",
		"Como estão minhas faturas e cartões?",
		"Quanto dá 18% de 2450?",
	}

	for _, p := range prompts {
		resp, handled := router.TryHandle(context.Background(), domain.UnifiedAssistantRequest{
			UserID:  "u-fp-1",
			Channel: "app_mobile",
			Message: p,
		}, "th-1", "turn-1", time.Now(), nil)
		if !handled || resp == nil {
			t.Fatalf("esperava Fast-Path ativo para %q", p)
		}
		if resp.Telemetry.TokensIn != 0 || resp.Telemetry.TokensOut != 0 {
			t.Errorf("TokensIn/Out devem ser 0 no Fast-Path (%q): %+v", p, resp.Telemetry)
		}
		if resp.Telemetry.LatencyMs >= 30 {
			t.Errorf("latência esperada < 30ms para %q, obteve %dms", p, resp.Telemetry.LatencyMs)
		}
		if resp.ModelUsed != "senso-v4-fastpath" {
			t.Errorf("ModelUsed inesperado: %q", resp.ModelUsed)
		}
	}

	// Escrita bloqueada pelo ScopeGuard nunca burla HITL (deve cair para o ADK)
	guardedRouter := fastpath.NewRouter(eng, reg, blockingScopeGuard{})
	_, handledGuarded := guardedRouter.TryHandle(context.Background(), domain.UnifiedAssistantRequest{
		UserID:  "u-fp-1",
		Channel: "app_mobile",
		Message: "Cria tarefa comprar café em grãos",
	}, "th-1", "turn-2", time.Now(), nil)
	if handledGuarded {
		t.Fatalf("escrita bloqueada pelo ScopeGuard NÃO deve executar no Fast-Path sem HITL")
	}
}

func TestMLY06_HardNegativesAndAmbiguousFallBackToADK(t *testing.T) {
	eng := loadMiniLayaForFastPathTest(t)
	var calls []string
	reg := toolsets.NewToolsetsRegistry()
	reg.Register(&stubFastToolset{name: domain.ToolsetCalendar, calls: &calls})
	reg.Register(&stubFastToolset{name: domain.ToolsetTaskPending, calls: &calls})
	reg.Register(&stubFastToolset{name: domain.ToolsetFinance, calls: &calls})

	router := fastpath.NewRouter(eng, reg, service.NewMemoryScopeGuard())

	mustFallbackToADK := []domain.UnifiedAssistantRequest{
		{UserID: "u1", Channel: "app_mobile", Message: "Não marca reunião amanhã às 10h, só vê se o horário tá livre"},
		{UserID: "u1", Channel: "app_mobile", Message: "Não cria tarefa comprar café agora"},
		{UserID: "u1", Channel: "app_mobile", Message: "Quanto eu poderia economizar se cortasse o ifood pela metade?"},
		{UserID: "u1", Channel: "app_mobile", Message: "Olha meu Safe-to-Spend e me diz se cabe um jantar hoje com base na agenda"},
		{UserID: "u1", Channel: "app_mobile", Message: "O que tenho na agenda hoje?", EffortOverride: "high"},
		{UserID: "u1", Channel: "app_mobile", Message: "Qual desses celulares tem o processador mais forte, com base no Antutu?"},
		{UserID: "u1", Channel: "app_mobile", Message: "Qual deles tem melhor câmera?"},
		{UserID: "u1", Channel: "app_mobile", Message: "Compara esses dois"},
		{UserID: "u1", Channel: "app_mobile", Message: "Quais os principais pontos da reunião?"},
		{UserID: "u1", Channel: "app_mobile", Message: "E os itens de ação dela?"},
		{UserID: "u1", Channel: "app_mobile", Message: "lista meus últimos repositórios ou PRs no GitHub"},
		{UserID: "u1", Channel: "app_mobile", Message: "tenho alguma nota recente no Notion ou tarefa pendente no Linear/Trello?"},
	}

	if !fastpath.HasContextualReference("Quais os principais pontos da reunião?") {
		t.Fatal("esperava HasContextualReference=true para 'Quais os principais pontos da reunião?'")
	}

	for _, req := range mustFallbackToADK {
		resp, handled := router.TryHandle(context.Background(), req, "th-2", "turn-2", time.Now(), nil)
		if handled || resp != nil {
			t.Fatalf("hard negative ou modo high NÃO deveria cair no Fast-Path: %q", req.Message)
		}
	}
	if len(calls) != 0 {
		t.Errorf("nenhuma tool deveria ter sido executada nos hard negatives, obteve %v", calls)
	}
}
