package bootstrap

import (
	"context"
	"log"
	"strings"

	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/platform/config"
	"github.com/andrevmp/vito/backend/internal/service"
)

// buildADKServerPool monta o pool de modelos ADK v2 do servidor (fast + reasoning + Groq + OpenRouter + FreeAI).
func buildADKServerPool(cfg *config.Config) []adkengine.ServerPoolEntry {
	gw := strings.TrimRight(strings.TrimSpace(cfg.CloudflareAIGatewayURL), "/")
	gwToken := strings.TrimSpace(cfg.CloudflareAIGatewayToken)
	if gw != "" {
		log.Printf("🌐 [ADK Server Pool] Cloudflare AI Gateway ativo (%s, auth=%v)", gw, gwToken != "")
	}
	var serverPool []adkengine.ServerPoolEntry
	if cfg.GeminiAPIKey != "" {
		fastModel := cfg.GeminiFastModel
		if fastModel == "" {
			fastModel = cfg.GeminiModel
		}
		if fastModel == "" {
			fastModel = "gemini-3.5-flash-lite"
		}
		if gLLM, gErr := adkengine.NewGeminiBYOKLLM(context.Background(), fastModel, cfg.GeminiAPIKey); gErr == nil && gLLM != nil {
			serverPool = append(serverPool, adkengine.ServerPoolEntry{
				ProviderKey: "gemini",
				DisplayName: "Gemini Fast",
				ModelID:     fastModel,
				Role:        service.ModelRoleFast,
				Tier:        2,
				LLM:         gLLM,
			})
			log.Printf("🤖 [ADK Server Pool] Provedor Gemini fast registrado (%s, Tier 2)", fastModel)
		} else if gErr != nil {
			log.Printf("⚠️ [ADK Server Pool] Falha ao inicializar Gemini fast: %v", gErr)
		}

		reasoningModel := cfg.GeminiReasoningModel
		if reasoningModel != "" && reasoningModel != fastModel {
			if rLLM, rErr := adkengine.NewGeminiBYOKLLM(context.Background(), reasoningModel, cfg.GeminiAPIKey); rErr == nil && rLLM != nil {
				serverPool = append(serverPool, adkengine.ServerPoolEntry{
					ProviderKey: "gemini_reasoning",
					DisplayName: "Gemini Reasoning",
					ModelID:     reasoningModel,
					Role:        service.ModelRoleReasoning,
					Tier:        4,
					LLM:         rLLM,
				})
				log.Printf("🤖 [ADK Server Pool] Provedor Gemini reasoning registrado (%s, Tier 4)", reasoningModel)
			} else if rErr != nil {
				log.Printf("⚠️ [ADK Server Pool] Falha ao inicializar Gemini reasoning: %v", rErr)
			}
		}
	}

	if cfg.GroqAPIKey != "" {
		groqModel := cfg.GroqModel
		if groqModel == "" {
			groqModel = "llama-3.3-70b-versatile"
		}
		groqURL := "https://api.groq.com/openai/v1/chat/completions"
		if gw != "" {
			groqURL = gw + "/groq/openai/v1/chat/completions"
		}
		groqOpts := []adkengine.OpenAICompatOption{
			adkengine.WithOpenAISupportsReasoning(false),
			adkengine.WithOpenAISupportsTools(true),
		}
		if gw != "" && gwToken != "" {
			groqOpts = append(groqOpts, adkengine.WithOpenAIHeaders(map[string]string{
				"cf-aig-authorization": "Bearer " + gwToken,
			}))
		}
		groqLLM := adkengine.NewOpenAICompatLLM("groq", groqModel, groqURL, cfg.GroqAPIKey, groqOpts...)
		serverPool = append(serverPool, adkengine.ServerPoolEntry{
			ProviderKey: "groq",
			DisplayName: "Groq",
			ModelID:     groqModel,
			Role:        service.ModelRoleFast,
			Tier:        2,
			LLM:         groqLLM,
		})
		log.Printf("⚡ [ADK Server Pool] Provedor Groq ADK registrado (%s, Tier 2)", groqModel)
	}

	if cfg.OpenRouterAPIKey != "" {
		openRouterModel := cfg.OpenRouterModel
		if openRouterModel == "" {
			openRouterModel = "meta-llama/llama-3.3-70b-instruct:free"
		}
		orURL := "https://openrouter.ai/api/v1/chat/completions"
		if gw != "" {
			orURL = gw + "/openrouter/api/v1/chat/completions"
		}
		orHeaders := map[string]string{
			"HTTP-Referer": "https://vito.app",
			"X-Title":      "Vito Assistant",
		}
		if gw != "" && gwToken != "" {
			orHeaders["cf-aig-authorization"] = "Bearer " + gwToken
		}
		orLLM := adkengine.NewOpenAICompatLLM(
			"openrouter",
			openRouterModel,
			orURL,
			cfg.OpenRouterAPIKey,
			adkengine.WithOpenAISupportsReasoning(true),
			adkengine.WithOpenAISupportsTools(true),
			adkengine.WithOpenAIHeaders(orHeaders),
		)
		serverPool = append(serverPool, adkengine.ServerPoolEntry{
			ProviderKey: "openrouter",
			DisplayName: "OpenRouter",
			ModelID:     openRouterModel,
			Tier:        3,
			LLM:         orLLM,
		})
		log.Printf("🤖 [ADK Server Pool] Provedor OpenRouter ADK registrado (%s, Tier 3)", openRouterModel)
	}

	if cfg.MistralAPIKey != "" {
		mistralModel := cfg.MistralModel
		if mistralModel == "" {
			mistralModel = "ministral-8b-latest"
		}
		mistralLLM := adkengine.NewOpenAICompatLLM(
			"mistral",
			mistralModel,
			"https://api.mistral.ai/v1",
			cfg.MistralAPIKey,
			adkengine.WithOpenAISupportsReasoning(false),
			adkengine.WithOpenAISupportsTools(true),
		)
		serverPool = append(serverPool, adkengine.ServerPoolEntry{
			ProviderKey: "mistral",
			DisplayName: "Mistral",
			ModelID:     mistralModel,
			Role:        service.ModelRoleFast,
			Tier:        2,
			LLM:         mistralLLM,
		})
		log.Printf("🌀 [ADK Server Pool] Provedor Mistral ADK registrado (%s, Tier 2)", mistralModel)
	}

	if cfg.FreeAIAPIKey != "" {
		freeAIModel := cfg.FreeAIModel
		if freeAIModel == "" {
			freeAIModel = "auto/chat:free"
		}
		freeAILLM := adkengine.NewOpenAICompatLLM(
			"freeai",
			freeAIModel,
			"https://www.freeai.com/api/v1/chat/completions",
			cfg.FreeAIAPIKey,
			adkengine.WithOpenAISupportsReasoning(false),
			adkengine.WithOpenAISupportsTools(true),
		)
		serverPool = append(serverPool, adkengine.ServerPoolEntry{
			ProviderKey: "freeai",
			DisplayName: "FreeAI",
			ModelID:     freeAIModel,
			Tier:        1,
			LLM:         freeAILLM,
		})
		log.Printf("🆓 [ADK Server Pool] Provedor FreeAI ADK registrado (%s, Tier 1 fallback)", freeAIModel)
	}
	return serverPool
}
