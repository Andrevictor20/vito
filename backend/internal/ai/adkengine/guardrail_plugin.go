package adkengine

import (
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/model"
	"google.golang.org/adk/v2/plugin"
	"google.golang.org/adk/v2/tool"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service"
)

// TurnCollector acumula os artefatos ricos (ChatCards, Sources, ExecutedTools, HITL) durante a execução do Runner.
type TurnCollector struct {
	Mu                    sync.Mutex
	ExecutedTools         []domain.ExecutedTool
	ToolSummaries         []string
	ToolUserSummaries     []string
	Cards                 []domain.ChatCard
	Sources               []domain.SearchSource
	Reasoning             []string
	RequiresConfirmation  bool
	PendingConfirmationID string
	SuspendedPromptText   string
	WhatsAppMessage       *domain.ChatWhatsAppMessage
	GmailMessage          *domain.ChatGmailMessage
	Entities              ExtractedToolEntities
	RepairAttempts        map[string]int
	Tainted               bool
}

type collectorContextKey struct{}

// GuardrailPlugin implementa BeforeModelCallback, BeforeToolCallback e AfterToolCallback nativos do Google ADK.
type GuardrailPlugin struct {
	bridge           *ToolsetBridge
	scopeGuard       domain.ScopeGuard
	confirmationGate *service.ConfirmationGateService
	traceRecorder    ai.TraceRecorder
}

// NewGuardrailPlugin cria o plugin de segurança e observabilidade Zero-Trust do ADK.
func NewGuardrailPlugin(
	bridge *ToolsetBridge,
	scopeGuard domain.ScopeGuard,
	confirmationGate *service.ConfirmationGateService,
	traceRecorder ai.TraceRecorder,
) *GuardrailPlugin {
	return &GuardrailPlugin{
		bridge:           bridge,
		scopeGuard:       scopeGuard,
		confirmationGate: confirmationGate,
		traceRecorder:    traceRecorder,
	}
}

// BuildADKPlugin empacota os callbacks em um *plugin.Plugin oficial do Google ADK v2.
func (g *GuardrailPlugin) BuildADKPlugin() (*plugin.Plugin, error) {
	return plugin.New(plugin.Config{
		Name:                "vito_zero_trust_guardrails",
		BeforeModelCallback: g.BeforeModel,
		BeforeToolCallback:  g.BeforeTool,
		AfterToolCallback:   g.AfterTool,
	})
}

// ApplyBeforeModelConfig aplica ThinkingBudget adaptativo, teto de 320 tokens na voz
// e separa o prefixo estático cacheável do contexto dinâmico do turno (COG-01).
func ApplyBeforeModelConfig(
	llmReq *model.LLMRequest,
	channel string,
	effort string,
	staticPrompt string,
	volatileContext string,
) {
	if llmReq == nil {
		return
	}
	if llmReq.Config == nil {
		llmReq.Config = &genai.GenerateContentConfig{}
	}

	// 1. Separação de Prefixo Estático Cacheável + Instrução do Sub-Agente ADK + Sufixo Dinâmico
	if staticPrompt != "" || volatileContext != "" || (llmReq.Config.SystemInstruction != nil && len(llmReq.Config.SystemInstruction.Parts) > 0) {
		var parts []*genai.Part
		if staticPrompt != "" {
			parts = append(parts, genai.NewPartFromText(staticPrompt))
		}
		if llmReq.Config.SystemInstruction != nil {
			for _, p := range llmReq.Config.SystemInstruction.Parts {
				if p != nil {
					parts = append(parts, p)
				}
			}
		}
		if volatileContext != "" {
			parts = append(parts, genai.NewPartFromText(volatileContext))
		}
		llmReq.Config.SystemInstruction = &genai.Content{
			Role:  "system",
			Parts: parts,
		}
	}

	isVoice := strings.Contains(strings.ToLower(channel), "voice")
	lastUserText := extractLastUserText(llmReq)
	decision := ClassifyTurnEffort(lastUserText, channel, effort)

	if isVoice {
		// MLY-13: Voz mantém MaxOutputTokens=320 e libera ThinkingBudget 256-512 em ações/análise (0 em simples)
		llmReq.Config.MaxOutputTokens = 320
		budget := decision.ThinkingBudget
		llmReq.Config.ThinkingConfig = &genai.ThinkingConfig{
			IncludeThoughts: false,
			ThinkingBudget:  &budget,
		}
		return
	}

	// 2. ThinkingBudget adaptativo para canais de texto
	budget := decision.ThinkingBudget
	llmReq.Config.ThinkingConfig = &genai.ThinkingConfig{
		IncludeThoughts: budget > 0,
		ThinkingBudget:  &budget,
	}
}

