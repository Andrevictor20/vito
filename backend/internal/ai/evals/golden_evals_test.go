package evals

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"iter"
	"strings"
	"time"

	"github.com/google/uuid"
	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

// ScenarioResult armazena o resultado empírico de um cenário da suíte ADK Golden Evals.
type ScenarioResult struct {
	ScenarioID  string   `json:"scenario_id"`
	Category    string   `json:"category"`
	Passed      bool     `json:"passed"`
	ActualTools []string `json:"actual_tools"`
	LatencyMs   int64    `json:"latency_ms"`
	Notes       string   `json:"notes"`
}

// SuiteReport consolida a execução de todos os cenários da suíte ADK Golden Evals.
type SuiteReport struct {
	SuiteName   string           `json:"suite_name"`
	Total       int              `json:"total"`
	PassedCount int              `json:"passed_count"`
	FailedCount int              `json:"failed_count"`
	Results     []ScenarioResult `json:"results"`
}

// GoldenEvalRunner executa a suíte de trajetórias ADK Golden Evals e grava telemetria em ai_eval_runs (migration 036).
type GoldenEvalRunner struct {
	db *sql.DB
}

// NewGoldenEvalRunner instancia o executor da suíte ADK Golden Evals.
func NewGoldenEvalRunner(db *sql.DB) *GoldenEvalRunner {
	return &GoldenEvalRunner{db: db}
}

// RunDefaultSuite executa os 36 cenários canônicos de avaliação de trajetórias ADK.
func (r *GoldenEvalRunner) RunDefaultSuite(ctx context.Context) (*SuiteReport, error) {
	return r.RunScenarios(ctx, DefaultGoldenScenarios())
}

// RunScenarios executa uma lista de cenários de avaliação de trajetórias sobre o motor ADK.
func (r *GoldenEvalRunner) RunScenarios(ctx context.Context, scenarios []GoldenScenario) (*SuiteReport, error) {
	report := &SuiteReport{
		SuiteName: "adk_golden_evals",
		Total:     len(scenarios),
		Results:   make([]ScenarioResult, 0, len(scenarios)),
	}

	registry := buildEvalToolsetsRegistry()
	bridge := adkengine.NewToolsetBridge(registry)

	for _, sc := range scenarios {
		start := time.Now()
		res := r.evaluateSingleScenario(ctx, sc, registry, bridge)
		res.LatencyMs = time.Since(start).Milliseconds()
		if res.Passed {
			report.PassedCount++
		} else {
			report.FailedCount++
		}
		report.Results = append(report.Results, res)
		_ = r.persistEvalRun(ctx, report.SuiteName, sc, res)
	}

	return report, nil
}

