package notion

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

// NotionToolset expõe operações de leitura e criação de atas no Notion via Motor REST Declarativo.
type NotionToolset struct {
	declarative *restengine.DeclarativeToolset
}

// NewNotionToolset cria o toolset do Notion conectado ao manifesto declarativo e Vault.
func NewNotionToolset(manifest *restengine.ConnectorManifest, vaultSvc *vault.VaultService, client *http.Client) *NotionToolset {
	return &NotionToolset{
		declarative: restengine.NewDeclarativeToolset(manifest, vaultSvc, client),
	}
}

func (t *NotionToolset) Name() domain.ToolsetName {
	return domain.ToolsetNotion
}

func (t *NotionToolset) Description() string {
	return "Pesquisa wikis, lê páginas e cria atas de reunião estruturadas no Notion."
}

func (t *NotionToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	if operation == "create_meeting_notes" || operation == "create_page" {
		return t.declarative.IsWriteOperation("create_page", rawParams)
	}
	return t.declarative.IsWriteOperation(operation, rawParams)
}

func (t *NotionToolset) BotActions() []domain.BotActionSpec {
	return []domain.BotActionSpec{
		{
			AppKey:      "notion",
			ActionKey:   "notion:read",
			Label:       "Consultar wikis e páginas no Notion",
			Description: "Pesquisa e lê blocos de páginas no Notion.",
			IsWrite:     false,
			AlwaysAsk:   false,
			Operations:  []string{"search", "read_page"},
		},
		{
			AppKey:      "notion",
			ActionKey:   "notion:write",
			Label:       "Criar ata ou página no Notion",
			Description: "Cria atas de reunião no Notion (exige aprovação).",
			IsWrite:     true,
			AlwaysAsk:   false,
			Operations:  []string{"create_meeting_notes", "create_page"},
		},
	}
}

func (t *NotionToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	if operation == "create_meeting_notes" {
		return t.executeCreateMeetingNotes(ctx, execCtx, rawParams)
	}
	res, err := t.declarative.Execute(ctx, execCtx, operation, rawParams)
	if err != nil {
		return nil, err
	}
	if operation == "read_page" {
		if md := blocksToMarkdown(res.Data); md != "" {
			res.SummaryForLLM = md
		}
	}
	return res, nil
}

func (t *NotionToolset) executeCreateMeetingNotes(ctx context.Context, execCtx *domain.ToolExecutionContext, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	var in struct {
		ParentPageID string   `json:"parent_page_id"`
		Title        string   `json:"title"`
		Content      string   `json:"content"`
		ActionItems  []string `json:"action_items,omitempty"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &in)
	}
	if strings.TrimSpace(in.ParentPageID) == "" || strings.TrimSpace(in.Title) == "" {
		return nil, fmt.Errorf("parent_page_id e title são obrigatórios para criar ata no Notion")
	}

	content := strings.TrimSpace(in.Content)
	if len(in.ActionItems) > 0 {
		var b strings.Builder
		if content != "" {
			b.WriteString(content)
			b.WriteString("\n\n")
		}
		b.WriteString("Tarefas:\n")
		for _, item := range in.ActionItems {
			if trimmed := strings.TrimSpace(item); trimmed != "" {
				b.WriteString("- [ ] ")
				b.WriteString(trimmed)
				b.WriteByte('\n')
			}
		}
		content = strings.TrimSpace(b.String())
	}

	payload, _ := json.Marshal(map[string]any{
		"parent_page_id": in.ParentPageID,
		"title":          in.Title,
		"content":        content,
	})
	return t.declarative.Execute(ctx, execCtx, "create_page", payload)
}

func blocksToMarkdown(data any) string {
	items, ok := data.([]any)
	if !ok || len(items) == 0 {
		return ""
	}
	var lines []string
	for _, raw := range items {
		blk, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		bType, _ := blk["type"].(string)
		body, _ := blk[bType].(map[string]any)
		if body == nil {
			continue
		}
		text := extractRichText(body["rich_text"])
		if text == "" {
			continue
		}
		switch bType {
		case "heading_1":
			lines = append(lines, "# "+text)
		case "heading_2":
			lines = append(lines, "## "+text)
		case "to_do":
			checked, _ := body["checked"].(bool)
			if checked {
				lines = append(lines, "- [x] "+text)
			} else {
				lines = append(lines, "- [ ] "+text)
			}
		case "bulleted_list_item":
			lines = append(lines, "- "+text)
		default:
			lines = append(lines, text)
		}
	}
	return strings.Join(lines, "\n")
}

func extractRichText(raw any) string {
	arr, ok := raw.([]any)
	if !ok {
		return ""
	}
	var sb strings.Builder
	for _, item := range arr {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		if plain, ok := m["plain_text"].(string); ok {
			sb.WriteString(plain)
		}
	}
	return strings.TrimSpace(sb.String())
}
