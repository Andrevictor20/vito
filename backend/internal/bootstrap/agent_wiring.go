package bootstrap

import (
	"context"
	"database/sql"
	aimemory "github.com/andrevmp/vito/backend/internal/ai/memory"
	"github.com/andrevmp/vito/backend/internal/ai/sandbox"
	"github.com/andrevmp/vito/backend/internal/ai/search"
	"github.com/andrevmp/vito/backend/internal/browser"
	"github.com/andrevmp/vito/backend/internal/calendar"
	"github.com/andrevmp/vito/backend/internal/calendar/booking"
	"github.com/andrevmp/vito/backend/internal/finance"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/integrations/gmail"
	"github.com/andrevmp/vito/backend/internal/integrations/maps"
	"github.com/andrevmp/vito/backend/internal/integrations/slack"
	"github.com/andrevmp/vito/backend/internal/integrations/telegram"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/tasks"
	"github.com/andrevmp/vito/backend/internal/utilities"
	"github.com/andrevmp/vito/backend/internal/whatsapp"
	"log"
	"os"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler"
	"github.com/andrevmp/vito/backend/internal/platform/config"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/routines/catalog"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
	"github.com/andrevmp/vito/backend/internal/spaces"
)

// AgentSubsystem encapsula os componentes da Inteligência Conversacional v2.
type AgentSubsystem struct {
	StreamHandler       *handler.AssistantStreamHandler
	MemoryHandler       *handler.MemoryHandler
	ConsolidationWorker *service.MemoryConsolidationWorker
	TraceRecorder       *ai.RingBufferTraceRecorder
	ConversationStore   *repository.ConversationStoreRepository
	MemoryHierarchy     *repository.MemoryHierarchyRepository
	AssistantEngine     service.AssistantEngine
	ContextEnricher     *service.AssistantContextEnricher
	EntityLinkRepo      *repository.EntityLinkRepository
	ToolsetRegistry     *toolsets.ToolsetsRegistry
	ADKFacade           *adkengine.ADKLoopFacade
	AIProviderHandler   *handler.AIProviderHandler
	AIProviderSvc       *service.AIProviderService
	ScopeGuard          *service.MemoryScopeGuard
	ConfGate            *service.ConfirmationGateService
	BotRepo             *routines.BotRepositorySQLite
	Catalog             *catalog.Catalog
	FinanceRepo         finance.FinanceRepository
	FinanceAnalytics    finance.FinanceAnalyticsRepository
	FinanceLimitRepo    finance.FinanceLimitRepository
	FinanceSvc          *finance.FinanceService
	FinanceLimitSvc     *finance.FinanceLimitService
	Senso               senso.DecisionEngine
	VaultSvc            *vault.VaultService
	VaultHandler        *vault.IntegrationsVaultHandler
	TelegramSvc         *telegram.TelegramBotService
	TelegramHandler     *telegram.TelegramWebhookHandler
	SlackManager        *slack.SlackSocketManager
	CommuteSvc          *maps.CommuteService
	ComposioClient      *composio.Client
	ComposioHandler     *composio.Handler
	ArtifactStore       *sandbox.ArtifactStore
	ArtifactHandler     *sandbox.ArtifactHandler
	SpacesStore         *spaces.Store
	SandboxToolset      *sandbox.SandboxToolset
}

