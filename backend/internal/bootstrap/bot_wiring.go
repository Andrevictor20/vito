package bootstrap

import (
	"context"
	"database/sql"
	"log"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/ai/search"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/routines/catalog"
	"github.com/andrevmp/vito/backend/internal/service"
)

func triggerFromBot(b *domain.Bot) *domain.Trigger {
	if b == nil {
		return nil
	}
	return &domain.Trigger{
		ID:            b.ID,
		UserID:        b.UserID,
		Title:         b.Title,
		Query:         b.Query,
		Category:      domain.TriggerCategory(b.Category),
		ConditionType: domain.TriggerConditionType(b.ConditionType),
	}
}

func fetchTriggerDelta(fetchCtx context.Context, triggerRepo domain.TriggerRepository, t *domain.Trigger) ([]string, []string, error) {
	if t == nil || triggerRepo == nil {
		return nil, nil, nil
	}
	items, err := search.RouteTriggerSource(t).Fetch(fetchCtx, t)
	if err != nil {
		return nil, nil, err
	}
	stored, err := triggerRepo.GetSeenHashes(t.ID)
	if err != nil {
		return nil, nil, err
	}
	seen := make(map[string]bool, len(stored))
	for _, h := range stored {
		seen[h] = true
	}
	var fresh, all []string
	for _, it := range items {
		h := search.HashDataPoint(it)
		all = append(all, h)
		if !seen[h] {
			fresh = append(fresh, h)
		}
	}
	return fresh, all, nil
}

func fetchTriggerPrice(fetchCtx context.Context, t *domain.Trigger) (float64, string, bool, error) {
	if t == nil || (t.ConditionType != domain.ConditionPriceAbove && t.ConditionType != domain.ConditionPriceBelow) {
		return 0, "", false, nil
	}
	items, err := search.RouteTriggerSource(t).Fetch(fetchCtx, t)
	if err != nil {
		return 0, "", false, err
	}
	for _, it := range items {
		if v, ok := routines.ParseMoneyValue(it.Value); ok {
			return v, it.Value, true, nil
		}
	}
	return 0, "", false, nil
}

