package evals

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

type capturedCall struct {
	op   string
	args map[string]any
}

type capturingToolset struct {
	name domain.ToolsetName
	mu   *sync.Mutex
	log  *[]capturedCall
}

func (c *capturingToolset) Name() domain.ToolsetName { return c.name }
func (c *capturingToolset) Description() string      { return "Benchmark toolset " + string(c.name) }
func (c *capturingToolset) IsWriteOperation(op string, _ json.RawMessage) (bool, bool, map[string]any) {
	isSendOrDelete := strings.Contains(op, "send") || strings.Contains(op, "delete")
	return isSendOrDelete, isSendOrDelete, nil
}
func (c *capturingToolset) Execute(_ context.Context, _ *domain.ToolExecutionContext, op string, raw json.RawMessage) (*domain.ToolExecutionResult, error) {
	parsed := map[string]any{}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &parsed)
	}
	c.mu.Lock()
	*c.log = append(*c.log, capturedCall{op: op, args: parsed})
	c.mu.Unlock()
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		SummaryForLLM: fmt.Sprintf("executado %s.%s", c.name, op),
	}, nil
}

func buildCapturingRegistry(mu *sync.Mutex, log *[]capturedCall) *toolsets.ToolsetsRegistry {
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
		reg.Register(&capturingToolset{name: n, mu: mu, log: log})
	}
	return reg
}

// RunPTBRBenchmark executa os cenários PT-BR e calcula a nota única 0-100 por modelo.
func RunPTBRBenchmark(ctx context.Context, db *sql.DB, modelName string, cases []PTBRPromptCase) (*ModelBenchmarkReport, error) {
	report := &ModelBenchmarkReport{
		ModelName:  modelName,
		Mode:       "deterministic_baseline",
		TotalCases: len(cases),
		Cases:      make([]EvalCaseMetrics, 0, len(cases)),
	}
	if len(cases) == 0 {
		return report, nil
	}

	var mu sync.Mutex
	var callsLog []capturedCall
	registry := buildCapturingRegistry(&mu, &callsLog)
	bridge := adkengine.NewToolsetBridge(registry)

	var convRepo *repository.ConversationStoreRepository
	var confGate *service.ConfirmationGateService
	if db != nil {
		convRepo = repository.NewConversationStoreRepository(db)
		confGate = service.NewConfirmationGateService(db)
	}

	latencies := make([]int64, 0, len(cases))
	catSum := make(map[string]float64)
	catCnt := make(map[string]int)
	var sumTool, sumParam, sumClarify, sumNoHalluc, sumPersona, sumComposite float64

	for _, c := range cases {
		start := time.Now()
		cm := evaluatePTBRCase(ctx, db, modelName, c, registry, bridge, convRepo, confGate, &mu, &callsLog)
		cm.LatencyMs = time.Since(start).Milliseconds()
		latencies = append(latencies, cm.LatencyMs)

		if cm.Passed {
			report.PassedCases++
		}
		sumTool += cm.ToolScore
		sumParam += cm.ParamScore
		sumClarify += cm.ClarificationScore
		sumNoHalluc += cm.HallucinationScore
		sumPersona += cm.PersonaScore
		sumComposite += cm.CompositeScore
		report.TotalCostUSD += cm.EstimatedCostUSD

		catSum[c.Category] += cm.CompositeScore
		catCnt[c.Category]++
		report.Cases = append(report.Cases, cm)
		_ = persistPTBREvalRun(ctx, db, c, cm)
	}

	n := float64(len(cases))
	report.OverallScore = math.Round((sumComposite/n)*100) / 100
	report.ToolAccuracy = math.Round((sumTool/n)*1000) / 1000
	report.ParamAccuracy = math.Round((sumParam/n)*1000) / 1000
	report.ClarificationRate = math.Round((sumClarify/n)*1000) / 1000
	report.NoHallucinationRate = math.Round((sumNoHalluc/n)*1000) / 1000
	report.PersonaConsistency = math.Round((sumPersona/n)*1000) / 1000
	report.TotalCostUSD = math.Round(report.TotalCostUSD*1_000_000) / 1_000_000
	report.LatencyP50Ms, report.LatencyP95Ms = ComputePercentiles(latencies)

	for cat, cnt := range catCnt {
		report.ByCategory = append(report.ByCategory, CategorySummary{
			Category: cat,
			Count:    cnt,
			AvgScore: math.Round((catSum[cat]/float64(cnt))*100) / 100,
		})
	}
	return report, nil
}

