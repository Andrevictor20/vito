package slack

import (
	"context"
	"encoding/json"
	"net/http"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/restengine"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
)

// SlackToolset expõe leitura de canais/busca e envio de mensagens no Slack sobre o Motor REST Declarativo.
type SlackToolset struct {
	declarative *restengine.DeclarativeToolset
}

// NewSlackToolset cria o toolset do Slack conectado ao manifesto slack.json e Vault.
func NewSlackToolset(manifest *restengine.ConnectorManifest, vaultSvc *vault.VaultService, client *http.Client) *SlackToolset {
	return &SlackToolset{
		declarative: restengine.NewDeclarativeToolset(manifest, vaultSvc, client),
	}
}

func (t *SlackToolset) Name() domain.ToolsetName {
	return domain.ToolsetSlack
}

func (t *SlackToolset) Description() string {
	return "Pesquisa mensagens, lê canais e publica respostas no Slack corporativo (com confirmação obrigatória ao postar)."
}

func (t *SlackToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	return t.declarative.IsWriteOperation(operation, rawParams)
}

func (t *SlackToolset) BotActions() []domain.BotActionSpec {
	return t.declarative.BotActions()
}

func (t *SlackToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	return t.declarative.Execute(ctx, execCtx, operation, rawParams)
}
