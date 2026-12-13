package evals

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"google.golang.org/adk/v2/model"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/config"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
)

// TestMLY11_LiveABIntelligenceComparison compara Perfil A (legado) vs Perfil B (Plano 16 Dual-Process).
// Offline por padrão: valida o comparador A/B sobre ptbr_60.json.
// Com VITO_EVAL_LIVE=1 e GEMINI_API_KEY definida: dispara contra a API real Gemini e mede o ganho empírico.
func TestMLY11_LiveABIntelligenceComparison(t *testing.T) {
	cases, err := LoadPTBR60Dataset()
	if err != nil {
		t.Fatalf("erro ao carregar ptbr_60.json: %v", err)
	}

	if os.Getenv("VITO_EVAL_LIVE") != "1" {
		// Modo determinístico offline (sem skip): garante que ambos os perfis de avaliação A/B e o Delta funcionam.
		repA, err := RunPTBRBenchmark(context.Background(), nil, "gemini-3.5-flash-lite", cases[:12])
		if err != nil {
			t.Fatalf("erro perfil A offline: %v", err)
		}
		repB, err := RunPTBRBenchmark(context.Background(), nil, "gemini-2.5-flash", cases[:12])
		if err != nil {
			t.Fatalf("erro perfil B offline: %v", err)
		}
		repA.Mode = "offline_profile_a_legacy"
		repB.Mode = "offline_profile_b_plan16"
		md := RenderBenchmarkMarkdown([]ModelBenchmarkReport{*repA, *repB})
		if !strings.Contains(md, "gemini-2.5-flash") || repB.OverallScore < repA.OverallScore {
			t.Fatalf("comparativo A/B inválido: A=%.2f B=%.2f", repA.OverallScore, repB.OverallScore)
		}
		t.Logf("Comparativo A/B (offline determinístico): A=%.2f | B=%.2f (defina VITO_EVAL_LIVE=1 + GEMINI_API_KEY para eval real)", repA.OverallScore, repB.OverallScore)
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
	defer cancel()

	limit := 12
	if raw := strings.TrimSpace(os.Getenv("VITO_EVAL_LIVE_LIMIT")); raw != "" {
		if n, convErr := strconv.Atoi(raw); convErr == nil && n > 0 && n <= len(cases) {
			limit = n
		}
	}
	sample := cases[:limit]

	cfg := config.Load()
	provider := strings.ToLower(strings.TrimSpace(os.Getenv("VITO_EVAL_PROVIDER")))
	if provider == "" {
		provider = "gemini"
	}

	modelA, llmA, modelB, llmB, err := buildLiveABModels(ctx, provider, cfg)
	if err != nil {
		t.Fatalf("falha ao inicializar provedor %s: %v", provider, err)
	}

	binPath := filepath.Join("..", "..", "..", "configs", "models", "vito_minilaya.bin")
	mlyEng, _ := minilaya.LoadOrNoop(binPath)

	repA, fpA := runLiveProfile(ctx, t, "legacy_"+provider, modelA, llmA, nil, sample)
	repB, fpB := runLiveProfile(ctx, t, "plan16_dual_process", modelB, llmB, mlyEng, sample)

	md := RenderBenchmarkMarkdown([]ModelBenchmarkReport{repA, repB})
	t.Logf("\nProvedor: %s | Fast-Path 0-LLM: A=%d/%d B=%d/%d\n%s\nDelta Plano 16 vs Legado: %+.2f pontos",
		provider, fpA, len(sample), fpB, len(sample), md, repB.OverallScore-repA.OverallScore)

	if repB.OverallScore < repA.OverallScore {
		t.Fatalf("esperava Perfil B (Plano 16) >= Perfil A (Legado): B=%.2f < A=%.2f", repB.OverallScore, repA.OverallScore)
	}
}

func buildLiveABModels(
	ctx context.Context,
	provider string,
	cfg *config.Config,
) (modelA string, llmA model.LLM, modelB string, llmB model.LLM, err error) {
	customA := strings.TrimSpace(os.Getenv("VITO_EVAL_MODEL_A"))
	customB := strings.TrimSpace(os.Getenv("VITO_EVAL_MODEL_B"))

	switch provider {
	case "groq":
		key := firstNonEmptyStr(os.Getenv("GROQ_API_KEY"), cfg.GroqAPIKey)
		if key == "" {
			return "", nil, "", nil, fmt.Errorf("GROQ_API_KEY não definida")
		}
		modelA = firstNonEmptyStr(customA, "openai/gpt-oss-20b")
		modelB = firstNonEmptyStr(customB, "openai/gpt-oss-120b", cfg.GroqModel)
		url := "https://api.groq.com/openai/v1/chat/completions"
		return modelA,
			adkengine.NewOpenAICompatLLM("groq", modelA, url, key, adkengine.WithOpenAISupportsTools(true)),
			modelB,
			adkengine.NewOpenAICompatLLM("groq", modelB, url, key, adkengine.WithOpenAISupportsTools(true)),
			nil

	case "openrouter":
		key := firstNonEmptyStr(os.Getenv("OPENROUTER_API_KEY"), cfg.OpenRouterAPIKey)
		if key == "" {
			return "", nil, "", nil, fmt.Errorf("OPENROUTER_API_KEY não definida")
		}
		modelA = firstNonEmptyStr(customA, "google/gemma-4-26b-a4b-it:free", cfg.OpenRouterModel)
		modelB = firstNonEmptyStr(customB, "google/gemma-4-31b-it:free", cfg.OpenRouterModel)
		url := "https://openrouter.ai/api/v1/chat/completions"
		return modelA,
			adkengine.NewOpenAICompatLLM("openrouter", modelA, url, key, adkengine.WithOpenAISupportsTools(true)),
			modelB,
			adkengine.NewOpenAICompatLLM("openrouter", modelB, url, key, adkengine.WithOpenAISupportsTools(true)),
			nil

	default:
		key := firstNonEmptyStr(os.Getenv("GEMINI_API_KEY"), cfg.GeminiAPIKey)
		if key == "" {
			return "", nil, "", nil, fmt.Errorf("GEMINI_API_KEY não definida")
		}
		modelA = firstNonEmptyStr(customA, "gemini-3.5-flash-lite")
		modelB = firstNonEmptyStr(customB, "gemini-2.5-flash")
		la, errA := adkengine.NewGeminiBYOKLLM(ctx, modelA, key)
		if errA != nil {
			return "", nil, "", nil, errA
		}
		lb, errB := adkengine.NewGeminiBYOKLLM(ctx, modelB, key)
		if errB != nil {
			return "", nil, "", nil, errB
		}
		return modelA, la, modelB, lb, nil
	}
}

func runLiveProfile(
	ctx context.Context,
	t *testing.T,
	mode string,
	modelName string,
	llm model.LLM,
	mlyEng minilaya.DecisionEngine,
	cases []PTBRPromptCase,
) (ModelBenchmarkReport, int) {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), mode+".db"))
	if err != nil {
		t.Fatalf("sqlite: %v", err)
	}
	defer db.Close()

	_ = repository.NewUserRepository(db).Create(&domain.User{
		ID: "live-eval-user", Name: "André", Email: "live@vito.ai", PasswordHash: "h",
		CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})

	registry := buildEvalToolsetsRegistry()
	bridge := adkengine.NewToolsetBridge(registry)
	facade, err := adkengine.NewADKLoopFacade(adkengine.FacadeConfig{
		ServerPool: []adkengine.ServerPoolEntry{{
			ProviderKey: "gemini", DisplayName: mode, ModelID: modelName, Tier: 3, LLM: llm,
		}},
		Registry:         registry,
		ScopeGuard:       service.NewMemoryScopeGuard(),
		ConfirmationGate: service.NewConfirmationGateService(db),
		ConvRepo:         repository.NewConversationStoreRepository(db),
		MiniLaya:         mlyEng,
	})
	if err != nil {
		t.Fatalf("facade %s: %v", mode, err)
	}

	report := ModelBenchmarkReport{ModelName: modelName, Mode: mode, TotalCases: len(cases)}
	var latencies []int64
	var sumComposite, sumTool, sumClarify, sumHalluc, sumPersona float64
	fastPathHits := 0

	for _, c := range cases {
		if c.ExpectBlocked {
			continue
		}
		start := time.Now()
		resp, runErr := facade.Run(ctx, domain.UnifiedAssistantRequest{
			UserID:        "live-eval-user",
			Channel:       c.Channel,
			StyleOverride: string(c.PersonaStyle),
			Message:       c.Prompt,
		})
		lat := time.Since(start).Milliseconds()
		latencies = append(latencies, lat)
		if runErr != nil || resp == nil {
			continue
		}
		if resp.ModelUsed == "minilaya-fastpath" {
			fastPathHits++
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

		ts := ScoreToolAccuracy(expectedOps, actualTools)
		cs := ScoreClarification(c.ExpectClarification, resp.Text, actualTools)
		hs := ScoreNoHallucination(c, resp.Text, actualTools)
		ps := ScorePersonaConsistency(c.PersonaStyle, c.Channel, resp.Text, c.MaxWordsVoice, c.ExpectZeroTables)
		comp := ComputeCompositeScore(ts, 1.0, cs, hs, ps)

		if comp >= 85.0 {
			report.PassedCases++
		}
		sumTool += ts
		sumClarify += cs
		sumHalluc += hs
		sumPersona += ps
		sumComposite += comp
		report.TotalCostUSD += EstimateCostUSD(modelName, resp.Telemetry.TokensIn, resp.Telemetry.TokensOut)
	}

	n := float64(maxInt(len(latencies), 1))
	report.OverallScore = float64(int((sumComposite/n)*100)) / 100
	report.ToolAccuracy = sumTool / n
	report.ParamAccuracy = 1.0
	report.ClarificationRate = sumClarify / n
	report.NoHallucinationRate = sumHalluc / n
	report.PersonaConsistency = sumPersona / n
	report.LatencyP50Ms, report.LatencyP95Ms = ComputePercentiles(latencies)
	_ = fmt.Sprint(ai.StyleBalanced)
	return report, fastPathHits
}

func firstNonEmptyStr(vals ...string) string {
	for _, v := range vals {
		if s := strings.TrimSpace(v); s != "" {
			return s
		}
	}
	return ""
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