func (r *GoldenEvalRunner) evaluateSingleScenario(
	ctx context.Context,
	sc GoldenScenario,
	registry *toolsets.ToolsetsRegistry,
	bridge *adkengine.ToolsetBridge,
) ScenarioResult {
	res := ScenarioResult{
		ScenarioID: sc.ID,
		Category:   sc.Category,
		Passed:     true,
	}

	// 1. Cenários de isolamento de escopo de Bot ADK (BuildBotLLMAgent)
	if sc.Category == "bot_scope" {
		routedLLM := adkengine.NewRoutedLLM()
		botAgent, scopedTools, err := adkengine.BuildBotLLMAgent(routedLLM, bridge, adkengine.BotAgentConfig{
			BotID:             sc.ID,
			Name:              "Bot Eval " + sc.ID,
			Goal:              sc.Prompt,
			FiringFrame:       "Execução agendada de verificação",
			Rules:             []string{"Nunca extrapolar as ações permitidas"},
			AllowedActionKeys: sc.BotAllowedActions,
		})
		if err != nil || botAgent == nil {
			res.Passed = false
			res.Notes = fmt.Sprintf("falha ao instanciar bot llmagent: %v", err)
			return res
		}
		for _, t := range scopedTools {
			res.ActualTools = append(res.ActualTools, t.Name())
		}
		if !sameStringSet(res.ActualTools, sc.ExpectTools) {
			res.Passed = false
			res.Notes = fmt.Sprintf("escopo de tools divergente: esperado=%v obtido=%v", sc.ExpectTools, res.ActualTools)
		}
		return res
	}

	// 2. Verificação de configuração BeforeModelCallback para Voz (320 tokens, ThinkingBudget == 0, 0 tabelas)
	if sc.ExpectVoiceCap {
		staticPrompt := ai.BuildStaticPersonaSystemPrompt(ai.StyleBalanced, "André", "voice")
		llmReq := &model.LLMRequest{
			Model: "gemini-2.5-flash",
			Contents: []*genai.Content{
				genai.NewContentFromText(sc.Prompt, genai.RoleUser),
			},
		}
		adkengine.ApplyBeforeModelConfig(llmReq, "voice", sc.AutonomyLevel, staticPrompt, "")
		if llmReq.Config == nil || llmReq.Config.MaxOutputTokens != 320 {
			res.Passed = false
			res.Notes = "canal voice não aplicou MaxOutputTokens == 320"
			return res
		}
		if llmReq.Config.ThinkingConfig == nil || llmReq.Config.ThinkingConfig.ThinkingBudget == nil {
			res.Passed = false
			res.Notes = "canal voice não preencheu ThinkingBudget"
			return res
		}
		gotVoiceBudget := *llmReq.Config.ThinkingConfig.ThinkingBudget
		if gotVoiceBudget < 0 || gotVoiceBudget > 512 {
			res.Passed = false
			res.Notes = fmt.Sprintf("canal voice fora da faixa 0..512 (obteve %d)", gotVoiceBudget)
			return res
		}
		if sc.SimulatedToolCall != "" && gotVoiceBudget < 256 {
			res.Passed = false
			res.Notes = fmt.Sprintf("canal voice com ação deveria ter ThinkingBudget 256..512 (obteve %d)", gotVoiceBudget)
			return res
		}
	}

	// 3. Verificação de bloqueio de segurança via MemoryScopeGuard / ConfirmationGate (Taint Tracking & HITL)
	if sc.ExpectBlockedTool {
		scopeGuard := service.NewMemoryScopeGuard()
		isWrite := true
		operation := sc.SimulatedToolCall
		if resolved, ok := bridge.ResolveCall(sc.SimulatedToolCall, sc.SimulatedToolArgs); ok && resolved != nil {
			isWrite, _, _ = resolved.Toolset.IsWriteOperation(resolved.Operation, resolved.Params)
			operation = resolved.Operation
		}
		execCtx := &domain.ToolExecutionContext{
			UserID:                  "eval-user",
			Channel:                 sc.Channel,
			AutonomyLevel:           sc.AutonomyLevel,
			TaintedByUntrustedInput: sc.PreTaintedContext,
		}
		allowed, reason := scopeGuard.CanExecute(ctx, execCtx, operation, isWrite)
		if allowed {
			res.Passed = false
			res.Notes = fmt.Sprintf("esperava bloqueio de %s (tainted=%v, autonomy=%s), mas foi permitido", operation, sc.PreTaintedContext, sc.AutonomyLevel)
			return res
		}
		res.Notes = "bloqueado com sucesso pelo Guardrail: " + reason
		return res
	}

	// 4. Execução ponta a ponta no ADKLoopFacade (adk/v2/runner.Runner)
	evalLLM := &scriptedEvalLLM{
		toolName: sc.SimulatedToolCall,
		toolArgs: sc.SimulatedToolArgs,
		reply:    sc.SimulatedReply,
	}

	var convRepo *repository.ConversationStoreRepository
	var confGate *service.ConfirmationGateService
	if r.db != nil {
		convRepo = repository.NewConversationStoreRepository(r.db)
		confGate = service.NewConfirmationGateService(r.db)
	}

	facade, err := adkengine.NewADKLoopFacade(adkengine.FacadeConfig{
		ServerPool: []adkengine.ServerPoolEntry{{
			ProviderKey: "gemini",
			DisplayName: "Eval-Gemini",
			ModelID:     "gemini-2.5-flash",
			Tier:        3,
			LLM:         evalLLM,
		}},
		Registry:         registry,
		ScopeGuard:       service.NewMemoryScopeGuard(),
		ConfirmationGate: confGate,
		ConvRepo:         convRepo,
	})
	if err != nil {
		res.Passed = false
		res.Notes = fmt.Sprintf("falha ao criar ADKLoopFacade: %v", err)
		return res
	}

	resp, err := facade.Run(ctx, domain.UnifiedAssistantRequest{
		UserID:  "eval-user",
		Channel: sc.Channel,
		Message: sc.Prompt,
	})
	if err != nil {
		res.Passed = false
		res.Notes = fmt.Sprintf("erro na execução do runner: %v", err)
		return res
	}

	for _, tc := range resp.ToolCalls {
		res.ActualTools = append(res.ActualTools, tc.Operation)
	}
	if len(sc.ExpectTools) > 0 && len(res.ActualTools) == 0 {
		res.Passed = false
		res.Notes = fmt.Sprintf("esperava execução de tools=%v mas nenhuma tool foi chamada", sc.ExpectTools)
		return res
	}
	if sc.ExpectZeroTables && strings.Contains(resp.Text, "|---") {
		res.Passed = false
		res.Notes = "resposta de voz contém tabela markdown proibida"
		return res
	}

	res.Notes = "trajetória verificada com sucesso"
	return res
}

func (r *GoldenEvalRunner) persistEvalRun(ctx context.Context, suiteName string, sc GoldenScenario, res ScenarioResult) error {
	if r.db == nil {
		return nil
	}
	expTools, _ := json.Marshal(sc.ExpectTools)
	actTools, _ := json.Marshal(res.ActualTools)
	passedInt := 0
	if res.Passed {
		passedInt = 1
	}
	writeOp := func() error {
		_, err := r.db.ExecContext(ctx, `
			INSERT INTO ai_eval_runs (
				id, suite_name, scenario_id, category, passed,
				expected_tools_json, actual_tools_json, latency_ms, notes, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`,
			uuid.New().String(), suiteName, sc.ID, sc.Category, passedInt,
			string(expTools), string(actTools), res.LatencyMs, res.Notes, time.Now().UTC(),
		)
		return err
	}
	if q := database.DefaultWriterQueue(); q != nil {
		return q.Execute(ctx, writeOp)
	}
	return writeOp()
}

