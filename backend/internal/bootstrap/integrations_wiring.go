package bootstrap

import (
	"context"
	"database/sql"
	"log"
	"time"

	"github.com/andrevmp/vito/backend/internal/calendar/providers"
	calsync "github.com/andrevmp/vito/backend/internal/calendar/sync"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/catalog/connectors"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/integrations/linear"
	"github.com/andrevmp/vito/backend/internal/integrations/maps"
	"github.com/andrevmp/vito/backend/internal/integrations/mcp"
	"github.com/andrevmp/vito/backend/internal/integrations/notion"
	"github.com/andrevmp/vito/backend/internal/integrations/outlook"
	"github.com/andrevmp/vito/backend/internal/integrations/restengine"
	"github.com/andrevmp/vito/backend/internal/integrations/slack"
	"github.com/andrevmp/vito/backend/internal/integrations/telegram"
	"github.com/andrevmp/vito/backend/internal/integrations/trello"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/config"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

type integrationsRuntime struct {
	VaultSvc        *vault.VaultService
	VaultHandler    *vault.IntegrationsVaultHandler
	TelegramSvc     *telegram.TelegramBotService
	TelegramHandler *telegram.TelegramWebhookHandler
	SlackManager    *slack.SlackSocketManager
	CommuteSvc      *maps.CommuteService
	OutlookProv     *outlook.OutlookCalendarProvider
	ComposioClient  *composio.Client
	ComposioHandler *composio.Handler
}

func setupIntegrationsSubsystem(
	cfg *config.Config,
	db *sql.DB,
	scopeGuard domain.ScopeGuard,
	registry *toolsets.ToolsetsRegistry,
) *integrationsRuntime {
	if db == nil {
		return &integrationsRuntime{}
	}
	provReg := vault.NewProviderRegistry()
	repo := vault.NewVaultRepository(db)
	vaultSvc := vault.NewVaultService(repo, provReg, cfg.DataEncryptionKey)
	if cfg.MicrosoftClientID != "" {
		vaultSvc.SetOAuthClient("microsoft", cfg.MicrosoftClientID, cfg.MicrosoftClientSecret)
	}
	vaultHandler := vault.NewIntegrationsVaultHandler(vaultSvc)

	manifests, err := restengine.LoadManifests(connectors.ConnectorFS)
	if err != nil {
		log.Printf("⚠️ [Integrations] Falha ao carregar manifestos declarativos: %v", err)
	}
	byProvider := make(map[string]*restengine.ConnectorManifest, len(manifests))
	for _, m := range manifests {
		byProvider[m.ProviderKey] = m
	}

	mcpAdapter := mcp.NewGenericRemoteMCPAdapter()
	hubToolset := toolsets.NewConnectedAppsHubToolset(vaultSvc, mcpAdapter, manifests, scopeGuard)
	hubToolset.SetMacroDB(db)
	registry.Register(hubToolset)

	// Bloco 1: Telegram
	tgSvc := telegram.NewTelegramBotService(vaultSvc, nil)
	tgSvc.SetPublicBaseURL(cfg.PublicBaseURL)
	vaultSvc.SetProviderHealthChecker("telegram", tgSvc.ValidateCredentialsHealth)
	vaultSvc.SetBeforeDeleteHook("telegram", tgSvc.CleanupBeforeDisconnect)
	tgHandler := telegram.NewTelegramWebhookHandler(tgSvc)
	registry.Register(telegram.NewTelegramToolset(tgSvc))

	// Bloco 2: Notion & Linear
	if m, ok := byProvider["notion"]; ok {
		registry.Register(notion.NewNotionToolset(m, vaultSvc, nil))
	}
	registry.Register(linear.NewLinearToolset(vaultSvc, mcpAdapter))

	// Bloco 3: Slack & Google Maps
	if m, ok := byProvider["slack"]; ok {
		registry.Register(slack.NewSlackToolset(m, vaultSvc, nil))
	}
	slackMgr := slack.NewSlackSocketManager(vaultSvc)
	commuteSvc := maps.NewCommuteService(db, vaultSvc, nil)
	commuteSvc.SetServerKeys(cfg.GoogleMapsAPIKey, cfg.TomTomAPIKey)
	registry.Register(maps.NewMapsCommuteToolset(commuteSvc))

	// Composio (REST v3/v3.1 — catálogo curado, Connect Links, webhooks e Tool Router MCP no Hub)
	composioClient := composio.NewClient(cfg.ComposioAPIKey, nil)
	composioHandler := composio.NewHandler(composioClient, cfg.PublicBaseURL, cfg.DataEncryptionKey, cfg.ComposioWebhookSecret, nil)
	hubToolset.SetComposioClient(composioClient, cfg.PublicBaseURL)

	// Bloco 4: Microsoft 365 (Outlook) & Trello
	outlookProv := outlook.NewOutlookCalendarProvider(vaultSvc, nil)
	if m, ok := byProvider["microsoft"]; ok {
		registry.Register(outlook.NewOutlookToolset(m, vaultSvc, nil))
	}
	if m, ok := byProvider["trello"]; ok {
		registry.Register(trello.NewTrelloToolset(m, vaultSvc, nil))
	}

	return &integrationsRuntime{
		VaultSvc:        vaultSvc,
		VaultHandler:    vaultHandler,
		TelegramSvc:     tgSvc,
		TelegramHandler: tgHandler,
		SlackManager:    slackMgr,
		CommuteSvc:      commuteSvc,
		OutlookProv:     outlookProv,
		ComposioClient:  composioClient,
		ComposioHandler: composioHandler,
	}
}

// StartOAuthKeepaliveWorker inicia um worker periódico leve (30m) que mantém
// tokens OAuth2 do Vault aquecidos sem bloquear o boot e retorna a função de parada.
func StartOAuthKeepaliveWorker(vaultSvc *vault.VaultService, interval time.Duration) func() {
	if vaultSvc == nil {
		return func() {}
	}
	if interval <= 0 {
		interval = 30 * time.Minute
	}
	ctx, cancel := context.WithCancel(context.Background())
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				for _, providerKey := range []string{"microsoft", "notion", "slack"} {
					accs, err := vaultSvc.ListActiveCredentialsByProvider(ctx, providerKey)
					if err != nil {
						continue
					}
					for _, acc := range accs {
						_, _ = vaultSvc.GetDecryptedCredentialsByAccountID(ctx, acc.Account.ID, acc.UserID)
					}
				}
			}
		}
	}()
	return cancel
}

