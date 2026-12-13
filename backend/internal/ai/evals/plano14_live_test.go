package evals

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/config"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
	"github.com/andrevmp/vito/backend/internal/utilities"
)

func TestPlano14_LiveAgentTools(t *testing.T) {
	if os.Getenv("VITO_PLANO14_LIVE") != "1" {
		ts := utilities.NewDailyUtilitiesToolset(nil, nil, nil, nil)
		res, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "offline-u1"}, "calculate", json.RawMessage(`{"expression":"round(juros_compostos(5000, 0.01, 24))"}`))
		if err != nil || !strings.Contains(res.SummaryForLLM, "6349") {
			t.Fatalf("verificação offline Plano 14 falhou: err=%v res=%+v", err, res)
		}
		t.Logf("Modo offline determinístico OK (%s). Defina VITO_PLANO14_LIVE=1 para executar contra LLM real.", res.SummaryForLLM)
		return
	}

	loadRootEnvIfNeeded()
	cfg := config.Load()

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	var pool []adkengine.ServerPoolEntry
	if cfg.GeminiAPIKey != "" {
		gModel := firstNonEmptyStr(cfg.GeminiFastModel, cfg.GeminiModel, "gemini-2.5-flash")
		if gLLM, err := adkengine.NewGeminiBYOKLLM(ctx, gModel, cfg.GeminiAPIKey); err == nil && gLLM != nil {
			pool = append(pool, adkengine.ServerPoolEntry{
				ProviderKey: "gemini", DisplayName: "Gemini Live", ModelID: gModel, Role: service.ModelRoleFast, Tier: 3, LLM: gLLM,
			})
		}
	}
	if cfg.GroqAPIKey != "" {
		for _, gm := range []string{"openai/gpt-oss-20b", cfg.GroqModel} {
			gm = strings.TrimSpace(gm)
			if gm == "" {
				continue
			}
			pool = append(pool, adkengine.ServerPoolEntry{
				ProviderKey: "groq", DisplayName: "Groq Live (" + gm + ")", ModelID: gm, Role: service.ModelRoleFast, Tier: 2,
				LLM: adkengine.NewOpenAICompatLLM("groq", gm, "https://api.groq.com/openai/v1/chat/completions", cfg.GroqAPIKey, adkengine.WithOpenAISupportsTools(true)),
			})
		}
	}
	if cfg.OpenRouterAPIKey != "" {
		orModel := firstNonEmptyStr(cfg.OpenRouterModel, "nvidia/nemotron-3.5-lightning:free")
		pool = append(pool, adkengine.ServerPoolEntry{
			ProviderKey: "openrouter", DisplayName: "OpenRouter Live", ModelID: orModel, Tier: 2,
			LLM: adkengine.NewOpenAICompatLLM("openrouter", orModel, "https://openrouter.ai/api/v1/chat/completions", cfg.OpenRouterAPIKey, adkengine.WithOpenAISupportsTools(true)),
		})
	}
	if len(pool) == 0 {
		t.Fatalf("nenhuma API key configurada no .env para teste live")
	}

	db, err := database.Open(filepath.Join(t.TempDir(), "plano14_live.db"))
	if err != nil {
		t.Fatalf("sqlite: %v", err)
	}
	defer db.Close()

	_ = repository.NewUserRepository(db).Create(&domain.User{
		ID: "plano14-live-user", Name: "André", Email: "live@vito.ai", PasswordHash: "h",
		CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})

	registry := toolsets.NewToolsetsRegistry()
	registry.Register(utilities.NewDailyUtilitiesToolset(nil, nil, nil, nil))
	registry.Register(toolsets.NewMemoryProfileToolset())
	registry.Register(toolsets.NewSearchToolset(nil))

	facade, err := adkengine.NewADKLoopFacade(adkengine.FacadeConfig{
		ServerPool:       pool,
		Registry:         registry,
		ScopeGuard:       service.NewMemoryScopeGuard(),
		ConfirmationGate: service.NewConfirmationGateService(db),
		ConvRepo:         repository.NewConversationStoreRepository(db),
	})
	if err != nil {
		t.Fatalf("NewADKLoopFacade: %v", err)
	}

	prompts := []struct {
		name         string
		prompt       string
		expectSubstr string
	}{
		{
			name:         "calculadora_ast",
			prompt:       "Use a ferramenta de cálculo para calcular juros compostos de 5000 a 1% ao mês por 24 meses (juros_compostos(5000, 0.01, 24)) e quantos dias há entre 2026-12-13 e 2026-12-31.",
			expectSubstr: "18",
		},
		{
			name:         "clima_open_meteo",
			prompt:       "Qual a previsão do tempo em Curitiba para os próximos 2 dias?",
			expectSubstr: "Curitiba",
		},
		{
			name:         "cambio_frankfurter",
			prompt:       "Converta 100 dólares americanos (USD) para reais (BRL) usando a ferramenta de câmbio.",
			expectSubstr: "BRL",
		},
	}

	onlyCase := strings.TrimSpace(os.Getenv("VITO_PLANO14_LIVE_CASE"))
	for _, tc := range prompts {
		if onlyCase != "" && tc.name != onlyCase {
			continue
		}
		start := time.Now()
		resp, runErr := facade.Run(ctx, domain.UnifiedAssistantRequest{
			UserID:  "plano14-live-user",
			Channel: "app_desktop",
			Message: tc.prompt,
		})
		lat := time.Since(start).Milliseconds()
		if runErr != nil {
			t.Fatalf("[%s] erro na execução live (%dms): %v", tc.name, lat, runErr)
		}
		if resp == nil || strings.TrimSpace(resp.Text) == "" {
			t.Fatalf("[%s] resposta vazia da IA (%dms)", tc.name, lat)
		}

		var called []string
		for _, call := range resp.ToolCalls {
			called = append(called, call.Tool+"."+call.Operation+"("+call.Status+")")
		}
		t.Logf("[%s] modelo=%s | latência=%dms | tools=%v | resposta=%q",
			tc.name, resp.ModelUsed, lat, called, resp.Text)

		if len(called) == 0 {
			t.Errorf("[%s] esperava chamada de tool real, mas nenhuma tool foi registrada em ToolCalls", tc.name)
		}
	}
}

func loadRootEnvIfNeeded() {
	candidates := []string{".env", "../.env", "../../../.env", "../../../../.env"}
	for _, p := range candidates {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		for _, line := range strings.Split(string(data), "\n") {
			trimmed := strings.TrimSpace(line)
			if trimmed == "" || strings.HasPrefix(trimmed, "#") {
				continue
			}
			parts := strings.SplitN(trimmed, "=", 2)
			if len(parts) == 2 {
				k := strings.TrimSpace(parts[0])
				v := strings.Trim(strings.TrimSpace(parts[1]), `"'`)
				if os.Getenv(k) == "" && v != "" {
					_ = os.Setenv(k, v)
				}
			}
		}
		return
	}
}
