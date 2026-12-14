package outlook

import (
	"context"
	"encoding/json"
	"net/http"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/restengine"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
)

// OutlookToolset expõe leitura de agenda/e-mails e envio no Microsoft 365 sobre o Motor REST Declarativo.
type OutlookToolset struct {
	declarative *restengine.DeclarativeToolset
}

// NewOutlookToolset cria o toolset outlook_assistant conectado ao manifesto outlook.json e Vault.
func NewOutlookToolset(manifest *restengine.ConnectorManifest, vaultSvc *vault.VaultService, client *http.Client) *OutlookToolset {
	return &OutlookToolset{
		declarative: restengine.NewDeclarativeToolset(manifest, vaultSvc, client),
	}
}

func (t *OutlookToolset) Name() domain.ToolsetName {
	return domain.ToolsetOutlook
}

func (t *OutlookToolset) Description() string {
	return "Consulta eventos do Outlook/Teams, lê e-mails corporativos e envia mensagens do Microsoft 365."
}

func (t *OutlookToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	return t.declarative.IsWriteOperation(operation, rawParams)
}

func (t *OutlookToolset) BotActions() []domain.BotActionSpec {
	return t.declarative.BotActions()
}

func (t *OutlookToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	return t.declarative.Execute(ctx, execCtx, operation, rawParams)
}
