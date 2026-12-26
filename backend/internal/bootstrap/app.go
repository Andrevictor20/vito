package bootstrap

import (
	"context"
	"errors"
	"github.com/andrevmp/vito/backend/internal/ai/voice"
	"github.com/andrevmp/vito/backend/internal/calendar"
	"github.com/andrevmp/vito/backend/internal/calendar/booking"
	"github.com/andrevmp/vito/backend/internal/calendar/meeting"
	"github.com/andrevmp/vito/backend/internal/calendar/p2p"
	"github.com/andrevmp/vito/backend/internal/calendar/providers"
	calsync "github.com/andrevmp/vito/backend/internal/calendar/sync"
	"github.com/andrevmp/vito/backend/internal/finance"
	"github.com/andrevmp/vito/backend/internal/integrations/gmail"
	"github.com/andrevmp/vito/backend/internal/integrations/gworkspace"
	bots "github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/tasks"
	"github.com/andrevmp/vito/backend/internal/whatsapp"
	waauth "github.com/andrevmp/vito/backend/internal/whatsapp/auth"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/ai/turns"
	"github.com/andrevmp/vito/backend/internal/ai/uiblocks"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/config"
	"github.com/andrevmp/vito/backend/internal/platform/logging"
	"github.com/andrevmp/vito/backend/internal/proactive"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/server"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/google/uuid"
)

