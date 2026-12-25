package linear

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/mcp"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
)

const defaultLinearMCPURL = "https://mcp.linear.app/mcp"

// LinearToolset encapsula o servidor MCP oficial remoto do Linear com elicitação de team_id.
type LinearToolset struct {
	vaultSvc  *vault.VaultService
	adapter   *mcp.GenericRemoteMCPAdapter
	presetURL string
}

// NewLinearToolset cria o toolset do Linear sobre o Motor MCP Genérico.
func NewLinearToolset(vaultSvc *vault.VaultService, adapter *mcp.GenericRemoteMCPAdapter) *LinearToolset {
	if adapter == nil {
		adapter = mcp.NewGenericRemoteMCPAdapter()
	}
	return &LinearToolset{
		vaultSvc:  vaultSvc,
		adapter:   adapter,
		presetURL: defaultLinearMCPURL,
	}
}

// SetPresetURL sobrescreve a URL MCP (útil em testes unitários).
func (t *LinearToolset) SetPresetURL(raw string) {
	if strings.TrimSpace(raw) != "" {
		t.presetURL = strings.TrimSpace(raw)
	}
}

func (t *LinearToolset) Name() domain.ToolsetName {
	return domain.ToolsetLinear
}

func (t *LinearToolset) Description() string {
	return "Lista, pesquisa, cria e atualiza issues técnicas no Linear via MCP oficial."
}

func (t *LinearToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	preview := map[string]any{"provider": "linear", "operation": operation}
	if len(rawParams) > 0 {
		var p map[string]any
		if json.Unmarshal(rawParams, &p) == nil && len(p) > 0 {
			preview["params"] = p
		}
	}
	switch operation {
	case "list_my_issues", "search_issues":
		return false, false, preview
	default:
		return true, false, preview
	}
}

func (t *LinearToolset) BotActions() []domain.BotActionSpec {
	return []domain.BotActionSpec{
		{
			AppKey:      "linear",
			ActionKey:   "linear:read",
			Label:       "Consultar issues no Linear",
			Description: "Lista suas issues atribuídas ou busca tickets no Linear.",
			IsWrite:     false,
			AlwaysAsk:   false,
			Operations:  []string{"list_my_issues", "search_issues"},
		},
		{
			AppKey:      "linear",
			ActionKey:   "linear:write",
			Label:       "Criar ou atualizar issue no Linear",
			Description: "Cria ou atualiza issues no Linear (exige confirmação).",
			IsWrite:     true,
			AlwaysAsk:   false,
			Operations:  []string{"create_issue", "update_issue"},
		},
	}
}

func (t *LinearToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	if execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
		return nil, fmt.Errorf("user_id obrigatório no linear_mcp")
	}
	creds, err := t.vaultSvc.GetDecryptedCredentials(ctx, execCtx.UserID, "linear")
	if err != nil {
		return nil, fmt.Errorf("conta Linear não conectada no cofre: %w", err)
	}
	apiKey := strings.TrimSpace(creds["api_key"])
	if apiKey == "" {
		apiKey = strings.TrimSpace(creds["auth_code"])
	}
	if apiKey == "" {
		return nil, fmt.Errorf("credencial Linear ausente")
	}

	args := map[string]any{}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &args)
	}

	// Elicitação mid-tool quando create_issue é chamado sem team_id e sem default_team_id no Vault
	if operation == "create_issue" {
		teamID := strings.TrimSpace(fmt.Sprint(args["team_id"]))
		if teamID == "" || teamID == "<nil>" {
			defaultTeam := strings.TrimSpace(creds["default_team_id"])
			if defaultTeam != "" {
				args["team_id"] = defaultTeam
			} else {
				schema := `{"type":"object","required":["team_id"],"properties":{"team_id":{"type":"string","title":"Time no Linear (Team ID)","description":"Ex.: ENG, PROD"}}}`
				return &domain.ToolExecutionResult{
					Status:               "AWAITING_USER_CONFIRMATION",
					RequiresConfirmation: true,
					InputSchemaJSON:      schema,
					SummaryForLLM:        "Informe o Team ID do Linear para criar a issue.",
					Data:                 args,
				}, nil
			}
		}
	}

	cfg := mcp.RemoteServerConfig{
		Slug:       "linear",
		URL:        t.presetURL,
		AuthHeader: "Bearer " + apiKey,
	}
	out, err := t.adapter.CallTool(ctx, cfg, operation, args)
	if err != nil {
		return nil, err
	}
	b, _ := json.Marshal(out)
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		Data:          out,
		SummaryForLLM: string(b),
	}, nil
}
