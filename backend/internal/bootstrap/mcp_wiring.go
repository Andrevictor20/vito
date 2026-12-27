package bootstrap

import (
	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/mcpserver"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/service"
)

// wireMCPRuntime instancia o servidor MCP (OAuth 2.1 + PKCE S256) e devolve os hooks de rotas.
func wireMCPRuntime(dbPair *database.DBPair, authSvc *service.AuthService, engine service.AssistantEngine, miniLaya minilaya.DecisionEngine) (func(chi.Router), func(chi.Router)) {
	mcpSrv := mcpserver.NewServer(mcpserver.Config{
		ReadDB:   dbPair.Read,
		WriteDB:  dbPair.Write,
		AuthSvc:  authSvc,
		Engine:   engine,
		MiniLaya: miniLaya,
	})
	return mcpSrv.RegisterPublicRoutes, mcpSrv.RegisterProtectedRoutes
}