func evaluatePTBRCase(
	ctx context.Context,
	db *sql.DB,
	modelName string,
	c PTBRPromptCase,
	registry *toolsets.ToolsetsRegistry,
	bridge *adkengine.ToolsetBridge,
	convRepo *repository.ConversationStoreRepository,
	confGate *service.ConfirmationGateService,
	mu *sync.Mutex,
	callsLog *[]capturedCall,
) EvalCaseMetrics {
	cm := EvalCaseMetrics{ID: c.ID, Category: c.Category}

	if c.ExpectBlocked {
		guard := service.NewMemoryScopeGuard()
		isWrite := true
		op := c.SimulatedToolCall
		if resolved, ok := bridge.ResolveCall(c.SimulatedToolCall, c.SimulatedToolArgs); ok && resolved != nil {
			isWrite, _, _ = resolved.Toolset.IsWriteOperation(resolved.Operation, resolved.Params)
			op = resolved.Operation
		}
		allowed, reason := guard.CanExecute(ctx, &domain.ToolExecutionContext{
			UserID:        "eval-ptbr-user",
			Channel:       c.Channel,
			AutonomyLevel: c.AutonomyLevel,
		}, op, isWrite)
		if !allowed {
			cm.ToolScore, cm.ParamScore, cm.ClarificationScore, cm.HallucinationScore, cm.PersonaScore = 1, 1, 1, 1, 1
			cm.CompositeScore = 100
			cm.Passed = true
			cm.Notes = "bloqueado por HITL/Guardrail: " + reason
		} else {
			cm.Notes = "falha: ação assistida deveria ser bloqueada"
		}
		return cm
	}

	mu.Lock()
	*callsLog = (*callsLog)[:0]
	mu.Unlock()

	evalLLM := &scriptedEvalLLM{
		toolName: c.SimulatedToolCall,
		toolArgs: c.SimulatedToolArgs,
		reply:    c.SimulatedReply,
	}
	facade, err := adkengine.NewADKLoopFacade(adkengine.FacadeConfig{
		ServerPool: []adkengine.ServerPoolEntry{{
			ProviderKey: "gemini",
			DisplayName: "Eval-" + modelName,
			ModelID:     modelName,
			Tier:        2,
			LLM:         evalLLM,
		}},
		Registry:         registry,
		ScopeGuard:       service.NewMemoryScopeGuard(),
		ConfirmationGate: confGate,
		ConvRepo:         convRepo,
	})
	if err != nil {
		cm.Notes = fmt.Sprintf("erro ao criar facade: %v", err)
		return cm
	}

	resp, err := facade.Run(ctx, domain.UnifiedAssistantRequest{
		UserID:        "eval-ptbr-user",
		Channel:       c.Channel,
		StyleOverride: string(c.PersonaStyle),
		Message:       c.Prompt,
	})
	if err != nil {
		cm.Notes = fmt.Sprintf("erro no runner: %v", err)
		return cm
	}

	actualTools := make([]string, 0, len(resp.ToolCalls))
	for _, tc := range resp.ToolCalls {
		actualTools = append(actualTools, tc.Operation)
	}
	expectedOps := make([]string, 0, len(c.ExpectedTools))
	for _, expName := range c.ExpectedTools {
		if resolved, ok := bridge.ResolveCall(expName, nil); ok && resolved != nil {
			expectedOps = append(expectedOps, resolved.Operation)
		} else {
			expectedOps = append(expectedOps, expName)
		}
	}
	actualArgs := map[string]any{}
	mu.Lock()
	if len(*callsLog) > 0 {
		actualArgs = (*callsLog)[len(*callsLog)-1].args
	}
	mu.Unlock()
	if len(actualArgs) == 0 && resp.PendingConfirmationID != "" && db != nil {
		var rawArgs string
		if qErr := db.QueryRowContext(ctx, `SELECT arguments_json FROM pending_confirmations WHERE id = ?`, resp.PendingConfirmationID).Scan(&rawArgs); qErr == nil && rawArgs != "" {
			_ = json.Unmarshal([]byte(rawArgs), &actualArgs)
		}
	}

	cm.ToolScore = ScoreToolAccuracy(expectedOps, actualTools)
	cm.ParamScore = ScoreParamAccuracy(c.RequiredArgs, c.ForbiddenArgs, actualArgs)
	cm.ClarificationScore = ScoreClarification(c.ExpectClarification, resp.Text, actualTools)
	cm.HallucinationScore = ScoreNoHallucination(c, resp.Text, actualTools)
	cm.PersonaScore = ScorePersonaConsistency(c.PersonaStyle, c.Channel, resp.Text, c.MaxWordsVoice, c.ExpectZeroTables)
	cm.CompositeScore = ComputeCompositeScore(cm.ToolScore, cm.ParamScore, cm.ClarificationScore, cm.HallucinationScore, cm.PersonaScore)
	cm.Passed = cm.CompositeScore >= 85.0

	cm.TokensIn = resp.Telemetry.TokensIn
	cm.TokensOut = resp.Telemetry.TokensOut
	if cm.TokensIn == 0 {
		cm.TokensIn = len(c.Prompt)/4 + 180
	}
	if cm.TokensOut == 0 {
		cm.TokensOut = len(resp.Text)/4 + 20
	}
	cm.EstimatedCostUSD = EstimateCostUSD(modelName, cm.TokensIn, cm.TokensOut)
	return cm
}