func countMentionedDomains(lower string) int {
	groups := [][]string{
		{"agenda", "compromiss", "reunião", "reuniao", "horário", "horario", "booking"},
		{"tarefa", "pendênci", "pendenci", "lembrete", "todo"},
		{"fatura", "cartão", "cartao", "saldo", "gasto", "finan", "limite", "orçamento", "orcamento", "pagar"},
		{"whatsapp", "mensagem", "e-mail", "email", "gmail"},
		{"bot ", "bots", "vigília", "vigilia", "monitora"},
		{"pesquis", "cotação", "cotacao", "preço", "preco", "notícia", "noticia"},
	}
	matched := 0
	for _, cues := range groups {
		for _, c := range cues {
			if strings.Contains(lower, c) {
				matched++
				break
			}
		}
	}
	return matched
}

// BeforeModel intercepta a requisição antes de chamar a LLM para aplicar Context Caching e ThinkingBudget.
func (g *GuardrailPlugin) BeforeModel(ctx agent.Context, llmReq *model.LLMRequest) (*model.LLMResponse, error) {
	meta := TurnExecutionMetaFromContext(ctx)
	channel := ""
	effort := "auto"
	if meta != nil {
		channel = meta.Channel
		meta.Mu.Lock()
		if meta.Effort != "" {
			effort = meta.Effort
		}
		if name := ctx.AgentName(); name != "" {
			meta.AgentName = name
		}
		meta.Mu.Unlock()
	}

	// Se uma ferramenta já foi suspensa pelo ConfirmationGate neste turno, interrompe novas chamadas à LLM
	if col := turnCollectorFromAgentContext(ctx); col != nil {
		col.Mu.Lock()
		suspended := col.RequiresConfirmation
		promptText := col.SuspendedPromptText
		col.Mu.Unlock()
		if suspended {
			return &model.LLMResponse{
				TurnComplete: true,
				Content: &genai.Content{
					Role:  genai.RoleModel,
					Parts: []*genai.Part{{Text: promptText}},
				},
			}, nil
		}
	}

	var staticPrompt, volatileCtx string
	if st := ctx.ReadonlyState(); st != nil {
		if sp, err := st.Get("static_system_prompt"); err == nil {
			staticPrompt, _ = sp.(string)
		}
		if vc, err := st.Get("volatile_turn_context"); err == nil {
			volatileCtx, _ = vc.(string)
		}
	}

	ApplyBeforeModelConfig(llmReq, channel, effort, staticPrompt, volatileCtx)
	PruneLLMRequestTools(llmReq, resolveTurnUserText(ctx, llmReq), HardMaxToolsPerTurn)
	return nil, nil
}

