package adkengine

import (
	"context"
	"fmt"
	"time"

	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/runner"
	"google.golang.org/adk/v2/session/compaction"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/fastpath"
	aimemory "github.com/andrevmp/vito/backend/internal/ai/memory"
	"github.com/andrevmp/vito/backend/internal/ai/sandbox"
	"github.com/andrevmp/vito/backend/internal/ai/senso"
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
	Senso               senso.DecisionEngine
	BackgroundTasks     *BackgroundTaskManager
	ProactiveBridge     ProactiveContextProvider
	ArtifactStore       *sandbox.ArtifactStore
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
	directRunners       map[string]*runner.Runner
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
			CompactionInterval: 6,
			OverlapSize:        1,
			TokenThreshold:     8000,
			EventRetentionSize: 6,
		},
	}
	if cfg.MemoryService != nil {
		runnerCfg.MemoryService = cfg.MemoryService
	}
	r, err := runner.New(runnerCfg)
	if err != nil {
		return nil, fmt.Errorf("falha ao inicializar adk/v2/runner.Runner: %w", err)
	}

	directRunners := make(map[string]*runner.Runner, 4)
	directTargets := []struct {
		name string
		ag   agent.Agent
	}{
		{"vito_routine_agent", topology.RoutineAgent},
		{"vito_comms_agent", topology.CommsAgent},
		{"vito_finance_agent", topology.FinanceAgent},
		{"vito_workspace_agent", topology.WorkspaceAgent},
	}
	for _, target := range directTargets {
		if target.ag == nil {
			continue
		}
		dCfg := runnerCfg
		dCfg.Agent = target.ag
		if dr, drErr := runner.New(dCfg); drErr == nil {
			directRunners[target.name] = dr
		}
	}

	var fpRouter *fastpath.Router
	var semCache *aimemory.SemanticCache
	if cfg.Senso != nil && cfg.Senso.Ready() {
		fpRouter = fastpath.NewRouter(cfg.Senso, cfg.Registry, cfg.ScopeGuard)
		semCache = buildSensoSemanticCache(cfg.Senso)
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
		directRunners:       directRunners,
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

// SetSenso conecta ou atualiza o motor unificado Vito Senso v5 e ativa o Fast-Path 0-LLM.
func (f *ADKLoopFacade) SetSenso(engine senso.DecisionEngine) {
	if f == nil {
		return
	}
	f.cfg.Senso = engine
	if engine != nil && engine.Ready() {
		f.fastPath = fastpath.NewRouter(engine, f.cfg.Registry, f.cfg.ScopeGuard)
		f.semanticCache = buildSensoSemanticCache(engine)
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