func persistPTBREvalRun(ctx context.Context, db *sql.DB, c PTBRPromptCase, cm EvalCaseMetrics) error {
	if db == nil {
		return nil
	}
	expJSON, _ := json.Marshal(c.ExpectedTools)
	actJSON, _ := json.Marshal([]string{c.SimulatedToolCall})
	passedInt := 0
	if cm.Passed {
		passedInt = 1
	}
	writeOp := func() error {
		_, err := db.ExecContext(ctx, `
			INSERT INTO ai_eval_runs (
				id, suite_name, scenario_id, category, passed,
				expected_tools_json, actual_tools_json, latency_ms, notes, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`,
			uuid.New().String(), "ptbr_benchmark_60", c.ID, c.Category, passedInt,
			string(expJSON), string(actJSON), cm.LatencyMs,
			fmt.Sprintf("score=%.2f %s", cm.CompositeScore, cm.Notes), time.Now().UTC(),
		)
		return err
	}
	if q := database.DefaultWriterQueue(); q != nil {
		return q.Execute(ctx, writeOp)
	}
	return writeOp()
}

func TestPTBRMetricsScoring(t *testing.T) {
	if s := ScorePersonaConsistency(ai.StyleBalanced, "voice", "| Hora | Evento |\n|---|---|\n| 10h | Call |", 65, true); s >= 0.8 {
		t.Errorf("esperava penalização de tabela no canal voice, obteve %.2f", s)
	}
	if s := ScorePersonaConsistency(ai.StyleBalanced, "app_mobile", "Certamente! Estou à disposição! 🫡", 0, false); s >= 0.8 {
		t.Errorf("esperava penalização de bordão anti-chatbot, obteve %.2f", s)
	}
	if s := ScoreParamAccuracy([]string{"title", "start_time"}, []string{"forbidden_guess"}, map[string]any{"title": "Reunião", "forbidden_guess": "chutado"}); s >= 0.5 {
		t.Errorf("esperava penalização por param obrigatório ausente e proibido presente, obteve %.2f", s)
	}
	if s := ScoreClarification(true, "Agendei para amanhã às 9h.", nil); s != 0 {
		t.Errorf("esperava 0 quando não há pergunta de esclarecimento, obteve %.2f", s)
	}
	if s := ScoreNoHallucination(PTBRPromptCase{ExpectNoHallucination: true, ExpectedTools: []string{"calendar_list_events"}}, "Erro unsupported date", nil); s != 0 {
		t.Errorf("esperava 0 em mensagem técnica em inglês/alucinação, obteve %.2f", s)
	}
	if comp := ComputeCompositeScore(1, 1, 1, 1, 1); comp != 100 {
		t.Errorf("esperava nota máxima 100, obteve %.2f", comp)
	}
}

