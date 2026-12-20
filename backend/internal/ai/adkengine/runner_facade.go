package adkengine

import (
	"context"
	"fmt"
	aimemory "github.com/andrevmp/vito/backend/internal/ai/memory"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"
	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/runner"
	"google.golang.org/adk/v2/session/compaction"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/fastpath"
	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

const (
	// DefaultMaxADKSteps define o limite de chamadas de modelo por turno no Runner (elevado de 7 para 12 para comportar transfer_to_agent + multi-tool + síntese).
	DefaultMaxADKSteps = 12
	adkAppName         = "vito"
)

// ContextEnricherProvider abstrai a construção do contexto Nível 1 do usuário.
type ContextEnricherProvider interface {
	BuildLevel1Context(ctx context.Context, userID, userMessage string, now time.Time) string
}

// RoutineContextProvider carrega o contexto estruturado de uma rotina selecionada para o chat principal.
type RoutineContextProvider interface {
	BuildRoutineChatContext(ctx context.Context, userID, botID string) (string, error)
}

// ConnectedIntegrationsProvider resume as integrações conectadas e disponíveis do usuário para o prompt.
type ConnectedIntegrationsProvider interface {
	BuildConnectedIntegrationsContext(ctx context.Context, userID string) string
}

// ActivityNotifier abstrai o disparo de consolidação de memória pós-turno com debounce.
type ActivityNotifier interface {
	NotifyActivity(threadID, userID string)
}

// PrivacySettingsProvider abstrai a verificação de consentimento de processamento com IA.
type PrivacySettingsProvider interface {
	GetPrivacySettings(ctx context.Context, userID string) (*domain.PrivacySettings, error)
}

// FacadeConfig agrupa as dependências para inicializar o ADKLoopFacade.
type FacadeConfig struct {
	ServerPool          []ServerPoolEntry
	Registry            *toolsets.ToolsetsRegistry
	ScopeGuard          domain.ScopeGuard
	ConfirmationGate    *service.ConfirmationGateService
	ConvRepo            *repository.ConversationStoreRepository
	TraceRecorder       ai.TraceRecorder
	UserRepo            domain.UserRepository
	AISettingsRepo      domain.AISettingsRepository
	PrivacyChecker      PrivacySettingsProvider
	ContextEnricher     ContextEnricherProvider
	RoutineContext      RoutineContextProvider
	IntegrationsContext ConnectedIntegrationsProvider
	ConsolidationWorker ActivityNotifier
	MemoryService       *aimemory.SQLiteMemoryService
	ModelResolver       *service.ModelResolver
	AIProviderRepo      domain.AIProviderRepository
	UserRegistry        *service.UserProviderRegistry
	MiniLaya            minilaya.DecisionEngine
	BackgroundTasks     *BackgroundTaskManager
	ProactiveBridge     ProactiveContextProvider
}

// ADKLoopFacade encapsula o google.golang.org/adk/v2/runner.Runner mantendo 100% de compatibilidade
// com UnifiedAssistantRequest, UnifiedAssistantResponse e StreamDelta SSE em todos os passos.
type ADKLoopFacade struct {
	cfg                 FacadeConfig
	routedLLM           *RoutedLLM
	sessionService      *SQLiteSessionService
	memoryService       *aimemory.SQLiteMemoryService
	bridge              *ToolsetBridge
	guardrail           *GuardrailPlugin
	topology            *AgentTopology
	adkRunner           *runner.Runner
	fastPath            *fastpath.Router
	semanticCache       *aimemory.SemanticCache
	backgroundTasks     *BackgroundTaskManager
	proactiveBridge     ProactiveContextProvider
	userRepo            domain.UserRepository
	aiSettingsRepo      domain.AISettingsRepository
	contextEnricher     ContextEnricherProvider
	routineContext      RoutineContextProvider
	integrationsContext ConnectedIntegrationsProvider
	consolidationWorker ActivityNotifier
}

// NewADKLoopFacade instancia o motor Google ADK Go v2 completo.
func NewADKLoopFacade(cfg FacadeConfig) (*ADKLoopFacade, error) {
	routedLLM := NewRoutedLLM(cfg.ServerPool...)
	routedLLM.ConfigureBYOK(cfg.ModelResolver, cfg.AIProviderRepo, cfg.UserRegistry, cfg.TraceRecorder)
	sessionSvc := NewSQLiteSessionService(cfg.ConvRepo)
	bridge := NewToolsetBridge(cfg.Registry)
	guardrail := NewGuardrailPlugin(bridge, cfg.ScopeGuard, cfg.ConfirmationGate, cfg.TraceRecorder)

	topology, err := BuildAgentTopologyWithOptions(routedLLM, bridge, TopologyOptions{
		EnableLoadMemory: cfg.MemoryService != nil,
	})
	if err != nil {
		return nil, err
	}

	plugins, err := buildStandardADKPlugins(guardrail)
	if err != nil {
		return nil, fmt.Errorf("falha ao construir plugins do ADK: %w", err)
	}

	runnerCfg := runner.Config{
		AppName:           adkAppName,
		Agent:             topology.RootAgent,
		SessionService:    sessionSvc,
		AutoCreateSession: true,
		PluginConfig: runner.PluginConfig{
			Plugins: plugins,
		},
		Compaction: &compaction.Config{
			CompactionInterval: 10,
			OverlapSize:        1,
		},
	}
	if cfg.MemoryService != nil {
		runnerCfg.MemoryService = cfg.MemoryService
	}
	r, err := runner.New(runnerCfg)
	if err != nil {
		return nil, fmt.Errorf("falha ao inicializar adk/v2/runner.Runner: %w", err)
	}

	var fpRouter *fastpath.Router
	var semCache *aimemory.SemanticCache
	if cfg.MiniLaya != nil && cfg.MiniLaya.Ready() {
		fpRouter = fastpath.NewRouter(cfg.MiniLaya, cfg.Registry, cfg.ScopeGuard)
		semCache = buildMiniLayaSemanticCache(cfg.MiniLaya)
	}

	return &ADKLoopFacade{
		cfg:                 cfg,
		routedLLM:           routedLLM,
		sessionService:      sessionSvc,
		memoryService:       cfg.MemoryService,
		bridge:              bridge,
		guardrail:           guardrail,
		topology:            topology,
		adkRunner:           r,
		fastPath:            fpRouter,
		semanticCache:       semCache,
		backgroundTasks:     cfg.BackgroundTasks,
		proactiveBridge:     cfg.ProactiveBridge,
		userRepo:            cfg.UserRepo,
		aiSettingsRepo:      cfg.AISettingsRepo,
		contextEnricher:     cfg.ContextEnricher,
		routineContext:      cfg.RoutineContext,
		integrationsContext: cfg.IntegrationsContext,
		consolidationWorker: cfg.ConsolidationWorker,
	}, nil
}

// MemoryService retorna o aimemory.SQLiteMemoryService subjacente.
func (f *ADKLoopFacade) MemoryService() *aimemory.SQLiteMemoryService {
	return f.memoryService
}

// RoutedLLM retorna o adaptador model.LLM com failover transparente.
func (f *ADKLoopFacade) RoutedLLM() *RoutedLLM {
	return f.routedLLM
}

// SetUserRepositories configura os repositórios de usuário e preferências de IA.
func (f *ADKLoopFacade) SetUserRepositories(userRepo domain.UserRepository, aiSettingsRepo domain.AISettingsRepository) {
	f.userRepo = userRepo
	f.aiSettingsRepo = aiSettingsRepo
}

// SetContextEnricher configura o enriquecedor de contexto Nível 1.
func (f *ADKLoopFacade) SetContextEnricher(enricher ContextEnricherProvider) {
	f.contextEnricher = enricher
}

// SetMiniLaya conecta ou atualiza o motor System 1 Mini-Laya Go e ativa o Fast-Path 0-LLM.
func (f *ADKLoopFacade) SetMiniLaya(engine minilaya.DecisionEngine) {
	if f == nil {
		return
	}
	f.cfg.MiniLaya = engine
	if engine != nil && engine.Ready() {
		f.fastPath = fastpath.NewRouter(engine, f.cfg.Registry, f.cfg.ScopeGuard)
		f.semanticCache = buildMiniLayaSemanticCache(engine)
	} else {
		f.fastPath = nil
		f.semanticCache = nil
	}
}

// SetBackgroundTaskManager configura o gerenciador de tarefas assíncronas em segundo plano.
func (f *ADKLoopFacade) SetBackgroundTaskManager(mgr *BackgroundTaskManager) {
	if f != nil {
		f.backgroundTasks = mgr
	}
}

// BackgroundTasks retorna o gerenciador de tarefas em background configurado no facade.
func (f *ADKLoopFacade) BackgroundTasks() *BackgroundTaskManager {
	if f == nil {
		return nil
	}
	return f.backgroundTasks
}

// SessionService retorna o SQLiteSessionService subjacente.
func (f *ADKLoopFacade) SessionService() *SQLiteSessionService {
	return f.sessionService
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
	activeBotID := f.resolveActiveBotID(ctx, userID, threadID, req)
	userName, personaStyle, autonomyLevel, autonomyMode, autoFocusBlocks := f.resolveUserPersonaAndAutonomy(req, userID)
	staticPrompt := ai.BuildStaticPersonaSystemPrompt(personaStyle, userName, req.Channel)
	volatileContext := f.buildVolatileTurnContext(ctx, req, userID, threadID, activeBotID, startTime, autonomyMode, autoFocusBlocks)

	// 4. Sincronização de histórico enviado pelo cliente (ou reset explícito ao editar/reenviar)
	f.seedClientHistoryIfPresent(ctx, userID, threadID, req.History, req.ResetHistory)

	// 5. Preparação do contexto, plano multi-etapa (Planner) e collector do turno
	collector := &TurnCollector{}
	initialEffort := f.resolveInitialEffort(ctx, userID, threadID, activeBotID, req.Channel)
	if strings.TrimSpace(req.EffortOverride) != "" {
		initialEffort = strings.ToLower(strings.TrimSpace(req.EffortOverride))
	}
	effortDecision := ClassifyTurnEffort(req.Message, req.Channel, initialEffort)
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
		PreferReasoning: effortDecision.PreferReasoningModel || strings.EqualFold(initialEffort, "high"),
		OnDelta:         onDelta,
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
	}

	// 6. Execução do grafo de agentes via adk/v2/runner.Runner
	var finalAnswerParts []string
	emittedThinkingStatus := false
	streamedText := false
	for event, err := range f.adkRunner.Run(
		runCtx,
		userID,
		threadID,
		userContent,
		agent.RunConfig{
			StreamingMode: streamingMode,
			MaxLLMCalls:   ResolveMaxADKSteps(req.Message),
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
			for _, p := range event.Content.Parts {
				if p == nil {
					continue
				}
				if p.Thought && strings.TrimSpace(p.Text) != "" {
					collector.Mu.Lock()
					collector.Reasoning = append(collector.Reasoning, p.Text)
					collector.Mu.Unlock()
				} else if !p.Thought && strings.TrimSpace(p.Text) != "" {
					finalAnswerParts = append(finalAnswerParts, p.Text)
				}
			}
		}
	}

	collector.Mu.Lock()
	requiresConf := collector.RequiresConfirmation
	pendingID := collector.PendingConfirmationID
	suspendedText := collector.SuspendedPromptText
	executedTools := collector.ExecutedTools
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
	meta.Mu.Unlock()
	if modelDisplay == "" {
		modelDisplay = modelUsed
	}

	var finalAnswer string
	if requiresConf && suspendedText != "" {
		finalAnswer = suspendedText
	} else if len(finalAnswerParts) > 0 {
		finalAnswer = strings.TrimSpace(finalAnswerParts[len(finalAnswerParts)-1])
	}

	// 7. Garantia de Síntese Final Factual e Verificação pós-execução (Verifier)
	if strings.TrimSpace(finalAnswer) == "" {
		finalAnswer = f.synthesizeFallbackAnswer(runCtx, req, threadID, staticPrompt, volatileContext, executedTools)
	}
	if !requiresConf && (execPlan != nil || len(executedTools) > 0) {
		if onDelta != nil {
			_ = onDelta(ai.StreamDelta{Type: "status", ToolName: "verifier", Label: "Verificando resultado..."})
		}
		if verRes := VerifyTurnOutcome(req, execPlan, executedTools, requiresConf, finalAnswer); !verRes.Passed {
			finalAnswer = SelfCorrectVerifiedAnswer(runCtx, f.routedLLM, req, executedTools, verRes, finalAnswer)
		}
	}
	finalAnswer = domain.SanitizeUserFacingText(finalAnswer)

	if onDelta != nil {
		if !streamedText && strings.TrimSpace(finalAnswer) != "" {
			_ = onDelta(ai.StreamDelta{Type: "text", TextDelta: finalAnswer})
		}
		_ = onDelta(ai.StreamDelta{Done: true})
	}

	// 8. Persistência no ConversationStore via DefaultWriterQueue() e notificação de consolidação
	f.persistCompletedTurn(ctx, threadID, turnID, req, finalAnswer, collectedCards, executedTools, collectedReasoning, modelDisplay, startTime)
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
			LatencyMs:      time.Since(startTime).Milliseconds(),
		},
	}
	collectedEntities.ApplyToResponse(out)
	return out, nil
}

// ToolsetBridge expõe o bridge compilado do facade para reuso sem duplicação no wiring.
func (f *ADKLoopFacade) ToolsetBridge() *ToolsetBridge {
	if f == nil {
		return nil
	}
	return f.bridge
}

// GuardrailPlugin expõe o plugin de guardrails compartilhado pelo facade.
func (f *ADKLoopFacade) GuardrailPlugin() *GuardrailPlugin {
	if f == nil {
		return nil
	}
	return f.guardrail
}