// BeforeTool intercepta toda chamada de ferramenta aplicando ScopeGuard (Taint Tracking) e ConfirmationGate HITL.
func (g *GuardrailPlugin) BeforeTool(ctx agent.Context, t tool.Tool, args map[string]any) (map[string]any, error) {
	if g.bridge == nil {
		return nil, nil
	}

	res, ok := ResolveMacroOrAtomicCall(g.bridge, t.Name(), args)
	if !ok || res == nil {
		return nil, nil
	}

	var parsedArgs map[string]any
	if len(res.Params) > 0 {
		_ = json.Unmarshal(res.Params, &parsedArgs)
	}
	if valRes := ValidateToolArgs(res.Operation, parsedArgs); !valRes.Valid {
		attempt := 1
		if col := turnCollectorFromAgentContext(ctx); col != nil {
			col.Mu.Lock()
			if col.RepairAttempts == nil {
				col.RepairAttempts = make(map[string]int)
			}
			col.RepairAttempts[res.Operation]++
			attempt = col.RepairAttempts[res.Operation]
			col.Mu.Unlock()
		}
		return BuildToolRepairResponse(res.Operation, valRes, attempt), nil
	}

	execCtx := buildToolExecutionContextFromAgent(ctx)
	if isBlockedInWhatsAppPublicDirect(execCtx, res.Toolset.Name()) {
		msg := "Acesso negado: integrações pessoais e corporativas não podem ser acessadas em conversas WhatsApp com terceiros (WhatsAppPrivateScope=false)."
		return map[string]any{
			"status":          "ERROR",
			"summary_for_llm": msg,
			"result":          msg,
			"error":           "whatsapp_private_scope_required",
		}, nil
	}
	if col := turnCollectorFromAgentContext(ctx); col != nil {
		col.Mu.Lock()
		if col.Tainted {
			execCtx.TaintedByUntrustedInput = true
		}
		col.Mu.Unlock()
	}

	isWrite, _, preview := res.Toolset.IsWriteOperation(res.Operation, res.Params)

	// Política específica de Bot: 'off' retorna erro explicativo imediato ao modelo sem abrir HITL
	if execCtx.BotID != "" && len(execCtx.ActionPolicies) > 0 {
		spec, hasSpec := g.bridge.SpecForTool(t.Name())
		var pol domain.ActionPolicy
		hasPol := false
		if hasSpec {
			pol, hasPol = lookupActionPolicy(execCtx.ActionPolicies, spec.ActionKey)
		}
		if !hasPol {
			pol, hasPol = execCtx.ActionPolicies[res.Operation]
		}
		if hasPol && pol == domain.ActionPolicyOff {
			msg := fmt.Sprintf("A ação '%s' está desligada para este bot. Não é possível executá-la sem que o usuário a habilite nas Ações do bot.", res.Operation)
			return map[string]any{
				"status":          "ERROR",
				"summary_for_llm": msg,
				"result":          msg,
				"error":           "action_policy_off",
			}, nil
		}
	}

	decision, reason := evaluateParameterAwareScope(ctx, g.scopeGuard, execCtx, res.Operation, isWrite, res.Params)
	if decision == domain.PolicyDeny {
		msg := fmt.Sprintf("A ação '%s' foi bloqueada pela política de segurança: %s", res.Operation, reason)
		return map[string]any{
			"status":          "ERROR",
			"summary_for_llm": msg,
			"result":          msg,
			"error":           "action_policy_denied",
		}, nil
	}

	if decision != domain.PolicyAllow {
		if enricher, ok := res.Toolset.(domain.PreviewEnricher); ok {
			preview = enricher.EnrichPreview(ctx, execCtx, res.Operation, preview)
		}
		var pendingID string
		if g.confirmationGate != nil {
			previewBytes, _ := json.Marshal(preview)
			argsJSON := enrichPendingArgsWithBotID(res.Params, execCtx.BotID)
			p, err := g.confirmationGate.CreatePending(ctx, &service.CreatePendingRequest{
				UserID:         execCtx.UserID,
				ThreadID:       execCtx.ThreadID,
				Channel:        execCtx.Channel,
				ToolsetName:    string(res.Toolset.Name()),
				Operation:      res.Operation,
				ArgumentsJSON:  argsJSON,
				PreviewJSON:    string(previewBytes),
				TaintedContext: execCtx.TaintedByUntrustedInput,
			})
			if err != nil {
				log.Printf("⚠️ [GuardrailPlugin] falha ao criar pending_confirmation (%s.%s): %v", res.Toolset.Name(), res.Operation, err)
			} else if p != nil {
				pendingID = p.ID
			}
		}

		promptText, card, waMsg, gmMsg := FormatSuspendedAction(res.Operation, pendingID, reason, preview)
		if col := turnCollectorFromAgentContext(ctx); col != nil {
			col.Mu.Lock()
			col.RequiresConfirmation = true
			col.PendingConfirmationID = pendingID
			col.SuspendedPromptText = promptText
			col.Cards = append(col.Cards, card)
			col.ExecutedTools = append(col.ExecutedTools, domain.ExecutedTool{
				Tool:      string(res.Toolset.Name()),
				Operation: res.Operation,
				Status:    "AWAITING_USER_CONFIRMATION",
			})
			if waMsg != nil {
				col.WhatsAppMessage = waMsg
			}
			if gmMsg != nil {
				col.GmailMessage = gmMsg
			}
			col.Mu.Unlock()
		}

		if actions := ctx.Actions(); actions != nil {
			actions.SkipSummarization = true
		}

		return map[string]any{
			"status":                  "AWAITING_USER_CONFIRMATION",
			"summary_for_llm":         promptText,
			"result":                  promptText,
			"pending_confirmation_id": pendingID,
		}, nil
	}

	emitStepStart(ctx, t.Name(), args)

	return nil, nil
}

