package bootstrap

import (
	"context"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/mcpserver"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/proactive"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/service"
)

// wireMCPRuntime instancia o servidor MCP (OAuth 2.1 + PKCE S256) e devolve os hooks de rotas.
func wireMCPRuntime(
	dbPair *database.DBPair,
	authSvc *service.AuthService,
	engine service.AssistantEngine,
	sensoEng senso.DecisionEngine,
	memoryHierarchy *repository.MemoryHierarchyRepository,
	memoryRepo *repository.MemoryRepositorySQLite,
	botRunner *routines.RoutineRunner,
	eventRepo domain.EventRepository,
) (func(chi.Router), func(chi.Router)) {
	var routinesRepo *routines.Routines2Repo
	var botRepo *routines.BotRepositorySQLite
	var appCache *routines.AppConnectionCache
	if dbPair != nil && dbPair.Write != nil {
		routinesRepo = routines.NewRoutines2Repo(dbPair.Write)
		botRepo = routines.NewBotRepository(dbPair.Write)
		appCache = routines.NewAppConnectionCache(routines.NewDBAppConnectionChecker(dbPair.Read), nil, 10*time.Minute)
	}
	var busyFn func(context.Context, string, time.Time) bool
	if eventRepo != nil {
		busyFn = func(_ context.Context, userID string, at time.Time) bool {
			if userID == "" || at.IsZero() {
				return false
			}
			evts, err := eventRepo.ListByUser(userID, at.Add(-time.Minute), at.Add(time.Minute))
			return err == nil && len(evts) > 0
		}
	}
	dispatcher := routines.NewRoutineEventDispatcher(routinesRepo, botRunner, busyFn)
	gatekeeper := proactive.NewAttentionGatekeeper(60 * time.Second)
	mcpSrv := mcpserver.NewServer(mcpserver.Config{
		ReadDB:          dbPair.Read,
		WriteDB:         dbPair.Write,
		AuthSvc:         authSvc,
		Engine:          engine,
		Senso:           sensoEng,
		MemoryHierarchy: memoryHierarchy,
		MemoryFactRepo:  memoryRepo,
		RoutinesRepo:    routinesRepo,
		BotRepo:         botRepo,
		BotRunner:       botRunner,
		EventDispatcher: dispatcher,
		AppCache:        appCache,
		Gatekeeper:      gatekeeper,
		EventRepo:       eventRepo,
	})
	return mcpSrv.RegisterPublicRoutes, mcpSrv.RegisterProtectedRoutes
}
