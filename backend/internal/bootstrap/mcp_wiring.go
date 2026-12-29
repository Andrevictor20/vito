package bootstrap

import (
	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/mcpserver"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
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
) (func(chi.Router), func(chi.Router)) {
	mcpSrv := mcpserver.NewServer(mcpserver.Config{
		ReadDB:          dbPair.Read,
		WriteDB:         dbPair.Write,
		AuthSvc:         authSvc,
		Engine:          engine,
		Senso:           sensoEng,
		MemoryHierarchy: memoryHierarchy,
		MemoryFactRepo:  memoryRepo,
	})
	return mcpSrv.RegisterPublicRoutes, mcpSrv.RegisterProtectedRoutes
}