func Run() {
	applyMemoryLimit()
	cfg := config.Load()
	if err := cfg.Validate(); err != nil {
		log.Fatalf("❌ Falha crítica de segurança na configuração: %v", err)
	}
	logging.Setup(cfg.Environment)
	startOptionalPprof()

	// 1. Conexão ao SQLite (dual-pool WriteDB/ReadDB), manutenção e backup criptografado
	dbPair, bkpMgr, cleanupDB := initDatabaseWithMaintenance(cfg)
	defer cleanupDB()
	db := dbPair.Write

	// 2. Repositórios
	userRepo := repository.NewUserRepository(db)
	eventRepo := calendar.NewEventRepository(db)
	todoRepo := tasks.NewTodoRepository(db)
	memoryRepo := repository.NewMemoryRepository(db)
	notifRepo := repository.NewDeviceTokenRepository(db)
	triggerRepo := bots.NewTriggerRepository(db)
	briefingRepo := repository.NewBriefingRepository(db)
	aiSettingsRepo := repository.NewAISettingsRepository(db)
	pendingRepo := tasks.NewPendingRepository(db)
	bookingRepo := booking.NewBookingRepositorySQLite(db)
	meetingRepo := meeting.NewMeetingRepositorySQLite(db)
	p2pRepo := p2p.NewP2PInviteRepositorySQLite(db)
	chatRepo := repository.NewChatRepository(db)

	// 3. Provedores de IA & Serviços
	sessionRepo := repository.NewSessionRepository(db)
	authSvc := service.NewAuthService(userRepo, cfg.JWTSecret)
	authSvc.SetSessionRepository(sessionRepo)
	calSvc := calendar.NewCalendarService(eventRepo)
	todoSvc := tasks.NewTodoService(todoRepo)
	notifSvc := service.NewNotificationService(notifRepo)
	triggerSvc := bots.NewTriggerService(triggerRepo)
	pendingSvc := tasks.NewPendingService(pendingRepo)
	// Ciclo 2 §8.4: correção manual rápida vira learned_preference (opt-out via VITO_DISABLE_IMPLICIT_FEEDBACK=1).
	if os.Getenv("VITO_DISABLE_IMPLICIT_FEEDBACK") == "1" {
		service.ImplicitFeedbackDisabled = true
	}
	service.ImplicitFeedbackHook = func(userID, insight string) {
		_ = memoryRepo.Create(&domain.Memory{
			ID:         uuid.New().String(),
			UserID:     userID,
			Category:   "learned_preference",
			Content:    insight,
			Importance: 4,
			Confidence: 0.85,
			CreatedAt:  time.Now().UTC(),
			UpdatedAt:  time.Now().UTC(),
		})
	}

	syncRepo := calsync.NewCalendarSyncRepository(db)
	syncSvc := calsync.NewCalendarSyncService(syncRepo, eventRepo, cfg.DataEncryptionKey)
	googleCalCfg := providers.GoogleConfig{
		ClientID:     cfg.GoogleClientID,
		ClientSecret: cfg.GoogleClientSecret,
		RedirectURI:  cfg.GoogleRedirectURL,
	}
	syncSvc.RegisterProvider(providers.NewGoogleProvider(googleCalCfg))
	syncSvc.RegisterProvider(providers.NewAppleCalDAVProvider(providers.AppleCalDAVConfig{}))
	syncSvc.RegisterProvider(providers.NewOutlookSyncProvider(cfg.MicrosoftClientID, cfg.MicrosoftClientSecret, nil))
	calSvc.SetSyncPusher(syncSvc)

	// Worker em segundo plano para lembretes de compromissos (iniciado após wiring cognitivo)
	reminderWorker := calendar.NewReminderWorker(eventRepo, notifSvc, 15*time.Minute)

	// Worker em segundo plano para vigília autônoma de bots/disparadores (motor ADK v2 conectado via BotRunner)
	triggerWorker := bots.NewTriggerWorker(triggerRepo, notifSvc, &bots.DefaultTriggerEvaluator{}, 1*time.Minute)
	// Delta gate pré-IA (§9.3) e fast-path de preço-alvo (Fase 1).
	triggerWorker.SetDeltaFetcher(func(fetchCtx context.Context, t *domain.Trigger) ([]string, []string, error) {
		return fetchTriggerDelta(fetchCtx, triggerRepo, t)
	})
	triggerWorker.SetPriceFetcher(fetchTriggerPrice)

	// Worker em segundo plano para briefing matinal proativo (ADK CrossDomainBriefingWorkflow conectado em wireCognitiveRuntime)
	morningBriefingWorker := service.NewMorningBriefingWorker(briefingRepo, eventRepo, todoRepo, userRepo, notifSvc, 1*time.Minute)

	// Worker em segundo plano para lembretes de pendências (nudge diário)
	pendingNudgeWorker := tasks.NewPendingNudgeWorker(pendingRepo, userRepo, notifSvc, 1*time.Minute)

	// Worker em segundo plano para lembretes de tarefas com prazo
	todoReminderWorker := tasks.NewTodoReminderWorker(todoRepo, notifSvc, 15*time.Minute)

	// Worker em segundo plano para limpeza de contas placeholder órfãs (@vito.local)
	// criadas por logins de WhatsApp — libera o número de telefone de terceiros.
	accountCleanupSvc := service.NewAccountCleanupService(userRepo, sessionRepo, eventRepo, todoRepo, memoryRepo)
	accountCleanupWorker := service.NewAccountCleanupWorker(accountCleanupSvc, 15*time.Minute)
	accountCleanupWorker.Start()
	defer accountCleanupWorker.Stop()

	// Worker em segundo plano para consolidação comportamental noturna (§8.4 ciclo 3)
	behavioralWorker := service.NewBehavioralWorker(todoRepo, eventRepo, memoryRepo)

	// Worker em segundo plano para resumos executivos (diário, semanal e mensal)
	executiveSummaryWorker := service.NewExecutiveSummaryWorker(db, userRepo, notifSvc, 1*time.Minute)

	googleAuthCfg := service.GoogleAuthConfig{
		ClientID:       cfg.GoogleClientID,
		ClientSecret:   cfg.GoogleClientSecret,
		RedirectURL:    cfg.GoogleRedirectURL,
		JWTSecret:      cfg.JWTSecret,
		AllowedOrigins: cfg.AllowedOrigins(),
	}
	googleAuthSvc := service.NewGoogleAuthService(googleAuthCfg, userRepo, authSvc, syncSvc)

	// Transcritor de voz (Groq Whisper primário + Gemini Audio fallback resiliente)
	var whisperTranscriber voice.AudioTranscriber
	if cfg.GroqAPIKey != "" {
		whisperTranscriber = voice.NewGroqWhisper(cfg.GroqAPIKey)
		log.Println("🎙️ [Audio Whisper] Groq Whisper Large v3 ativado para transcrição de voz.")
	}
	if cfg.GeminiAPIKey != "" {
		geminiTranscriber := voice.NewGeminiAudioTranscriber(cfg.GeminiAPIKey)
		whisperTranscriber = voice.NewCascadeAudioTranscriber(whisperTranscriber, geminiTranscriber)
		log.Println("🎙️ [Audio Transcriber] Fallback Gemini Audio ativado para transcrição.")
	}

	// 5. Handlers HTTP
	authHandler := handler.NewAuthHandler(authSvc, userRepo)
	googleAuthHandler := handler.NewGoogleAuthHandler(googleAuthSvc, authSvc)
	calHandler := calendar.NewCalendarHandler(calSvc)
	todoHandler := tasks.NewTodoHandler(todoSvc)
	notifHandler := handler.NewNotificationHandler(notifSvc)
	syncHandler := calsync.NewCalendarSyncHandler(syncSvc)
	briefingHandler := handler.NewBriefingHandler(briefingRepo)
	aiSettingsHandler := handler.NewAISettingsHandler(aiSettingsRepo)
	pendingHandler := tasks.NewPendingHandler(pendingSvc)

	linkShortener := service.NewShortIoShortenerService(cfg.ShortIoAPIKey, cfg.ShortIoDomain, cfg.PublicBaseURL)
	turnstileValidator := service.NewTurnstileValidator(cfg.TurnstileSecretKey)
	bookingSvc := booking.NewBookingService(bookingRepo, eventRepo, userRepo, notifSvc, linkShortener, turnstileValidator, cfg.PublicBaseURL)
	bookingSvc.SetSyncPusher(syncSvc)
	bookingHandler := booking.NewBookingHandler(bookingSvc)

	emailSvc := service.NewEmailService(cfg.SMTPHost, cfg.SMTPPort, cfg.SMTPUser, cfg.SMTPPassword, cfg.SMTPFrom)
	bookingSvc.SetEmailService(emailSvc)

	meetingSvc := meeting.NewMeetingService(meetingRepo, eventRepo, notifSvc, linkShortener, cfg.PublicBaseURL)
	meetingSvc.SetUserRepository(userRepo)
	meetingSvc.SetSyncPusher(syncSvc)
	meetingSvc.SetEmailService(emailSvc)
	meetingHandler := meeting.NewMeetingHandler(meetingSvc)

	waRepo := whatsapp.NewWhatsAppRepository(db)

	p2pSvc := p2p.NewP2PMeetingService(p2pRepo, userRepo, calSvc, notifSvc)
	p2pHandler := p2p.NewP2PMeetingHandler(p2pSvc, userRepo, waRepo)

	chatSvc := service.NewChatService(chatRepo)
	chatHandler := handler.NewChatHandler(chatSvc)

	waClient, meowMgr, waErr := initWhatsAppClient(cfg)
	if waErr != nil {
		log.Fatalf("❌ Falha crítica ao inicializar engine WhatsApp (whatsmeow): %v", waErr)
	}
	if meowMgr != nil {
		defer func() { _ = meowMgr.Close() }()
	}
	waSvc := whatsapp.NewWhatsAppService(whatsapp.WhatsAppServiceConfig{}, waRepo, waClient)
	waSvc.SetNotificationSender(notifSvc)
	waSvc.SetUserRepo(userRepo)
	if whisperTranscriber != nil {
		waSvc.SetAudioTranscriber(whisperTranscriber)
	}

	// Elo de VISÃO para o enriquecimento da mídia do histórico via ADK v2 (OpenRouter).
	var mediaVision ai.ImageDescriber
	if cfg.OpenRouterAPIKey != "" {
		mediaVision = adkengine.NewOpenRouterADKImageDescriber(cfg.OpenRouterAPIKey, cfg.WhatsAppMediaVisionModel)
		log.Printf("🖼️ [AI Provider] Visão do histórico do WhatsApp via ADK (%s).", cfg.WhatsAppMediaVisionModel)
	}

	// Assistente de WhatsApp: contexto, diretório de contatos, backfill e enriquecimento de mídia.
	waWiring := setupWhatsAppAssistant(cfg, db, waRepo, waClient, waSvc, notifSvc, accountCleanupWorker, mediaVision, whisperTranscriber)
	if meowMgr != nil {
		whatsapp.BindMeowManager(waSvc, meowMgr)
		if err := meowMgr.Start(context.Background()); err != nil {
			log.Printf("⚠️ [Whatsmeow] falha ao iniciar sessões persistidas: %v", err)
		}
	}
	if waWiring.BackfillWorker != nil {
		defer waWiring.BackfillWorker.Stop()
	}
	if waWiring.MediaWorker != nil {
		defer waWiring.MediaWorker.Stop()
	}

	whatsappHandler := whatsapp.NewWhatsAppHandler(waSvc)
	whatsappHandler.SetContextService(waWiring.ContextSvc)
	whatsappHandler.SetDirectoryService(waWiring.Directory)
	whatsappHandler.SetMediaEnricher(waWiring.MediaEnricher)
	whatsappHandler.SetContactsCache(waWiring.ContactsCache, "")
	whatsappHandler.SetContactRepository(waWiring.ContactRepo)
	if bkpMgr != nil {
		// "Limpar histórico" invalida os snapshots: as cópias criptografadas
		// também continham as mensagens apagadas.
		whatsappHandler.SetBackupManager(bkpMgr)
	}
	// Gmail Conector & Scanner + Google Workspace (Docs, Sheets & Drive)
	gmailRepo := gmail.NewGmailRepository(db)
	gmailSvc := gmail.NewGmailService(gmailRepo, cfg.DataEncryptionKey, cfg.GoogleClientID, cfg.GoogleClientSecret)
	googleAuthSvc.SetGmailRepository(gmailRepo, cfg.DataEncryptionKey)
	workspaceStore := gworkspace.NewTokenStore(db, cfg.DataEncryptionKey, cfg.GoogleClientID, cfg.GoogleClientSecret)
	googleAuthSvc.SetWorkspaceConnector(workspaceStore)

	// WhatsApp Passwordless Login OTP
	waAuthRepo := waauth.NewWhatsAppAuthRepository(db)
	waAuthSvc := waauth.NewWhatsAppAuthService(waAuthRepo, userRepo, authSvc, waClient, "vito_system", cfg.JWTSecret)
	waAuthSvc.SetWhatsAppRepo(waRepo)
	whatsappAuthHandler := waauth.NewWhatsAppAuthHandler(waAuthSvc)

	// Síntese de voz: Gemini TTS nativo (Google AI Studio) como motor primário
	// com fallback em cascata para sintetizador neural pt-BR via HTTP.
	var synth voice.TTSSynthesizer = voice.NewNeuralHTTPTTSSynthesizer()
	if cfg.GeminiAPIKey != "" {
		geminiSynth := voice.NewGeminiTTSProvider(cfg.GeminiAPIKey, cfg.GeminiModel)
		synth = voice.NewCascadeTTSSynthesizer(geminiSynth, synth)
		log.Printf("🗣️ [TTS] Síntese de voz Gemini TTS ativada (modelo=%s, voz=%s) com fallback neural pt-BR.", cfg.GeminiModel, cfg.TTSVoice)
	} else {
		log.Printf("⚠️ [TTS] Gemini API Key não configurada; usando sintetizador neural HTTP pt-BR.")
	}
	ttsSvc := voice.NewTTSService(synth, cfg.TTSCacheDir, cfg.TTSVoice)
	voiceTTSHandler := handler.NewVoiceTTSHandler(ttsSvc)
	if cfg.GeminiAPIKey != "" {
		voiceTTSHandler.SetGeminiAPIKey(cfg.GeminiAPIKey)
	}

	// 5.5 Inteligência Conversacional v2 (Loop de Agente, Toolsets e Memória Hierárquica)
	agentSys := setupAgentSubsystem(cfg, db, calSvc, todoSvc, waSvc, gmailSvc, userRepo, aiSettingsRepo, triggerSvc, bookingSvc, memoryRepo, waWiring.Directory)
	if agentSys.FinanceSvc != nil {
		agentSys.FinanceSvc.SetCalendarPusher(syncSvc)
		gmailSvc.SetOnBillsScanned(func(scanCtx context.Context, uid string, bills []domain.ScannedBill) {
			_, _ = agentSys.FinanceSvc.IngestScannedBills(scanCtx, uid, "GMAIL", bills)
		})
	}
	if agentSys.AssistantEngine != nil {
		todoHandler.SetAssistantEngine(agentSys.AssistantEngine)
	}
	if agentSys.StreamHandler != nil && notifSvc != nil {
		agentSys.StreamHandler.SetPushNotifier(notifSvc)
	}
	if agentSys.StreamHandler != nil {
		if whisperTranscriber != nil {
			agentSys.StreamHandler.SetTranscriber(whisperTranscriber)
		}
		agentSys.StreamHandler.SetTTSService(ttsSvc)
	}
	if agentSys.TelegramSvc != nil && whisperTranscriber != nil {
		agentSys.TelegramSvc.SetTranscriber(whisperTranscriber)
	}
	defer agentSys.TraceRecorder.Close()
	defer agentSys.ConsolidationWorker.Stop()

	spendingLimitEval := finance.NewSpendingLimitEvaluator(agentSys.FinanceLimitRepo, nil)
	financeHandler := finance.NewFinanceHandler(agentSys.FinanceSvc)
	financeLimitHandler := finance.NewFinanceLimitHandler(agentSys.FinanceLimitSvc)
	financeAnalyticsHandler := finance.NewFinanceAnalyticsHandler(agentSys.FinanceSvc)
	pluggyWebhookHandler := finance.NewPluggyWebhookHandler(agentSys.FinanceRepo, notifSvc, cfg.PluggyWebhookSecret, cfg.PublicBaseURL)

	// Injeta ponte proativa e governança cognitiva (Ondas 2 e 3: AttentionBudget, CrossDomainBriefing e EntityLinks)
	proactiveBridge := service.NewProactiveConversationBridge(agentSys.ConversationStore)
	morningBriefingWorker.SetProactiveBridge(proactiveBridge)
	triggerWorker.SetProactiveNotifier(func(ctx context.Context, userID, triggerID, _, message string) error {
		return proactiveBridge.RecordRoutineNotification(ctx, userID, triggerID, message)
	})
	cognitiveRes := wireCognitiveRuntime(CognitiveRuntimeConfig{
		DB: db, EventRepo: eventRepo, NotifSvc: notifSvc, PendingSvc: pendingSvc,
		ReminderWorker: reminderWorker, TodoReminderWorker: todoReminderWorker,
		PendingNudgeWorker: pendingNudgeWorker, ExecutiveSummaryWorker: executiveSummaryWorker,
		TriggerWorker: triggerWorker, MorningBriefingWorker: morningBriefingWorker,
		BehavioralWorker: behavioralWorker, AgentSys: agentSys,
		FinanceRepo: agentSys.FinanceRepo, FinanceSvc: agentSys.FinanceSvc,
		SpendingLimitEval: spendingLimitEval, WhatsAppSvc: waSvc,
	})
	botHandler, botRunner := setupBotSubsystem(db, triggerRepo, notifSvc, cognitiveRes.BudgetSvc, agentSys)
	if botRunner != nil {
		triggerWorker.SetEvaluator(botRunner)
	}
	inboxSys := setupInboxComplianceSubsystem(db, cognitiveRes.BudgetSvc, agentSys, todoRepo)
	if inboxSys.StoreComplianceSvc != nil {
		inboxSys.StoreComplianceSvc.SetOnAccountDeleteScheduled(func(_ context.Context, uid string) {
			_ = finance.PurgeUserReceiptsDir(db, uid)
		})
	}

	if agentSys.CommuteSvc != nil {
		reminderWorker.SetCommuteEvaluator(agentSys.CommuteSvc)
	}
	if agentSys.SlackManager != nil {
		agentSys.SlackManager.Start()
		defer agentSys.SlackManager.Stop()
	}

	// Inicia workers proativos somente após AttentionBudgetService e inboxRecorder estarem conectados.
	reminderWorker.Start()
	defer reminderWorker.Stop()
	triggerWorker.Start()
	defer triggerWorker.Stop()
	morningBriefingWorker.Start()
	defer morningBriefingWorker.Stop()
	pendingNudgeWorker.Start()
	defer pendingNudgeWorker.Stop()
	todoReminderWorker.Start()
	defer todoReminderWorker.Stop()
	behavioralWorker.Start(func() []string {
		ids, err := userRepo.ListIDs()
		if err != nil {
			return nil
		}
		return ids
	})
	defer behavioralWorker.Stop()
	executiveSummaryWorker.Start()
	defer executiveSummaryWorker.Stop()

	// Handler de voz bidirecional conectado ao motor ADK, TTS e Gemini 4 Live
	voiceStreamHandler := handler.NewVoiceStreamHandler()
	if agentSys.AssistantEngine != nil {
		voiceStreamHandler.SetAgentLoop(agentSys.AssistantEngine)
		voiceStreamHandler.SetAudioServices(whisperTranscriber, ttsSvc)
		voiceStreamHandler.SetAISettingsRepository(aiSettingsRepo)
	}
	if cfg.GeminiAPIKey != "" {
		voiceStreamHandler.SetGeminiAPIKey(cfg.GeminiAPIKey)
	}
	if agentSys.ConversationStore != nil {
		voiceStreamHandler.SetConversationStore(agentSys.ConversationStore)
	}

	if agentSys.AIProviderSvc != nil {
		chatHandler.SetAIProviderService(agentSys.AIProviderSvc)
	}
	if agentSys.ConversationStore != nil {
		chatHandler.SetConversationStore(agentSys.ConversationStore)
	}
	if agentSys.TraceRecorder != nil {
		chatHandler.SetTraceRecorder(agentSys.TraceRecorder)
	}

	// Plano 03 (Vito 2.0): Grafo Leve, EventBus, LoopCloser SSE, AttentionGatekeeper, Feed do Vito e Rotinas 2.0
	graphRepo := proactive.NewGraphRepo(db)
	blockSSE := proactive.NewBlockEventBroadcaster()
	eventBus := proactive.NewEventBus()
	loopCloser := proactive.NewLoopCloser(graphRepo, blockSSE.Emit)
	eventBus.Subscribe(loopCloser.HandleEvent)
	feedSvc := proactive.NewFeedService(db)
	gatekeeper := proactive.NewAttentionGatekeeper(60 * time.Second)
	gatekeeper.SetFlushCallback(func(uid string, batch []proactive.CandidateAlert, digest string) {
		if notifSvc != nil && digest != "" {
			_, _ = notifSvc.SendPushToUser(uid, "Resumo do Vito", digest, "high", map[string]interface{}{"route": "feed"})
		}
	})
	if cognitiveRes.BudgetSvc != nil {
		cognitiveRes.BudgetSvc.SetGatekeeperFunc(func(cand service.AttentionCandidate) (string, int, bool, bool) {
			now := cand.Now
			if now.IsZero() {
				now = time.Now().UTC()
			}
			kind := proactive.KindInformative
			switch cand.Urgency {
			case "critical":
				kind = proactive.KindRoutineCritical
			case "high":
				kind = proactive.KindApprovalDue
			case "normal":
				kind = proactive.KindReplyNeeded
			}
			inMeeting := false
			if eventRepo != nil && cand.UserID != "" {
				if evs, err := eventRepo.ListByUser(cand.UserID, now.Add(-1*time.Hour), now.Add(1*time.Hour)); err == nil {
					for _, ev := range evs {
						if !now.Before(ev.StartAt.UTC()) && now.Before(ev.EndAt.UTC()) {
							inMeeting = true
							break
						}
					}
				}
			}
			hr := now.In(time.FixedZone("BRT", -3*3600)).Hour()
			inQuiet := hr >= 22 || hr < 7
			var prefWeight float64
			var prefMuted bool
			if p, err := feedSvc.GetPreference(context.Background(), cand.UserID, cand.Category); err == nil && p != nil {
				prefWeight = p.Weight
				prefMuted = p.Muted
			}
			d := gatekeeper.Evaluate(proactive.CandidateAlert{
				UserID:            cand.UserID,
				Kind:              kind,
				Topic:             cand.Category,
				Title:             cand.Title,
				Body:              cand.Body,
				InMeetingNow:      inMeeting,
				InQuietHours:      inQuiet,
				PrefWeight:        prefWeight,
				PrefMuted:         prefMuted,
				CriticalAlarmFlag: cand.Category == "critical_alarm" || cand.Urgency == "critical",
				Now:               now,
			})
			if d.Route == proactive.RouteFeed && cand.UserID != "" {
				_, _ = feedSvc.CreateItem(context.Background(), proactive.FeedItem{
					UserID:       cand.UserID,
					Kind:         proactive.FeedKindRadar,
					Topic:        cand.Category,
					Title:        cand.Title,
					BodyMarkdown: cand.Body,
					Score:        d.Score,
					Provenance:   map[string]any{"source": cand.SourceWorker, "reason": d.Reason},
				})
			}
			return d.Route, d.Score, d.OverrideQuiet, d.CriticalAlarm
		})
	}
	whatsapp.SetOutboundEventHook(func(evtCtx context.Context, instanceName, remoteJID, messageID, text string) {
		uid := instanceName
		if waRepo != nil {
			if integ, err := waRepo.GetByInstanceName(evtCtx, instanceName); err == nil && integ != nil && integ.UserID != "" {
				uid = integ.UserID
			}
		}
		_ = eventBus.Publish(evtCtx, proactive.InboundEvent{
			ID:          messageID,
			UserID:      uid,
			Toolkit:     "whatsapp",
			Direction:   proactive.DirectionOutbound,
			ExternalRef: remoteJID,
			Fingerprint: proactive.WhatsAppReplyFingerprint(remoteJID),
			Text:        text,
		})
	})
	routines2Repo := bots.NewRoutines2Repo(db)
	feedSvc.SetRoutinePromoter(func(pCtx context.Context, uid string, item proactive.FeedItem) (string, error) {
		rt, err := routines2Repo.UpsertRoutine(pCtx, bots.Routine2{
			UserID:          uid,
			Title:           item.Title,
			Category:        item.Topic,
			Enabled:         true,
			GoalText:        item.BodyMarkdown,
			ScheduleLabel:   "08:30",
			DeliveryChannel: "feed",
			OnlyOnChange:    true,
		})
		if err != nil {
			return "", err
		}
		return rt.ID, nil
	})
	userIDExtractor := func(r *http.Request) string {
		uid, _ := middleware.UserIDFromContext(r.Context())
		return uid
	}
	feedHandler := proactive.NewFeedHandler(feedSvc, userIDExtractor)
	routines2Handler := bots.NewRoutines2Handler(routines2Repo, userIDExtractor)
	routines2Handler.SetConnectedToolkitsResolver(func(ctx context.Context, uid string) map[string]bool {
		connected := map[string]bool{
			"app":       true,
			"calendar":  true,
			"reminders": true,
		}
		if waRepo != nil {
			if integ, err := waRepo.GetByUserID(ctx, uid); err == nil && integ != nil && integ.Status == domain.WhatsAppStatusConnected {
				connected["whatsapp"] = true
			}
		}
		if agentSys.TelegramSvc != nil {
			connected["telegram"] = true
		}
		if gmailSvc != nil {
			connected["gmail"] = true
		}
		return connected
	})

	// 6. Servidor HTTP
	uiBlocksStore := uiblocks.NewStore(dbPair.Read, dbPair.Write)
	uiBlocksHandler := handler.NewUIBlocksHandler(uiBlocksStore)
	turnsMgr := turns.NewManager(3 * time.Minute)
	turnsHandler := handler.NewTurnsHandler(turnsMgr)

	srv := server.New(server.Config{
		AuthHandler:            authHandler,
		GoogleAuthHandler:      googleAuthHandler,
		CalHandler:             calHandler,
		TodoHandler:            todoHandler,
		AstStreamHandler:       agentSys.StreamHandler,
		MemoryHandler:          agentSys.MemoryHandler,
		NotifHandler:           notifHandler,
		NotifInboxHandler:      inboxSys.NotifInboxHandler,
		StoreComplianceHandler: inboxSys.StoreComplianceHandler,
		SyncHandler:            syncHandler,
		BotHandler:             botHandler,
		BriefingHandler:        briefingHandler,
		AISettingsHandler:      aiSettingsHandler,
		AIProviderHandler:      agentSys.AIProviderHandler,
		PendingHandler:         pendingHandler,
		BookingHandler:         bookingHandler,
		MeetingHandler:         meetingHandler,
		P2PHandler:             p2pHandler,
		ChatHandler:            chatHandler,
		UIBlocksHandler:        uiBlocksHandler,
		PlansOverviewHandler: calendar.PlansOverviewHandler(db),
		RegisterRecurringRoutes: func(r chi.Router) {
			finance.RegisterRecurringBillsRoutes(r, db)
		},
		RegisterProactiveRoutes: func(r chi.Router) {
			feedHandler.RegisterRoutes(r)
			r.Get("/feed/stream", blockSSE.ServeStream(userIDExtractor))
			routines2Handler.RegisterRoutes(r)
		},
		TurnsHandler:           turnsHandler,
		WhatsAppHandler:        whatsappHandler,
		// Gmail e Google Drive/Docs/Sheets migrados 100% para Composio (handlers nativos desligados).
		VaultHandler:            agentSys.VaultHandler,
		ComposioHandler:         agentSys.ComposioHandler,
		ArtifactHandler:         agentSys.ArtifactHandler,
		TelegramHandler:         agentSys.TelegramHandler,
		WhatsAppAuthHandler:     whatsappAuthHandler,
		VoiceHandler:            voiceStreamHandler,
		VoiceTTSHandler:         voiceTTSHandler,
		FinanceHandler:          financeHandler,
		FinanceLimitHandler:     financeLimitHandler,
		FinanceAnalyticsHandler: financeAnalyticsHandler,
		PluggyWebhookHandler:    pluggyWebhookHandler,
		AuthSvc:                 authSvc,
		AllowedOrigins:          cfg.AllowedOrigins(),
		Environment:             cfg.Environment,
		DBPath:                  cfg.DBPath,
		ReadDB:                  dbPair.Read,
		WriteDB:                 dbPair.Write,
	})

	httpServer := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.Router(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		// WriteTimeout=0 evita cortar conexões SSE/WebSocket após 90s; rotas REST têm timeout próprio.
		WriteTimeout: 0,
		IdleTimeout:  120 * time.Second,
	}

	// Shutdown gracioso
	shutdownErr := startGracefulShutdown(httpServer, func() {
		if meowMgr != nil {
			_ = meowMgr.Close()
		}
	})

	log.Printf("🚀 [Vito Server] Servidor ativo em :%s (Ambiente: %s)...", cfg.Port, cfg.Environment)
	if err := httpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("❌ Erro fatal ao iniciar o servidor: %v", err)
	}

	if err := <-shutdownErr; err != nil {
		log.Printf("⚠️ Erro durante o shutdown gracioso: %v", err)
	}
	log.Println("✅ [Vito Server] Servidor finalizado com sucesso.")
}