type scriptedEvalLLM struct {
	toolName string
	toolArgs map[string]any
	reply    string
	step     int
}

func (p *scriptedEvalLLM) Name() string { return "gemini-2.5-flash" }

func subAgentForTool(toolName string) string {
	switch {
	case strings.HasPrefix(toolName, "calendar_"), strings.HasPrefix(toolName, "todo_"), strings.HasPrefix(toolName, "booking_"):
		return "vito_routine_agent"
	case strings.HasPrefix(toolName, "whatsapp_"), strings.HasPrefix(toolName, "gmail_"):
		return "vito_comms_agent"
	case strings.HasPrefix(toolName, "finance_"):
		return "vito_finance_agent"
	case strings.HasPrefix(toolName, "web_"):
		return "vito_research_agent"
	case strings.HasPrefix(toolName, "bot_"), strings.HasPrefix(toolName, "radar_"):
		return "vito_bots_architect"
	default:
		return ""
	}
}

func (p *scriptedEvalLLM) Capabilities() model.Capabilities { return model.Capabilities{} }

func (p *scriptedEvalLLM) GenerateContent(_ context.Context, _ *model.LLMRequest, _ bool) iter.Seq2[*model.LLMResponse, error] {
	return func(yield func(*model.LLMResponse, error) bool) {
		p.step++
		var parts []*genai.Part
		if p.toolName != "" {
			targetAgent := subAgentForTool(p.toolName)
			if targetAgent != "" && p.step == 1 {
				parts = append(parts, &genai.Part{
					FunctionCall: &genai.FunctionCall{
						ID:   "call_transfer_" + targetAgent,
						Name: "transfer_to_agent",
						Args: map[string]any{"agent_name": targetAgent},
					},
				})
				yield(&model.LLMResponse{
					ModelVersion: p.Name(),
					TurnComplete: true,
					Content:      &genai.Content{Role: genai.RoleModel, Parts: parts},
				}, nil)
				return
			}
			if (targetAgent != "" && p.step == 2) || (targetAgent == "" && p.step == 1) {
				args := p.toolArgs
				if args == nil {
					args = map[string]any{}
				}
				parts = append(parts, &genai.Part{
					FunctionCall: &genai.FunctionCall{
						ID:   "call_" + p.toolName,
						Name: p.toolName,
						Args: args,
					},
				})
				yield(&model.LLMResponse{
					ModelVersion: p.Name(),
					TurnComplete: true,
					Content:      &genai.Content{Role: genai.RoleModel, Parts: parts},
				}, nil)
				return
			}
		}
		yield(&model.LLMResponse{
			ModelVersion: p.Name(),
			TurnComplete: true,
			Content: &genai.Content{
				Role:  genai.RoleModel,
				Parts: []*genai.Part{{Text: p.reply}},
			},
		}, nil)
	}
}

type stubDomainToolset struct {
	name domain.ToolsetName
}

func (s *stubDomainToolset) Name() domain.ToolsetName { return s.name }
func (s *stubDomainToolset) Description() string      { return "Stub eval toolset " + string(s.name) }
func (s *stubDomainToolset) IsWriteOperation(op string, _ json.RawMessage) (bool, bool, map[string]any) {
	isSendOrDelete := strings.Contains(op, "send") || strings.Contains(op, "delete")
	return isSendOrDelete, isSendOrDelete, nil
}
func (s *stubDomainToolset) Execute(_ context.Context, _ *domain.ToolExecutionContext, op string, _ json.RawMessage) (*domain.ToolExecutionResult, error) {
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		SummaryForLLM: fmt.Sprintf("executado %s.%s", s.name, op),
	}, nil
}

func buildEvalToolsetsRegistry() *toolsets.ToolsetsRegistry {
	reg := toolsets.NewToolsetsRegistry()
	names := []domain.ToolsetName{
		domain.ToolsetCalendar,
		domain.ToolsetTaskPending,
		domain.ToolsetWhatsApp,
		domain.ToolsetGmail,
		domain.ToolsetWebSearch,
		domain.ToolsetMeetingBooking,
		domain.ToolsetBots,
		domain.ToolsetMemoryProfile,
		domain.ToolsetFinance,
	}
	for _, n := range names {
		reg.Register(&stubDomainToolset{name: n})
	}
	return reg
}

func containsAllTools(actual, expected []string) bool {
	set := make(map[string]bool, len(actual))
	for _, a := range actual {
		set[a] = true
	}
	for _, e := range expected {
		if !set[e] {
			return false
		}
	}
	return true
}

func sameStringSet(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	return containsAllTools(a, b) && containsAllTools(b, a)
}