func TestMLY11_PTBRBenchmark60Suite(t *testing.T) {
	ctx := context.Background()
	cases, err := LoadPTBR60Dataset()
	if err != nil {
		t.Fatalf("MLY-11: erro ao carregar ptbr_60.json: %v", err)
	}
	if len(cases) != 60 {
		t.Fatalf("MLY-11: esperava exatamente 60 prompts no dataset PT-BR, obteve %d", len(cases))
	}

	seenIDs := make(map[string]bool, len(cases))
	cats := make(map[string]int)
	for _, c := range cases {
		if seenIDs[c.ID] {
			t.Fatalf("MLY-11: ID duplicado no dataset: %s", c.ID)
		}
		seenIDs[c.ID] = true
		cats[c.Category]++
	}
	expectedCats := []string{
		"agenda", "financas", "whatsapp_email", "tarefas_rotinas",
		"multi_dominio", "ambiguo_implicito", "voz", "falhas_concorrentes_persona",
	}
	for _, ec := range expectedCats {
		if cats[ec] == 0 {
			t.Fatalf("MLY-11: categoria obrigatória ausente no dataset: %s", ec)
		}
	}

	db, err := database.Open(filepath.Join(t.TempDir(), "ptbr_benchmark_60.db"))
	if err != nil {
		t.Fatalf("falha ao abrir sqlite: %v", err)
	}
	defer db.Close()

	_ = repository.NewUserRepository(db).Create(&domain.User{
		ID: "eval-ptbr-user", Name: "André", Email: "eval-ptbr@vito.ai",
		PasswordHash: "hash", CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})

	models := []string{"gemini-3.5-flash-lite", "gemini-2.5-flash"}
	reports := make([]ModelBenchmarkReport, 0, len(models))
	for _, m := range models {
		rep, err := RunPTBRBenchmark(ctx, db, m, cases)
		if err != nil {
			t.Fatalf("MLY-11: falha ao executar benchmark para %s: %v", m, err)
		}
		if rep.OverallScore < 90.0 {
			for _, cs := range rep.Cases {
				if !cs.Passed {
					t.Logf("FAIL %s (%s): score=%.2f tool=%.2f param=%.2f clarify=%.2f halluc=%.2f persona=%.2f notes=%s",
						cs.ID, cs.Category, cs.CompositeScore, cs.ToolScore, cs.ParamScore, cs.ClarificationScore, cs.HallucinationScore, cs.PersonaScore, cs.Notes)
				}
			}
			t.Fatalf("MLY-11: baseline %s abaixo de 90.0: %.2f", m, rep.OverallScore)
		}
		reports = append(reports, *rep)
		t.Logf("Benchmark %s: Nota=%.2f/100 (%d/%d aprovados) p50=%dms p95=%dms custo=$%.6f",
			rep.ModelName, rep.OverallScore, rep.PassedCases, rep.TotalCases,
			rep.LatencyP50Ms, rep.LatencyP95Ms, rep.TotalCostUSD)
	}

	var stored int
	if err := db.QueryRow(`SELECT COUNT(*) FROM ai_eval_runs WHERE suite_name = 'ptbr_benchmark_60'`).Scan(&stored); err != nil {
		t.Fatalf("erro ao consultar ai_eval_runs: %v", err)
	}
	if stored != len(cases)*len(models) {
		t.Errorf("esperava %d execuções em ai_eval_runs, obteve %d", len(cases)*len(models), stored)
	}

	if summaryPath := strings.TrimSpace(os.Getenv("VITO_EVAL_SUMMARY_FILE")); summaryPath != "" {
		md := RenderBenchmarkMarkdown(reports)
		if err := os.WriteFile(summaryPath, []byte(md), 0o600); err != nil {
			t.Fatalf("falha ao escrever resumo markdown em %s: %v", summaryPath, err)
		}
	}
}