// wireComposioCalendarAndKeepalive registra o provedor de calendário do Composio
// (quando configurado) e inicia o worker periódico de keepalive OAuth2 do Vault.
func wireComposioCalendarAndKeepalive(syncSvc *calsync.CalendarSyncService, agentSys *AgentSubsystem) func() {
	if agentSys.ComposioClient != nil {
		syncSvc.SetComposioClient(agentSys.ComposioClient)
		syncSvc.RegisterProvider(providers.NewComposioCalendarProvider(agentSys.ComposioClient))
	}
	return StartOAuthKeepaliveWorker(agentSys.VaultSvc, 30*time.Minute)
}

func checkConnectedBotApps(ctx context.Context, vaultSvc *vault.VaultService, userID string) map[string]bool {
	status := map[string]bool{
		"telegram":    false,
		"notion":      false,
		"linear":      false,
		"slack":       false,
		"google_maps": false,
		"maps":        false,
		"microsoft":   false,
		"outlook":     false,
		"trello":      false,
	}
	if vaultSvc == nil || userID == "" {
		return status
	}
	accounts, err := vaultSvc.ListAccounts(ctx, userID)
	if err != nil {
		return status
	}
	for _, acc := range accounts {
		if !acc.IsActive {
			continue
		}
		status[acc.ProviderKey] = true
		switch acc.ProviderKey {
		case "google_maps":
			status["maps"] = true
		case "microsoft":
			status["outlook"] = true
		case "google", "google_workspace":
			status["gmail"] = true
			status["gcal"] = true
		case "google_calendar", "calendar":
			status["gcal"] = true
		case "gmail":
			status["gmail"] = true
		case "whatsapp":
			status["wa"] = true
		}
	}
	return status
}
