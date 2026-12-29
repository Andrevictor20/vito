package adkengine

import (
	"context"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"
	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/runner"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/routing"
	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
)

type vaultProvidersChecker interface {
	ListConnectedVaultProviders(ctx context.Context, userID string) map[string]bool
}

// Run executa um turno síncrono sobre o adk/v2/runner.Runner.
func (f *ADKLoopFacade) Run(ctx context.Context, req domain.UnifiedAssistantRequest) (*domain.UnifiedAssistantResponse, error) {
	return f.RunStream(ctx, req, nil)
}

// RunStream executa o turno sobre o adk/v2/runner.Runner emitindo deltas SSE em tempo real em todos os passos.
func (f *ADKLoopFacade) RunStream(ctx context.Context, req domain.UnifiedAssistantRequest, onDelta func(ai.StreamDelta) error) (*domain.UnifiedAssistantResponse, error) {
	startTime := time.Now()
	turnID := uuid.New().String()

	if req.Message == "" && req.Prompt != "" {
		req.Message = req.Prompt
	}

	userID := strings.TrimSpace(req.UserID)
	if userID == "" {
		userID = "anonymous"
	}

	if f.cfg.PrivacyChecker != nil && userID != "anonymous" {
		if ps, err := f.cfg.PrivacyChecker.GetPrivacySettings(ctx, userID); err == nil && ps != nil && !ps.AIProcessingEnabled {
			return nil, fmt.Errorf("processamento de IA desativado nas configurações de Privacidade")
		}
	}

	// 1. Resolução ou criação da thread
	threadID := f.resolveOrCreateThread(ctx, userID, req.ThreadID, req.Channel)

	// 2. Interceptação determinística de confirmação/cancelamento pendente no ConfirmationGate
	if confResp, handled, confErr := f.tryHandlePendingConfirmation(ctx, req, userID, threadID, turnID, startTime, onDelta); handled {
		return confResp, confErr
	}

	// 2b. Fast-Path 0-LLM (< 30ms) para comandos diretos com alta confiança calibrada (MLY-05)
	if f.fastPath != nil {
		if fpResp, handled := f.fastPath.TryHandle(ctx, req, threadID, turnID, startTime, onDelta); handled {
			f.persistCompletedTurn(ctx, threadID, turnID, req, fpResp.Text, fpResp.Cards, fpResp.ToolCalls, nil, fpResp.ModelUsed, startTime)
			return fpResp, nil
		}
	}

	// 2c. Cache Semântico 256d local (0 LLM) para perguntas informativas repetidas
	if cacheResp, hit := trySemanticCacheHit(f.semanticCache, req, threadID, turnID, startTime, onDelta); hit {
		f.persistCompletedTurn(ctx, threadID, turnID, req, cacheResp.Text, nil, nil, nil, cacheResp.ModelUsed, startTime)
		return cacheResp, nil
	}

	// 3. Resolução de persona (Prefixo Estático Cacheável) + Contexto Volátil do Turno (inclui rotina selecionada)
	ctxStart := time.Now()
	activeBotID := f.resolveActiveBotID(ctx, userID, threadID, req)
	userName, personaStyle, autonomyLevel, autonomyMode, autoFocusBlocks := f.resolveUserPersonaAndAutonomy(req, userID)
	staticPrompt := ai.BuildStaticPersonaSystemPrompt(personaStyle, userName, req.Channel)
	volatileContext := f.buildVolatileTurnContext(ctx, req, userID, threadID, activeBotID, startTime, autonomyMode, autoFocusBlocks)
	contextMs := time.Since(ctxStart).Milliseconds()

	// 3b. Roteamento multi-canal 0-tokens (ChannelRouter) + Via Expressa SkillToolset L2
	mentions := routing.ParseIntegrationMentions(req.Message)
	routeDec := routing.Route(routing.RouteRequest{
		UserID:   userID,
		Channel:  req.Channel,
		Text:     req.Message,
		Mentions: mentions,
	})
	var expressL2 string
	if routeDec.ExpressLane && routeDec.ForcedToolkit != "" {
		if doc, err := NewSkillToolset(nil).LoadSkill(routeDec.ForcedToolkit); err == nil {
			expressL2 = doc
		}
	}
	if inj := BuildTurnInjectionBlock(TurnDynamicContext{
		Channel:       req.Channel,
		ChannelStyle:  routeDec.ChannelStyle,
		ForcedToolkit: routeDec.ForcedToolkit,
		ExpressL2Doc:  expressL2,
	}); inj != "" {
		volatileContext = strings.TrimSpace(volatileContext + "\n\n" + inj)
	}

	// 4. Sincronização de histórico enviado pelo cliente (ou reset explícito ao editar/reenviar)
	f.seedClientHistoryIfPresent(ctx, userID, threadID, req.History, req.ResetHistory)

	// 5. Preparação do contexto, investigação prévia (Senso v5 - 1 única chamada), plano multi-etapa (Planner) e collector do turno
	collector := &TurnCollector{}
	if routeDec.NeedsClarify && len(routeDec.ClarifyOptions) >= 2 {
		opts := make([]ClarifyOption, 0, len(routeDec.ClarifyOptions))
		for i, opt := range routeDec.ClarifyOptions {
			opts = append(opts, ClarifyOption{ID: opt, Label: opt, Recommended: i == 0})
		}
		collector.Cards = append(collector.Cards, BuildChoicePromptCard(
			fmt.Sprintf("Onde você prefere fazer isso em %s?", routeDec.ClarifyCategory),
			opts,
			true,
		))
	}
	sensoStart := time.Now()
	sensoDec := senso.Decision{}
	if f.cfg.Senso != nil && f.cfg.Senso.Ready() {
		sensoDec = f.cfg.Senso.Evaluate(req.Message, req.Channel, BuildSensoMultiTurnContext(req))
	}
	sensoDur := time.Since(sensoStart)
	sensoMs := sensoDur.Milliseconds()
	sensoUs := sensoDur.Microseconds()
	probeStart := time.Now()
	probeRes := RunInvestigativeProbeWithDecision(ctx, sensoDec, f.cfg.Registry, &domain.ToolExecutionContext{
		UserID:    userID,
		ThreadID:  threadID,
		TurnID:    turnID,
		BotID:     activeBotID,
		Channel:   req.Channel,
		FocusMode: req.FocusMode,
	}, req.Message, onDelta)
	fanOutRes := RunMultiDomainReadFanOut(ctx, sensoDec, f.cfg.Registry, &domain.ToolExecutionContext{
		UserID:       userID,
		ThreadID:     threadID,
		TurnID:       turnID,
		BotID:        activeBotID,
		Channel:      req.Channel,
		FocusMode:    req.FocusMode,
		UserLocation: req.UserLocation,
	}, req.Message, probeRes.SourcesQueried, onDelta)
	probeMs := time.Since(probeStart).Milliseconds()
	if len(fanOutRes.Findings) > 0 {
		volatileContext = strings.TrimSpace(volatileContext + "\n\n### DADOS COLETADOS EM PARALELO (MULTI-DOMÍNIO)\n" + strings.Join(fanOutRes.Findings, "\n"))
	}
	if sensoDec.Ready {
		volatileContext = strings.TrimSpace(volatileContext + "\n\n" + ai.BuildRegisterMirroringHint(sensoDec.UserRegister, personaStyle, nil))
		if unifiedBlock := sensoDec.FormatUnifiedBlock(probeRes.Findings); unifiedBlock != "" {
			volatileContext = strings.TrimSpace(volatileContext + "\n\n" + unifiedBlock)
		}
	}
	if corr, ok := DetectImplicitCorrection(req.Message); ok {
		volatileContext = strings.TrimSpace(volatileContext + "\n\n" + corr.FormatCorrectionHint())
	}
	if roll := BuildRollingSummaryDirective(len(req.History)); roll != "" {
		volatileContext = strings.TrimSpace(volatileContext + "\n\n" + roll)
	}
	if xch := FormatCrossChannelContext(userID, req.Channel); xch != "" {
		volatileContext = strings.TrimSpace(volatileContext + "\n\n" + xch)
	}
	if _, contraHint, ok := DetectMemoryContradiction(req.Message); ok {
		volatileContext = strings.TrimSpace(volatileContext + "\n\n" + contraHint)
	}
	if surf := BuildSurfaceAdaptationHint(req.Channel); surf != "" {
		volatileContext = strings.TrimSpace(volatileContext + "\n\n" + surf)
	}
	if req.ImageB64 != "" {
		if mmHint := ai.ClassifyMultimodalAction("image", req.Message, "").FormatForTurn(); mmHint != "" {
			volatileContext = strings.TrimSpace(volatileContext + "\n\n" + mmHint)
		}
	}
	initialEffort := f.resolveInitialEffort(ctx, userID, threadID, activeBotID, req.Channel)
	if strings.TrimSpace(req.EffortOverride) != "" {
		initialEffort = strings.ToLower(strings.TrimSpace(req.EffortOverride))
	}
	effortDecision := ClassifyTurnEffortWithDecision(req.Message, req.Channel, initialEffort, sensoDec)
	execPlan := BuildExecutionPlan(req.Message, effortDecision)
	if execPlan != nil {
		if planText := execPlan.FormatPlanForContext(); planText != "" {
			volatileContext = strings.TrimSpace(volatileContext + "\n\n" + planText)
		}
		if onDelta != nil {
			_ = onDelta(ai.StreamDelta{Type: "status", ToolName: "planner", Label: "Planejando etapas..."})
		}
	}
	meta := &TurnExecutionMeta{
		UserID:          userID,
		ThreadID:        threadID,
		TurnID:          turnID,
		BotID:           activeBotID,
		Channel:         req.Channel,
		FocusMode:       req.FocusMode,
		UserLocation:    req.UserLocation,
		Effort:          initialEffort,
		PreferReasoning: effortDecision.PreferReasoningModel || strings.EqualFold(initialEffort, "high") || sensoDec.FrustrationRepair || sensoDec.ModelTier == "reasoning",
		OnDelta:         onDelta,
	}
	meta.RecordStageTiming("context_ms", contextMs)
	meta.RecordStageTiming("senso_ms", sensoMs)
	meta.RecordStageTiming("senso_us", sensoUs)
	meta.RecordStageTiming("probe_ms", probeMs)
	if fanOutRes.ElapsedMs > 0 {
		meta.RecordStageTiming("fanout_ms", fanOutRes.ElapsedMs)
	}
	runCtx := WithTurnExecutionMeta(ctx, meta)
	runCtx = context.WithValue(runCtx, collectorContextKey{}, collector)

	userContent, attachmentInsights := buildUserGenaiContent(req)
	if attachmentInsights != "" {
		volatileContext = strings.TrimSpace(volatileContext + "\n\n" + attachmentInsights)
	}
	streamingMode := agent.StreamingModeNone
	if onDelta != nil {
		streamingMode = agent.StreamingModeSSE
	}

	stateDelta := map[string]any{
		"channel":                    req.Channel,
		"whatsapp_private_scope":     req.WhatsAppPrivateScope,
		"active_bot_id":              activeBotID,
		"autonomy_level":             autonomyLevel,
		"tainted_by_untrusted_input": false,
		"static_system_prompt":       staticPrompt,
		"volatile_turn_context":      volatileContext,
		"temp:forced_toolkit":        routeDec.ForcedToolkit,
		"channel_style":              routeDec.ChannelStyle,
	}
	if vc, ok := f.integrationsContext.(vaultProvidersChecker); ok && userID != "" {
		stateDelta["vault_connected"] = vc.ListConnectedVaultProviders(ctx, userID)
	}

	// 6. Execução do Mini-Conselho leve (quando elegível) ou do grafo ADK (ou via direta sem transfer_to_agent)
	var finalAnswerParts []string
	emittedThinkingStatus := false
	streamedText := false
	usedMiniCouncil := false
	if ShouldUseMiniCouncil(req.Channel, effortDecision, sensoDec, len(mentions), req.Message) {
		if councilAns, ok := RunMiniCouncil(runCtx, f.routedLLM, req.Message, volatileContext); ok {
			finalAnswerParts = []string{councilAns}
			usedMiniCouncil = true
		}
	}
	llmStart := time.Now()
	if !usedMiniCouncil {
		activeRunner := f.adkRunner
		agentLabel := "executive"
		if len(mentions) <= 1 && f.directRunners != nil {
			if directName := ResolveDirectAgentName(routeDec, sensoDec, req.Message); directName != "" {
				if dr, ok := f.directRunners[directName]; ok && dr != nil {
					activeRunner = dr
					agentLabel = directName
				}
			}
		}
		runLabels := map[string]string{
			"channel": req.Channel,
			"agent":   agentLabel,
		}
		for event, err := range activeRunner.Run(
			runCtx,
			userID,
			threadID,
			userContent,
			agent.RunConfig{
				StreamingMode: streamingMode,
				MaxLLMCalls:   ResolveMaxADKSteps(req.Message),
				Labels:        &runLabels,
			},
			runner.WithStateDelta(stateDelta),
		) {
			if err != nil {
				if isNonFatalADKRunnerError(err) {
					if isCompactionError(err) {
						log.Printf("⚠️ [ADKRunner] falha não-fatal na compactação de contexto (resposta preservada): %v", err)
					}
					break
				}
				return nil, err
			}
			if event == nil {
				continue
			}
			if event.Partial {
				if onDelta != nil && event.Content != nil {
					for _, p := range event.Content.Parts {
						if p == nil || p.Text == "" {
							continue
						}
						if p.Thought {
							if !emittedThinkingStatus {
								emittedThinkingStatus = true
								_ = onDelta(ai.StreamDelta{Type: "status", ToolName: "Pensando"})
							}
							_ = onDelta(ai.StreamDelta{Type: "thought", ReasoningDelta: p.Text})
						} else {
							streamedText = true
							_ = onDelta(ai.StreamDelta{Type: "text", TextDelta: p.Text})
						}
					}
				}
				continue
			}
			if event.Content != nil && event.Content.Role == genai.RoleModel {
				if eventContainsFunctionCall(event.Content.Parts) {
					finalAnswerParts = nil
				}
				for _, p := range event.Content.Parts {
					if p == nil {
						continue
					}
					if p.Thought && strings.TrimSpace(p.Text) != "" {
						collector.Mu.Lock()
						collector.Reasoning = append(collector.Reasoning, p.Text)
						collector.Mu.Unlock()
					}
				}
				if !eventContainsFunctionCall(event.Content.Parts) {
					if txt := collectFinalModelText(event.Content.Parts); txt != "" {
						finalAnswerParts = append(finalAnswerParts, txt)
					}
				}
			}
		}
	}
	meta.RecordStageTiming("llm_ms", time.Since(llmStart).Milliseconds())

	collector.Mu.Lock()
	requiresConf := collector.RequiresConfirmation
	pendingID := collector.PendingConfirmationID
	suspendedText := collector.SuspendedPromptText
	executedTools := collector.ExecutedTools
	toolSummaries := append([]string(nil), collector.ToolSummaries...)
	collectedCards := collector.Cards
	collectedSources := collector.Sources
	collectedReasoning := collector.Reasoning
	respWhatsApp := collector.WhatsAppMessage
	respGmail := collector.GmailMessage
	collectedEntities := collector.Entities
	collector.Mu.Unlock()

	meta.Mu.Lock()
	providerUsed := meta.ProviderUsed
	modelUsed := meta.ModelUsed
	modelDisplay := meta.ModelDisplayName
	fallbackNotice := meta.FallbackNotice
	tokensIn := meta.TokensIn
	tokensOut := meta.TokensOut
	cachedTokensIn := meta.CachedTokensIn
	var stageTimings map[string]int64
	if len(meta.StageTimings) > 0 {
		stageTimings = make(map[string]int64, len(meta.StageTimings))
		for k, v := range meta.StageTimings {
			stageTimings[k] = v
		}
	}
	meta.Mu.Unlock()
	if modelDisplay == "" {
		modelDisplay = modelUsed
	}

	var finalAnswer string
	if requiresConf && suspendedText != "" {
		finalAnswer = suspendedText
	} else if len(finalAnswerParts) > 0 {
		finalAnswer = strings.TrimSpace(strings.Join(finalAnswerParts, ""))
	}

	// 7. Garantia de Síntese Final Factual e Verificação pós-execução (Verifier)
	if strings.TrimSpace(finalAnswer) == "" {
		finalAnswer = f.synthesizeFallbackAnswer(runCtx, req, threadID, staticPrompt, volatileContext, executedTools)
	}
	if !requiresConf && strings.TrimSpace(finalAnswer) != "" {
		if onDelta != nil {
			_ = onDelta(ai.StreamDelta{Type: "status", ToolName: "verifier", Label: "Verificando resultado..."})
		}
		if verRes := VerifyTurnOutcomeWithEvidence(req, execPlan, executedTools, toolSummaries, requiresConf, finalAnswer); !verRes.Passed {
			finalAnswer = SelfCorrectVerifiedAnswerWithEvidence(runCtx, f.routedLLM, req, executedTools, toolSummaries, verRes, finalAnswer)
		}
	}
	finalAnswer = domain.SanitizeUserFacingText(finalAnswer)
	finalAnswer, collectedCards = PromoteHTMLCodeBlockToArtifact(finalAnswer, collectedCards)
	collectedCards = PersistArtifactCards(runCtx, f.cfg.ArtifactStore, userID, threadID, collectedCards)

	if onDelta != nil {
		if !streamedText && strings.TrimSpace(finalAnswer) != "" {
			_ = onDelta(ai.StreamDelta{Type: "text", TextDelta: finalAnswer})
		}
		_ = onDelta(ai.StreamDelta{Done: true})
	}

	// 8. Persistência no ConversationStore via DefaultWriterQueue() e notificação de consolidação
	f.persistCompletedTurn(ctx, threadID, turnID, req, finalAnswer, collectedCards, executedTools, collectedReasoning, modelDisplay, startTime)
	RecordCrossChannelTurn(userID, req.Channel, req.Message, finalAnswer, string(effortDecision.Intent))
	storeSemanticCacheIfSafe(f.semanticCache, req, finalAnswer, executedTools, requiresConf)
	if !requiresConf && f.consolidationWorker != nil && userID != "" && threadID != "" {
		f.consolidationWorker.NotifyActivity(threadID, userID)
	}

	out := &domain.UnifiedAssistantResponse{
		ThreadID:              threadID,
		TurnID:                turnID,
		Text:                  finalAnswer,
		Reply:                 finalAnswer,
		Message:               finalAnswer,
		Reasoning:             collectedReasoning,
		ToolCalls:             executedTools,
		Cards:                 collectedCards,
		Sources:               collectedSources,
		RequiresConfirmation:  requiresConf,
		PendingConfirmationID: pendingID,
		WhatsAppMessage:       respWhatsApp,
		GmailMessage:          respGmail,
		ModelUsed:             modelDisplay,
		FallbackNotice:        fallbackNotice,
		Telemetry: domain.TurnTelemetry{
			ProviderUsed:   providerUsed,
			ModelUsed:      modelDisplay,
			FallbackNotice: fallbackNotice,
			TokensIn:       tokensIn,
			TokensOut:      tokensOut,
			CachedTokensIn: cachedTokensIn,
			LatencyMs:      time.Since(startTime).Milliseconds(),
			StageTimings:   stageTimings,
		},
	}
	collectedEntities.ApplyToResponse(out)
	return out, nil
}

func eventContainsFunctionCall(parts []*genai.Part) bool {
	for _, p := range parts {
		if p != nil && p.FunctionCall != nil {
			return true
		}
	}
	return false
}

func collectFinalModelText(parts []*genai.Part) string {
	var b strings.Builder
	for _, p := range parts {
		if p == nil || p.Thought || p.Text == "" {
			continue
		}
		b.WriteString(p.Text)
	}
	return b.String()
}
