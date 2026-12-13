package gworkspace

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// GoogleWorkspaceToolset expõe Drive, Docs e Sheets de forma segura, sem containers extras.
type GoogleWorkspaceToolset struct {
	tokens TokenProvider
	client *Client
}

// NewGoogleWorkspaceToolset instancia o toolset conectado ao TokenProvider e Client REST.
func NewGoogleWorkspaceToolset(tokens TokenProvider, client *Client) *GoogleWorkspaceToolset {
	if client == nil {
		client = NewClient(nil)
	}
	return &GoogleWorkspaceToolset{tokens: tokens, client: client}
}

func (t *GoogleWorkspaceToolset) Name() domain.ToolsetName {
	return domain.ToolsetGoogleWorkspace
}

func (t *GoogleWorkspaceToolset) Description() string {
	return "Busca, lê, cria e atualiza documentos e planilhas reais no Google Drive, Docs e Sheets do usuário."
}

func (t *GoogleWorkspaceToolset) BotActions() []domain.BotActionSpec {
	return []domain.BotActionSpec{
		{
			AppKey:      "google_workspace",
			ActionKey:   "gws:read",
			Label:       "Consultar Drive, Docs e Sheets",
			Description: "Pesquisa e lê arquivos do Google Workspace do usuário.",
			IsWrite:     false,
			AlwaysAsk:   false,
			Operations:  []string{"gdrive_search", "gdrive_read_file", "gdocs_read", "gsheets_read"},
		},
		{
			AppKey:      "google_workspace",
			ActionKey:   "gws:docs_write",
			Label:       "Criar e atualizar Google Docs",
			Description: "Cria documentos ou acrescenta registros em um Google Doc.",
			IsWrite:     true,
			AlwaysAsk:   false,
			Operations:  []string{"gdocs_create", "gdocs_append"},
		},
		{
			AppKey:      "google_workspace",
			ActionKey:   "gws:sheets_write",
			Label:       "Criar e alimentar Google Sheets",
			Description: "Cria planilhas, adiciona linhas ou sobrescreve células (update exige confirmação).",
			IsWrite:     true,
			AlwaysAsk:   false,
			Operations:  []string{"gsheets_create", "gsheets_append_rows", "gsheets_update_range"},
		},
	}
}

func (t *GoogleWorkspaceToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	op := strings.ToLower(strings.TrimSpace(operation))
	var preview map[string]any
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &preview)
	}
	switch op {
	case "gsheets_update_range":
		// Sobrescrita de células sempre exige confirmação humana (HITL).
		return true, true, preview
	case "gdocs_create", "gdocs_append", "gsheets_create", "gsheets_append_rows":
		return true, false, preview
	default:
		return false, false, nil
	}
}

