package trello

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/restengine"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
)

// TrelloToolset expõe operações Kanban do Trello com elicitação mid-tool quando list_id está ausente.
type TrelloToolset struct {
	declarative *restengine.DeclarativeToolset
}

// NewTrelloToolset cria o toolset trello_board sobre o Motor REST Declarativo.
func NewTrelloToolset(manifest *restengine.ConnectorManifest, vaultSvc *vault.VaultService, client *http.Client) *TrelloToolset {
	return &TrelloToolset{
		declarative: restengine.NewDeclarativeToolset(manifest, vaultSvc, client),
	}
}

func (t *TrelloToolset) Name() domain.ToolsetName {
	return domain.ToolsetTrello
}

func (t *TrelloToolset) Description() string {
	return "Gerencia quadros, listas e cartões Kanban no Trello."
}

func (t *TrelloToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	return t.declarative.IsWriteOperation(operation, rawParams)
}

func (t *TrelloToolset) BotActions() []domain.BotActionSpec {
	return t.declarative.BotActions()
}

func (t *TrelloToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	if operation == "create_card" {
		var in struct {
			BoardID string `json:"board_id"`
			ListID  string `json:"list_id"`
			Name    string `json:"name"`
		}
		if len(rawParams) > 0 {
			_ = json.Unmarshal(rawParams, &in)
		}
		if strings.TrimSpace(in.ListID) == "" {
			enumOpts := t.fetchBoardListIDs(ctx, execCtx, strings.TrimSpace(in.BoardID))
			prop := map[string]any{
				"type":        "string",
				"title":       "Lista do Trello (ID)",
				"description": "Informe o ID da lista onde o cartão será criado",
			}
			if len(enumOpts) > 0 {
				prop["enum"] = enumOpts
			}
			schemaBytes, _ := json.Marshal(map[string]any{
				"type":       "object",
				"required":   []string{"list_id"},
				"properties": map[string]any{"list_id": prop},
			})
			return &domain.ToolExecutionResult{
				Status:               "AWAITING_USER_CONFIRMATION",
				RequiresConfirmation: true,
				InputSchemaJSON:      string(schemaBytes),
				SummaryForLLM:        fmt.Sprintf("Selecione a lista do Trello para criar o cartão %q.", in.Name),
			}, nil
		}
	}
	return t.declarative.Execute(ctx, execCtx, operation, rawParams)
}

func (t *TrelloToolset) fetchBoardListIDs(ctx context.Context, execCtx *domain.ToolExecutionContext, boardID string) []string {
	if boardID == "" || execCtx == nil {
		return nil
	}
	pb, _ := json.Marshal(map[string]string{"board_id": boardID})
	res, err := t.declarative.Execute(ctx, execCtx, "list_lists", pb)
	if err != nil || res == nil {
		return nil
	}
	arr, ok := res.Data.([]any)
	if !ok {
		return nil
	}
	var ids []string
	for _, item := range arr {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		if id, ok := m["id"].(string); ok && id != "" {
			ids = append(ids, id)
		}
	}
	return ids
}