// setupAgentSubsystem instancia e orquestra o cérebro único do assistente, ferramentas e memória.
func setupAgentSubsystem(
	cfg *config.Config,
	db *sql.DB,
	calSvc *calendar.CalendarService,
	todoSvc *tasks.TodoService,
	waSvc *whatsapp.WhatsAppService,
	gmailSvc *gmail.GmailService,
	userRepo domain.UserRepository,
	aiSettingsRepo domain.AISettingsRepository,
	triggerSvc *routines.TriggerService,
	bookingSvc *booking.BookingService,
	memoryRepo *repository.MemoryRepositorySQLite,
	waDir ...*whatsapp.WhatsAppDirectoryService,
) *AgentSubsystem {
	// 1. Repositórios e Serviços de Memória e Confirmação
	convRepo := repository.NewConversationStoreRepository(db)
	memRepo := repository.NewMemoryHierarchyRepository(db)
	entityLinkRepo := repository.NewEntityLinkRepository(db)
	finance.DecryptLegacyEncryptedFinanceRows(db, cfg.DataEncryptionKey)
	finRepo := finance.NewFinanceRepositoryWithKey(db, cfg.DataEncryptionKey)
	finAnalyticsRepo := finance.NewFinanceAnalyticsRepository(db)
	finLimitRepo := finance.NewFinanceLimitRepository(db)
	finSvc := finance.NewFinanceService(finRepo, finAnalyticsRepo)
	finLimitSvc := finance.NewFinanceLimitService(finLimitRepo, finRepo)
	confGate := service.NewConfirmationGateService(db)
	scopeGuard := service.NewMemoryScopeGuard()

	// 2. Telemetria via Ring Buffer
	traceRecorder := ai.NewRingBufferTraceRecorder(db, 200, 10*time.Second)

	// 3. 8 Domain Toolsets
	registry := toolsets.NewToolsetsRegistry()
	if calSvc != nil {
		calSvc.SetEntityLinkRepository(entityLinkRepo)
		registry.Register(calendar.NewCalendarToolsetFromService(calSvc))
	}
	if todoSvc != nil {
		todoSvc.SetEntityLinkRepository(entityLinkRepo)
		registry.Register(tasks.NewTaskPendingToolsetFromService(todoSvc))
	}
	if waSvc != nil {
		waBridge := whatsapp.NewWhatsAppConversationBridge(convRepo)
		waSvc.SetConversationBridge(waBridge)
		waSvc.SetEntityLinkRepository(entityLinkRepo)
		var directory *whatsapp.WhatsAppDirectoryService
		if len(waDir) > 0 {
			directory = waDir[0]
		}
		waTS := whatsapp.NewWhatsAppToolsetFromService(waSvc, directory)
		waTS.SetEntityLinkResolver(entityLinkRepo)
		registry.Register(waTS)
	}
	// Gmail nativo desativado — migrado 100% para Composio (multi-conta via Tool Router MCP).
	_ = gmailSvc

	var searxClient *search.SearXNGClient
	if cfg.SearXNGURL != "" {
		searxClient = search.NewSearXNGClient(cfg.SearXNGURL)
		search.SetDefaultSearXNGClient(searxClient)
	}

	searchSubagent := search.NewVerticalSearchSubagent(searxClient)
	if cfg.GeminiAPIKey != "" {
		fastSearchModel := cfg.GeminiFastModel
		if fastSearchModel == "" {
			fastSearchModel = cfg.GeminiModel
		}
		searchSubagent.SetGeminiConfig(cfg.GeminiAPIKey, fastSearchModel, "")
	}
	browserMgr := browser.NewSessionManager(browser.SessionConfig{
		CDPURL:   cfg.BrowserCDPURL,
		CDPToken: cfg.BrowserCDPToken,
	})
	registry.Register(browser.NewBrowserToolset(browserMgr))
	webReaderSvc := search.NewWebReaderService(nil)
	if browserMgr.Enabled() {
		webReaderSvc.SetBrowserFallback(func(ctx context.Context, targetURL string) (*search.WebPageContent, error) {
			title, md, finalURL, err := browserMgr.ReadPageSnapshot(ctx, targetURL)
			if err != nil {
				return nil, err
			}
			if finalURL == "" {
				finalURL = targetURL
			}
			return &search.WebPageContent{
				URL:       finalURL,
				Title:     title,
				Markdown:  md,
				Source:    "cdp_browser",
				FetchedAt: time.Now(),
			}, nil
		})
	}
	search.SetDefaultWebReader(webReaderSvc)
	searchTS := toolsets.NewSearchToolset(searchSubagent)
	searchTS.SetWebReader(webReaderSvc)
	registry.Register(searchTS)
	registry.Register(booking.NewMeetingBookingToolsetFromService(bookingSvc))
	botTS := routines.NewBotTriggerToolsetFromService(triggerSvc)
	var (
		botRepo *routines.BotRepositorySQLite
		botCat  *catalog.Catalog
	)
	if db != nil {
		botRepo = routines.NewBotRepository(db)
		var catErr error
		botCat, catErr = catalog.LoadDefaultCatalog()
		if catErr != nil {
			log.Printf("⚠️ [Bots] Falha ao carregar catálogo de bots: %v", catErr)
		}
		botTS.SetBotRepository(botRepo, botCat)
	}
	registry.Register(botTS)
	if finRepo != nil {
		finToolset := finance.NewFinanceToolset(finSvc, finRepo)
		finToolset.SetLimitService(finLimitSvc)
		finToolset.SetADKToolsV2(db)
		registry.Register(finToolset)
	} else {
		registry.Register(finance.NewFinanceToolset(nil))
	}
	if memoryRepo != nil {
		registry.Register(toolsets.NewMemoryProfileToolset(memoryRepo))
	} else {
		registry.Register(toolsets.NewMemoryProfileToolset())
	}
	var waRepoForSettings domain.WhatsAppRepository
	if waSvc != nil {
		waRepoForSettings = waSvc.Repo()
	}
	appSettingsTS := toolsets.NewAppSettingsToolset(aiSettingsRepo, waRepoForSettings)
	if db != nil {
		appSettingsTS.SetNotificationRepo(repository.NewNotificationsInboxRepository(db))
		appSettingsTS.SetComplianceRepo(repository.NewStoreComplianceRepository(db))
	}
	registry.Register(appSettingsTS)
	// Google Drive/Docs/Sheets nativos desativados — migrados 100% para Composio.
	intRT := setupIntegrationsSubsystem(cfg, db, scopeGuard, registry)

	// 4. Pool de Modelos ADK v2 do Servidor (divisão por papel: fast + reasoning + OpenRouter + Groq)
	serverPool := buildADKServerPool(cfg)

	// 5. Enriquecimento cognitivo e memória
	coreProfileRepo := repository.NewCoreProfileRepository(db)
	contextEnricher := service.NewAssistantContextEnricher(
		userRepo,
		aiSettingsRepo,
		coreProfileRepo,
		memoryRepo,
		calSvc,
		todoSvc,
		triggerSvc,
	)
	contextEnricher.SetMemoryHierarchyRepository(memRepo)
	contextEnricher.SetFinanceSnapshotProvider(finance.NewSQLiteFinanceSnapshotProvider(finRepo))
	contextEnricher.SetEntityLinkRepository(entityLinkRepo)
	if memoryRepo != nil {
		contextEnricher.SetImplicitFeedbackService(service.NewImplicitFeedbackService(memoryRepo))
	}

	// 6. Worker de Consolidação com debounce de 150s + aimemory.SQLiteMemoryService Híbrido (FTS5 + Embeddings 036)
	sensoEng, sensoErr := senso.LoadOrNoop(os.Getenv("SENSO_MODEL_PATH"))
	if sensoErr != nil {
		log.Printf("⚠️ [VITO SENSO v5] Binário ausente/inválido: %v — mantendo fluxo ADK padrão", sensoErr)
	} else if sensoEng.Ready() {
		adkengine.SetEffortClassifier(adkengine.NewSensoEffortClassifier(sensoEng))
		log.Printf("⚡ [VITO SENSO v5] Motor único carregado com sucesso")
	}

	embedder := aimemory.BuildGenaiEmbedder(cfg.GeminiAPIKey)
	sqliteMemorySvc := aimemory.NewSQLiteMemoryService(memoryRepo, memRepo, embedder)
	if sensoEng != nil && sensoEng.Ready() {
		sqliteMemorySvc.UseSensoEmbedder(sensoEng)
	}
	consolidationWorker := service.NewMemoryConsolidationWorker(convRepo, memRepo, 150*time.Second)
	consolidationWorker.SetFactRepository(memoryRepo, embedder)
	confGate.SetFeedbackRecorder(consolidationWorker)

	// 6.4 Provedores BYOK & Resolução de Modelos (§2-§5)
	aiProviderRT := setupAIProviderSubsystem(cfg, db, aiSettingsRepo, convRepo)
	registry.Register(utilities.NewDailyUtilitiesToolset(
		nil,
		nil,
		todoSvc,
		utilities.NewImageGenerator(aiProviderRT.Registry, nil),
	))
	spacesStore := spaces.NewStore(db, db, spaces.NewBroker())
	artifactStore := sandbox.NewArtifactStore(db, cfg.PublicBaseURL)
	artifactHandler := sandbox.NewArtifactHandler(artifactStore)
	sandboxTS := sandbox.NewSandboxToolset(sandbox.DefaultConfigFromEnv())
	sandboxTS.SetArtifactStore(artifactStore)
	sandboxTS.SetSpacesStore(spacesStore, cfg.PublicBaseURL)
	registry.Register(sandboxTS)

	proactiveBridge := service.NewProactiveConversationBridge(convRepo)
	bgTasks := adkengine.NewBackgroundTaskManager(proactiveBridge, traceRecorder)
	if db != nil {
		bgTasks.SetCheckpointDB(db)
		if n, recErr := bgTasks.RecoverInterruptedTasks(context.Background()); recErr == nil && n > 0 {
			log.Printf("♻️ [BackgroundTasks] %d tarefa(s) interrompida(s) recuperada(s) do SQLite", n)
		}
	}

	// 6.5 Motor Google ADK Go v2 (ADKLoopFacade) plugado ao WhatsAppService, HTTP e Voz
	var assistantEngine service.AssistantEngine
	privacyRepo := repository.NewStoreComplianceRepository(db)
	intCtxBuilder := newConnectedIntegrationsContextBuilder(intRT.VaultSvc, intRT.ComposioClient)
	if intRT.ComposioClient != nil && intRT.ComposioClient.IsConfigured() && db != nil {
		intCtxBuilder.PrewarmAsync(db)
	}
	if db != nil {
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
			defer cancel()
			_ = database.ExecuteQueuedWrite(ctx, func() error {
				_, err := db.ExecContext(ctx, `DELETE FROM ai_traces WHERE created_at < datetime('now', '-30 days')`)
				return err
			})
		}()
	}
	adkFacade, adkErr := adkengine.NewADKLoopFacade(adkengine.FacadeConfig{
		ServerPool:          serverPool,
		Registry:            registry,
		ScopeGuard:          scopeGuard,
		ConfirmationGate:    confGate,
		ConvRepo:            convRepo,
		TraceRecorder:       traceRecorder,
		UserRepo:            userRepo,
		AISettingsRepo:      aiSettingsRepo,
		PrivacyChecker:      privacyRepo,
		ContextEnricher:     contextEnricher,
		RoutineContext:      routines.NewRoutineContextBuilder(botRepo, triggerSvc, botCat),
		IntegrationsContext: intCtxBuilder,
		ConsolidationWorker: consolidationWorker,
		MemoryService:       sqliteMemorySvc,
		ModelResolver:       aiProviderRT.Resolver,
		AIProviderRepo:      aiProviderRT.Repo,
		UserRegistry:        aiProviderRT.Registry,
		Senso:               sensoEng,
		BackgroundTasks:     bgTasks,
		ProactiveBridge:     proactiveBridge,
		ArtifactStore:       artifactStore,
	})
	if adkErr == nil && adkFacade != nil {
		consolidationWorker.SetSemanticExtractor(aimemory.NewADKMemoryExtractor(adkFacade.RoutedLLM()))
		searchTS.SetDeepResearcher(adkengine.NewDeepResearchWorkflow(adkFacade.RoutedLLM(), searchSubagent, webReaderSvc))
		assistantEngine = adkFacade
		if waSvc != nil {
			waSvc.SetAgentLoop(adkFacade)
		}
		if intRT.TelegramSvc != nil {
			intRT.TelegramSvc.SetAssistantEngine(adkFacade)
		}
		if intRT.SlackManager != nil {
			intRT.SlackManager.SetAssistantEngine(adkFacade)
		}
		log.Println("🧠 [Google ADK v2] Motor ADKLoopFacade inicializado e conectado aos canais Mobile, Desktop, Voz e WhatsApp.")
	} else if adkErr != nil {
		log.Printf("⚠️ [Google ADK v2] Falha ao inicializar ADKLoopFacade: %v", adkErr)
	}

	// 7. Handlers HTTP REST e SSE
	streamHandler := handler.NewAssistantStreamHandler(assistantEngine)
	streamHandler.SetBackgroundTasks(bgTasksAdapter{mgr: bgTasks})
	memoryHandler := handler.NewMemoryHandler(memRepo)
	memoryHandler.SetFactRepository(memoryRepo, embedder)

	return &AgentSubsystem{
		StreamHandler:       streamHandler,
		MemoryHandler:       memoryHandler,
		ConsolidationWorker: consolidationWorker,
		TraceRecorder:       traceRecorder,
		ConversationStore:   convRepo,
		MemoryHierarchy:     memRepo,
		AssistantEngine:     assistantEngine,
		ContextEnricher:     contextEnricher,
		EntityLinkRepo:      entityLinkRepo,
		ToolsetRegistry:     registry,
		ADKFacade:           adkFacade,
		AIProviderHandler:   aiProviderRT.Handler,
		AIProviderSvc:       aiProviderRT.Service,
		ScopeGuard:          scopeGuard,
		ConfGate:            confGate,
		BotRepo:             botRepo,
		Catalog:             botCat,
		FinanceRepo:         finRepo,
		FinanceAnalytics:    finAnalyticsRepo,
		FinanceLimitRepo:    finLimitRepo,
		FinanceSvc:          finSvc,
		FinanceLimitSvc:     finLimitSvc,
		Senso:               sensoEng,
		VaultSvc:            intRT.VaultSvc,
		VaultHandler:        intRT.VaultHandler,
		TelegramSvc:         intRT.TelegramSvc,
		TelegramHandler:     intRT.TelegramHandler,
		SlackManager:        intRT.SlackManager,
		CommuteSvc:          intRT.CommuteSvc,
		ComposioClient:      intRT.ComposioClient,
		ComposioHandler:     intRT.ComposioHandler,
		ArtifactStore:       artifactStore,
		ArtifactHandler:     artifactHandler,
		SpacesStore:         spacesStore,
		SandboxToolset:      sandboxTS,
	}
}

type bgTasksAdapter struct {
	mgr *adkengine.BackgroundTaskManager
}

func (a bgTasksAdapter) ListUserTasks(userID string) any {
	if a.mgr == nil {
		return []adkengine.BackgroundTaskInfo{}
	}
	return a.mgr.ListByUser(userID)
}