func (t *GoogleWorkspaceToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	if execCtx != nil && strings.EqualFold(execCtx.Channel, "whatsapp") && !execCtx.WhatsAppPrivateScope {
		return nil, fmt.Errorf("Google Workspace não é acessível em conversas de terceiros no WhatsApp por privacidade")
	}

	if t.tokens == nil {
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: "Google Docs, Sheets & Drive ainda não está conectado. Peça ao usuário para conectar em Perfil > Integrações.",
		}, nil
	}
	userID := ""
	if execCtx != nil {
		userID = strings.TrimSpace(execCtx.UserID)
	}
	if userID == "" {
		return nil, fmt.Errorf("usuário não identificado para acesso ao Google Workspace")
	}

	token, err := t.tokens.GetAccessToken(ctx, userID)
	if err != nil {
		if errors.Is(err, ErrNotConnected) {
			return &domain.ToolExecutionResult{
				Status:        "COMPLETED",
				SummaryForLLM: "O módulo Google Docs, Sheets & Drive ainda não foi conectado pelo usuário. Oriente-o a ativá-lo em Perfil > Integrações.",
			}, nil
		}
		return nil, err
	}

	var params struct {
		Query           string   `json:"query"`
		MimeType        string   `json:"mime_type"`
		Limit           int      `json:"limit"`
		FileID          string   `json:"file_id"`
		MaxChars        int      `json:"max_chars"`
		DocumentID      string   `json:"document_id"`
		Title           string   `json:"title"`
		MarkdownContent string   `json:"markdown_content"`
		SpreadsheetID   string   `json:"spreadsheet_id"`
		Range           string   `json:"range"`
		SheetName       string   `json:"sheet_name"`
		Headers         []string `json:"headers"`
		Rows            [][]any  `json:"rows"`
		Values          [][]any  `json:"values"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}

	switch strings.ToLower(strings.TrimSpace(operation)) {
	case "gdrive_search":
		files, err := t.client.SearchFiles(ctx, token, params.Query, params.MimeType, params.Limit)
		if err != nil {
			return nil, err
		}
		if len(files) == 0 {
			return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: "Nenhum arquivo encontrado no Google Drive para essa busca."}, nil
		}
		var sb strings.Builder
		tainted := false
		for _, f := range files {
			if f.Shared && !f.OwnedByMe {
				tainted = true
			}
			sb.WriteString(fmt.Sprintf("- %s (id=%s, tipo=%s, link=%s)\n", f.Name, f.ID, f.MimeType, f.WebViewLink))
		}
		return &domain.ToolExecutionResult{
			Status:                "COMPLETED",
			SummaryForLLM:         "Arquivos encontrados no Google Drive:\n" + sb.String(),
			Data:                  files,
			MarksContextAsTainted: tainted,
			TaintSourceLabel:      "google_drive_shared",
		}, nil

	case "gdrive_read_file":
		meta, content, err := t.client.ReadFile(ctx, token, params.FileID, params.MaxChars)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:                "COMPLETED",
			SummaryForLLM:         fmt.Sprintf("Conteúdo de %q (%s):\n\n%s", meta.Name, meta.WebViewLink, content),
			Data:                  meta,
			MarksContextAsTainted: meta.Shared && !meta.OwnedByMe,
			TaintSourceLabel:      "google_drive_file",
		}, nil

	case "gdocs_read":
		doc, err := t.client.ReadDocument(ctx, token, params.DocumentID)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:                "COMPLETED",
			SummaryForLLM:         fmt.Sprintf("Google Doc %q (%s):\n\n%s", doc.Title, doc.URL, doc.Text),
			Data:                  doc,
			MarksContextAsTainted: true,
			TaintSourceLabel:      "google_docs_read",
		}, nil

	case "gdocs_create":
		doc, err := t.client.CreateDocument(ctx, token, params.Title, params.MarkdownContent)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Google Doc %q criado com sucesso. Link: %s", doc.Title, doc.URL),
			Data:          doc,
			Cards: []domain.ChatCard{{
				ID:          doc.DocumentID,
				Type:        "gdocs",
				Title:       doc.Title,
				Subtitle:    "Google Docs",
				ActionLabel: "Abrir no Google Docs",
				ActionValue: doc.URL,
			}},
		}, nil

	case "gdocs_append":
		doc, err := t.client.AppendDocument(ctx, token, params.DocumentID, params.MarkdownContent)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Seção adicionada ao Google Doc %q (%s).", doc.Title, doc.URL),
			Data:          doc,
			Cards: []domain.ChatCard{{
				ID:          doc.DocumentID,
				Type:        "gdocs",
				Title:       doc.Title,
				Subtitle:    "Atualizado no Google Docs",
				ActionLabel: "Abrir no Google Docs",
				ActionValue: doc.URL,
			}},
		}, nil

	case "gsheets_read":
		vals, err := t.client.ReadRange(ctx, token, params.SpreadsheetID, params.Range)
		if err != nil {
			return nil, err
		}
		b, _ := json.Marshal(vals)
		return &domain.ToolExecutionResult{
			Status:                "COMPLETED",
			SummaryForLLM:         fmt.Sprintf("Valores lidos da planilha (%s):\n%s", params.Range, truncateText(string(b), defaultMaxReadChars)),
			Data:                  vals,
			MarksContextAsTainted: true,
			TaintSourceLabel:      "google_sheets_read",
		}, nil

	case "gsheets_create":
		sheet, err := t.client.CreateSpreadsheet(ctx, token, params.Title, params.SheetName, params.Headers)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Planilha %q criada no Google Sheets. Link: %s", sheet.Title, sheet.URL),
			Data:          sheet,
			Cards: []domain.ChatCard{{
				ID:          sheet.SpreadsheetID,
				Type:        "gsheets",
				Title:       sheet.Title,
				Subtitle:    "Google Sheets",
				ActionLabel: "Abrir no Google Sheets",
				ActionValue: sheet.URL,
			}},
		}, nil

	case "gsheets_append_rows":
		if err := t.client.AppendRows(ctx, token, params.SpreadsheetID, params.Range, params.Rows); err != nil {
			return nil, err
		}
		url := fmt.Sprintf("https://docs.google.com/spreadsheets/d/%s/edit", params.SpreadsheetID)
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("%d linha(s) adicionada(s) à planilha (%s).", len(params.Rows), url),
			Cards: []domain.ChatCard{{
				ID:          params.SpreadsheetID,
				Type:        "gsheets",
				Title:       "Planilha atualizada",
				Subtitle:    fmt.Sprintf("%d linha(s) adicionada(s)", len(params.Rows)),
				ActionLabel: "Abrir no Google Sheets",
				ActionValue: url,
			}},
		}, nil

	case "gsheets_update_range":
		if err := t.client.UpdateRange(ctx, token, params.SpreadsheetID, params.Range, params.Values); err != nil {
			return nil, err
		}
		url := fmt.Sprintf("https://docs.google.com/spreadsheets/d/%s/edit", params.SpreadsheetID)
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Intervalo %s atualizado na planilha (%s).", params.Range, url),
			Cards: []domain.ChatCard{{
				ID:          params.SpreadsheetID,
				Type:        "gsheets",
				Title:       "Células atualizadas",
				Subtitle:    params.Range,
				ActionLabel: "Abrir no Google Sheets",
				ActionValue: url,
			}},
		}, nil

	default:
		return nil, fmt.Errorf("operação %q não suportada em google_workspace", operation)
	}
}