// setupBotSubsystem instancia BotService/BotRunner, BotChatService e BotHandler com catálogo e ADK.
func setupBotSubsystem(
	db *sql.DB,
	triggerRepo domain.TriggerRepository,
	notifSvc routines.PushDispatcher,
	budgetSvc *service.AttentionBudgetService,
	agentSys *AgentSubsystem,
) (*routines.RoutineHandler, *routines.RoutineRunner) {
	var (
		botRepo *routines.BotRepositorySQLite
		cat     *catalog.Catalog
	)
	if agentSys != nil {
		botRepo = agentSys.BotRepo
		cat = agentSys.Catalog
	}
	if botRepo == nil && db != nil {
		botRepo = routines.NewBotRepository(db)
	}
	if cat == nil {
		var err error
		cat, err = catalog.LoadDefaultCatalog()
		if err != nil {
			log.Printf("⚠️ [Bots] Falha ao carregar catálogo de bots: %v", err)
		}
	}

	var botRuntime routines.BotADKRuntime
	if agentSys != nil && agentSys.ADKFacade != nil {
		bridge := agentSys.ADKFacade.ToolsetBridge()
		if bridge == nil {
			bridge = adkengine.NewToolsetBridge(agentSys.ToolsetRegistry)
		}
		guardrail := agentSys.ADKFacade.GuardrailPlugin()
		if guardrail == nil {
			guardrail = adkengine.NewGuardrailPlugin(bridge, agentSys.ScopeGuard, agentSys.ConfGate, agentSys.TraceRecorder)
		}
		botRuntime = adkengine.NewBotRuntimeAdapter(
			agentSys.ADKFacade.RoutedLLM(),
			agentSys.ADKFacade.SessionService(),
			bridge,
			guardrail,
		)
	}

	var convRepo *repository.ConversationStoreRepository
	if agentSys != nil {
		convRepo = agentSys.ConversationStore
	}
	botRunner := routines.NewRoutineRunner(botRepo, triggerRepo, convRepo, cat, botRuntime, notifSvc, budgetSvc)
	if db != nil {
		botRunner.SetRoutines2Repo(routines.NewRoutines2Repo(db))
	}
	if agentSys != nil && (agentSys.VaultSvc != nil || agentSys.ComposioClient != nil) {
		vaultSvc := agentSys.VaultSvc
		composioClient := agentSys.ComposioClient
		botRunner.SetAppConnectionChecker(func(checkCtx context.Context, userID string) map[string]bool {
			return checkAllConnectedBotApps(checkCtx, vaultSvc, composioClient, userID)
		})
	}
	if agentSys != nil && agentSys.Senso != nil && agentSys.Senso.Ready() {
		botRunner.SetSemanticGate(routines.NewSemanticNoiseGate(agentSys.Senso, 0))
	}
	if triggerRepo != nil {
		botRunner.SetDeltaFetcher(func(fetchCtx context.Context, b *domain.Bot) ([]string, []string, error) {
			return fetchTriggerDelta(fetchCtx, triggerRepo, triggerFromBot(b))
		})
		botRunner.SetPriceFetcher(func(fetchCtx context.Context, b *domain.Bot) (float64, string, bool, error) {
			return fetchTriggerPrice(fetchCtx, triggerFromBot(b))
		})
	}
	botChatSvc := routines.NewBotChatService(botRepo, triggerRepo, convRepo, cat, botRuntime, botRunner)

	botHandler := routines.NewRoutineHandler(db, botRepo, cat)
	botHandler.SetBotRunner(botRunner)
	botHandler.SetBotChatService(botChatSvc.AsHandlerService())
	if agentSys != nil && (agentSys.VaultSvc != nil || agentSys.ComposioClient != nil) {
		botHandler.SetAppConnectionChecker(routines.NewAppConnectionCache(
			routines.NewDBAppConnectionChecker(db),
			vaultAppConnectionChecker{
				vaultSvc:       agentSys.VaultSvc,
				composioClient: agentSys.ComposioClient,
			},
			10*time.Minute,
		))
	}
	if agentSys != nil {
		if agentSys.ConfGate != nil {
			botHandler.SetConfirmationGate(agentSys.ConfGate)
		}
		if agentSys.AIProviderSvc != nil {
			botHandler.SetAIProviderService(agentSys.AIProviderSvc)
		}
		if agentSys.ToolsetRegistry != nil {
			botHandler.SetToolsetRegistry(agentSys.ToolsetRegistry)
		}
		if agentSys.ConversationStore != nil {
			botHandler.SetConversationStore(agentSys.ConversationStore)
		}
	}
	return botHandler, botRunner
}

type vaultAppConnectionChecker struct {
	vaultSvc       *vault.VaultService
	composioClient *composio.Client
}

func (v vaultAppConnectionChecker) ConnectedApps(ctx context.Context, userID string) map[string]bool {
	return checkAllConnectedBotApps(ctx, v.vaultSvc, v.composioClient, userID)
}

func checkAllConnectedBotApps(
	ctx context.Context,
	vaultSvc *vault.VaultService,
	composioClient *composio.Client,
	userID string,
) map[string]bool {
	status := checkConnectedBotApps(ctx, vaultSvc, userID)
	if composioClient == nil || !composioClient.IsConfigured() || strings.TrimSpace(userID) == "" {
		return status
	}
	subCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	accounts, err := composioClient.ListConnectedAccounts(subCtx, userID)
	if err != nil {
		return status
	}
	for _, acc := range accounts {
		if !strings.EqualFold(acc.Status, "ACTIVE") {
			continue
		}
		slug := strings.ToLower(strings.TrimSpace(acc.ToolkitSlug))
		if slug == "" {
			continue
		}
		status[slug] = true
		switch slug {
		case "gmail":
			status["gmail"] = true
		case "googlecalendar", "google_calendar":
			status["gcal"] = true
		case "outlook":
			status["outlook"] = true
		case "whatsapp":
			status["wa"] = true
		}
	}
	return status
}