// AfterTool coleta ChatCards, SearchSources, marca Taint Tracking e grava AITrace no RingBuffer.
func (g *GuardrailPlugin) AfterTool(ctx agent.Context, t tool.Tool, args, result map[string]any, err error) (map[string]any, error) {
	if result == nil {
		return nil, nil
	}
	if status, _ := result["status"].(string); status == "AWAITING_USER_CONFIRMATION" {
		execCtx := buildToolExecutionContextFromAgent(ctx)
		return handleToolElicitationResult(ctx, g.confirmationGate, t, args, result, execCtx), nil
	}

	toolsetName, _ := result["toolset_name"].(string)
	if toolsetName == "" {
		toolsetName = t.Name()
	}
	operation, _ := result["operation"].(string)
	if operation == "" {
		operation = t.Name()
	}
	status, _ := result["status"].(string)
	if status == "" {
		if err != nil {
			status = "ERROR"
		} else {
			status = "COMPLETED"
		}
	}

	tainted, _ := result["marks_context_as_tainted"].(bool)
	taintSource, _ := result["taint_source_label"].(string)

	execCtx := buildToolExecutionContextFromAgent(ctx)
	if tainted {
		if g.scopeGuard != nil {
			g.scopeGuard.MarkTainted(ctx, execCtx.TurnID, taintSource)
		}
		if st := ctx.State(); st != nil {
			_ = st.Set("tainted_by_untrusted_input", true)
		}
	}

	if col := turnCollectorFromAgentContext(ctx); col != nil {
		col.Mu.Lock()
		if tainted {
			col.Tainted = true
		}
		col.ExecutedTools = append(col.ExecutedTools, domain.ExecutedTool{
			Tool:      toolsetName,
			Operation: operation,
			Status:    status,
		})
		if s, ok := result["summary_for_llm"].(string); ok && strings.TrimSpace(s) != "" {
			col.ToolSummaries = append(col.ToolSummaries, strings.TrimSpace(s))
		}
		if su, ok := result["summary_for_user"].(string); ok && strings.TrimSpace(su) != "" {
			col.ToolUserSummaries = append(col.ToolUserSummaries, strings.TrimSpace(su))
		}
		var hadCards bool
		if rawCards, ok := result["cards"]; ok && rawCards != nil {
			cards := decodeChatCards(rawCards)
			if len(cards) > 0 {
				hadCards = true
				col.AddCards(cards)
				waMsg, gmailMsg := extractMessageCards(cards)
				if waMsg != nil {
					col.WhatsAppMessage = waMsg
				}
				if gmailMsg != nil {
					col.GmailMessage = gmailMsg
				}
			}
		}
		if !hadCards {
			if card, ok := buildIntegrationFallbackCard(toolsetName, operation, status, result); ok {
				col.Cards = append(col.Cards, card)
			}
		}
		if rawSources, ok := result["sources"]; ok && rawSources != nil {
			if sources, ok := rawSources.([]domain.SearchSource); ok {
				col.Sources = append(col.Sources, sources...)
			}
		}
		if rawEntityData, ok := result["_entity_data"]; ok && rawEntityData != nil {
			actionOp, _ := result["_action_performed"].(string)
			if actionOp == "" {
				actionOp = operation
			}
			col.Entities.Merge(ExtractToolEntities(actionOp, rawEntityData))
		} else if actionOp, ok := result["_action_performed"].(string); ok && actionOp != "" {
			col.Entities.Merge(ExtractedToolEntities{ActionPerformed: actionOp})
		}
		col.Mu.Unlock()
	}
	delete(result, "_entity_data")
	delete(result, "_action_performed")

	if g.traceRecorder != nil {
		meta := TurnExecutionMetaFromContext(ctx)
		provName, modName, credSrc, provKey, eff, fbReason := "", "", "server", "srv", "", ""
		var fbUsed bool
		if meta != nil {
			meta.Mu.Lock()
			provName = meta.ProviderUsed
			modName = meta.ModelUsed
			if meta.CredentialSource != "" {
				credSrc = meta.CredentialSource
			}
			if meta.ProviderKey != "" {
				provKey = meta.ProviderKey
			}
			eff = meta.Effort
			fbUsed = meta.FallbackUsed
			fbReason = meta.FallbackReason
			meta.Mu.Unlock()
		}
		g.traceRecorder.RecordAsync(ai.AITrace{
			UserID:            execCtx.UserID,
			ThreadID:          execCtx.ThreadID,
			TurnID:            execCtx.TurnID,
			Channel:           execCtx.Channel,
			AgentName:         ctx.AgentName(),
			TaskType:          ai.TaskToolUse,
			CredentialSource:  credSrc,
			ProviderKey:       provKey,
			Effort:            eff,
			ProviderName:      provName,
			ModelName:         modName,
			ToolsetCalled:     toolsetName,
			OperationCalled:   operation,
			FallbackTriggered: fbUsed,
			FallbackReason:    fbReason,
			TaintedTurn:       tainted,
			CreatedAt:         time.Now().UTC(),
		})
	}

	emitStepDone(ctx, t.Name(), args, result, err)

	return result, nil
}

func turnCollectorFromAgentContext(ctx agent.Context) *TurnCollector {
	if ctx == nil {
		return nil
	}
	if v, ok := ctx.Value(collectorContextKey{}).(*TurnCollector); ok {
		return v
	}
	return nil
}
