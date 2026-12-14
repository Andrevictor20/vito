package adkengine

import (
	"google.golang.org/adk/v2/tool"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// --- Schemas tipados para Integrações Blocos 2, 3 e 4 (Plano 08/09) ---

type NotionSearchArgs struct {
	Query string `json:"query" jsonschema:"Termo para buscar páginas e databases no Notion."`
}

type NotionReadPageArgs struct {
	PageID string `json:"page_id" jsonschema:"ID da página do Notion a ler."`
}

type NotionCreateMeetingNotesArgs struct {
	ParentPageID string   `json:"parent_page_id" jsonschema:"ID da página pai onde criar a ata no Notion."`
	Title        string   `json:"title" jsonschema:"Título da ata de reunião."`
	Content      string   `json:"content" jsonschema:"Resumo e decisões da reunião."`
	ActionItems  []string `json:"action_items,omitempty" jsonschema:"Lista de tarefas extraídas para checklist."`
}

type LinearQueryArgs struct {
	Query string `json:"query,omitempty" jsonschema:"Termo opcional de busca no Linear."`
}

type LinearCreateIssueArgs struct {
	Title       string `json:"title" jsonschema:"Título da issue técnica."`
	Description string `json:"description,omitempty" jsonschema:"Descrição da issue."`
	TeamID      string `json:"team_id,omitempty" jsonschema:"ID do time no Linear (ex.: ENG)."`
	Priority    int    `json:"priority,omitempty" jsonschema:"Prioridade (0-4)."`
}

type LinearUpdateIssueArgs struct {
	IssueID string `json:"issue_id" jsonschema:"ID da issue no Linear."`
	State   string `json:"state,omitempty" jsonschema:"Novo estado (ex.: In Progress, Done)."`
	Title   string `json:"title,omitempty" jsonschema:"Novo título opcional."`
}

type SlackSearchArgs struct {
	Query string `json:"query" jsonschema:"Termo de busca nas mensagens do Slack."`
	Count string `json:"count,omitempty" jsonschema:"Quantidade máxima de resultados."`
}

type SlackReadChannelArgs struct {
	Channel string `json:"channel" jsonschema:"ID do canal no Slack (ex.: C012345)."`
	Limit   string `json:"limit,omitempty" jsonschema:"Número máximo de mensagens."`
}

type SlackPostMessageArgs struct {
	Channel  string `json:"channel" jsonschema:"ID do canal de destino no Slack."`
	Text     string `json:"text" jsonschema:"Conteúdo da mensagem (sempre exige aprovação humana)."`
	ThreadTS string `json:"thread_ts,omitempty" jsonschema:"Timestamp da thread para responder."`
}

type MapsCheckRouteArgs struct {
	Origin      string `json:"origin" jsonschema:"Endereço ou coordenadas lat,lng de origem."`
	Destination string `json:"destination" jsonschema:"Endereço ou coordenadas lat,lng de destino."`
}

type MapsLeaveAlertArgs struct {
	Origin      string `json:"origin" jsonschema:"Endereço ou coordenadas de origem."`
	Destination string `json:"destination" jsonschema:"Endereço ou coordenadas do compromisso."`
	EventStart  string `json:"event_start" jsonschema:"Data/hora de início do compromisso em RFC3339."`
}

type OutlookListArgs struct {
	Limit string `json:"limit,omitempty" jsonschema:"Quantidade máxima de itens a listar."`
}

type OutlookSendMailArgs struct {
	To      string `json:"to" jsonschema:"E-mail do destinatário."`
	Subject string `json:"subject" jsonschema:"Assunto do e-mail."`
	Body    string `json:"body" jsonschema:"Texto do e-mail (sempre exige aprovação humana)."`
}

type TrelloListBoardsArgs struct{}

type TrelloBoardIDArgs struct {
	BoardID string `json:"board_id" jsonschema:"ID do quadro no Trello."`
}

type TrelloCreateCardArgs struct {
	BoardID string `json:"board_id,omitempty" jsonschema:"ID opcional do quadro no Trello."`
	ListID  string `json:"list_id,omitempty" jsonschema:"ID da lista de destino (se omitido, solicita ao usuário)."`
	Name    string `json:"name" jsonschema:"Título do cartão no Trello."`
	Desc    string `json:"desc,omitempty" jsonschema:"Descrição do cartão."`
}

type TrelloMoveCardArgs struct {
	CardID string `json:"card_id" jsonschema:"ID do cartão no Trello."`
	ListID string `json:"list_id" jsonschema:"ID da lista de destino."`
}

var integrationsAtomicSpecs = []AtomicToolSpec{
	// Bloco 2: Notion & Linear
	{AtomicName: "notion_search", ToolsetName: domain.ToolsetNotion, Operation: "search", Description: "Pesquisa páginas e databases no Notion do usuário.", ActionKey: "notion:read"},
	{AtomicName: "notion_read_page", ToolsetName: domain.ToolsetNotion, Operation: "read_page", Description: "Lê o conteúdo em Markdown de uma página do Notion.", ActionKey: "notion:read"},
	{AtomicName: "notion_create_meeting_notes", ToolsetName: domain.ToolsetNotion, Operation: "create_meeting_notes", Description: "Cria uma ata de reunião no Notion com checklist de tarefas.", ActionKey: "notion:write"},
	{AtomicName: "linear_list_my_issues", ToolsetName: domain.ToolsetLinear, Operation: "list_my_issues", Description: "Lista as issues atribuídas ao usuário no Linear.", ActionKey: "linear:read"},
	{AtomicName: "linear_search_issues", ToolsetName: domain.ToolsetLinear, Operation: "search_issues", Description: "Pesquisa issues técnicas no Linear.", ActionKey: "linear:read"},
	{AtomicName: "linear_create_issue", ToolsetName: domain.ToolsetLinear, Operation: "create_issue", Description: "Cria uma issue ou bug no Linear.", ActionKey: "linear:write"},
	{AtomicName: "linear_update_issue", ToolsetName: domain.ToolsetLinear, Operation: "update_issue", Description: "Atualiza estado ou título de uma issue no Linear.", ActionKey: "linear:write"},
	// Bloco 3: Slack & Google Maps
	{AtomicName: "slack_search_messages", ToolsetName: domain.ToolsetSlack, Operation: "slack_search_messages", Description: "Pesquisa mensagens em canais do Slack.", ActionKey: "slack:read"},
	{AtomicName: "slack_read_channel", ToolsetName: domain.ToolsetSlack, Operation: "slack_read_channel", Description: "Lê o histórico recente de um canal do Slack.", ActionKey: "slack:read"},
	{AtomicName: "slack_post_message", ToolsetName: domain.ToolsetSlack, Operation: "slack_post_message", Description: "Publica mensagem em um canal ou thread do Slack (sempre exige confirmação).", ActionKey: "slack:post"},
	{AtomicName: "maps_check_route", ToolsetName: domain.ToolsetMapsCommute, Operation: "check_route", Description: "Calcula tempo de deslocamento em trânsito real via Google Maps.", ActionKey: "maps:read"},
	{AtomicName: "maps_leave_alert", ToolsetName: domain.ToolsetMapsCommute, Operation: "leave_alert", Description: "Calcula o horário ideal de saída para um compromisso presencial.", ActionKey: "maps:read"},
	// Bloco 4: Microsoft 365 & Trello
	{AtomicName: "outlook_list_events", ToolsetName: domain.ToolsetOutlook, Operation: "list_events", Description: "Lista compromissos da agenda do Outlook/Teams.", ActionKey: "oevt"},
	{AtomicName: "outlook_list_messages", ToolsetName: domain.ToolsetOutlook, Operation: "list_messages", Description: "Lista e-mails recentes do Outlook (Microsoft 365).", ActionKey: "omail"},
	{AtomicName: "outlook_send_mail", ToolsetName: domain.ToolsetOutlook, Operation: "send_mail", Description: "Envia um e-mail pelo Outlook (sempre exige confirmação).", ActionKey: "omailsend"},
	{AtomicName: "trello_list_boards", ToolsetName: domain.ToolsetTrello, Operation: "list_boards", Description: "Lista quadros ativos do usuário no Trello.", ActionKey: "trello:read"},
	{AtomicName: "trello_list_cards", ToolsetName: domain.ToolsetTrello, Operation: "list_cards_by_board", Description: "Lista os cartões de um quadro no Trello.", ActionKey: "trello:read"},
	{AtomicName: "trello_create_card", ToolsetName: domain.ToolsetTrello, Operation: "create_card", Description: "Cria um cartão em uma lista do Trello.", ActionKey: "trello:write"},
	{AtomicName: "trello_move_card", ToolsetName: domain.ToolsetTrello, Operation: "move_card", Description: "Move um cartão do Trello para outra lista.", ActionKey: "trello:write"},
}

func (b *ToolsetBridge) buildIntegrationsTypedTool(spec AtomicToolSpec, ts domain.DomainToolset) (tool.Tool, bool, error) {
	switch spec.AtomicName {
	case "notion_search":
		ft, err := newTypedAtomicTool[NotionSearchArgs](b, spec, ts)
		return ft, true, err
	case "notion_read_page":
		ft, err := newTypedAtomicTool[NotionReadPageArgs](b, spec, ts)
		return ft, true, err
	case "notion_create_meeting_notes":
		ft, err := newTypedAtomicTool[NotionCreateMeetingNotesArgs](b, spec, ts)
		return ft, true, err
	case "linear_list_my_issues", "linear_search_issues":
		ft, err := newTypedAtomicTool[LinearQueryArgs](b, spec, ts)
		return ft, true, err
	case "linear_create_issue":
		ft, err := newTypedAtomicTool[LinearCreateIssueArgs](b, spec, ts)
		return ft, true, err
	case "linear_update_issue":
		ft, err := newTypedAtomicTool[LinearUpdateIssueArgs](b, spec, ts)
		return ft, true, err
	case "slack_search_messages":
		ft, err := newTypedAtomicTool[SlackSearchArgs](b, spec, ts)
		return ft, true, err
	case "slack_read_channel":
		ft, err := newTypedAtomicTool[SlackReadChannelArgs](b, spec, ts)
		return ft, true, err
	case "slack_post_message":
		ft, err := newTypedAtomicTool[SlackPostMessageArgs](b, spec, ts)
		return ft, true, err
	case "maps_check_route":
		ft, err := newTypedAtomicTool[MapsCheckRouteArgs](b, spec, ts)
		return ft, true, err
	case "maps_leave_alert":
		ft, err := newTypedAtomicTool[MapsLeaveAlertArgs](b, spec, ts)
		return ft, true, err
	case "outlook_list_events", "outlook_list_messages":
		ft, err := newTypedAtomicTool[OutlookListArgs](b, spec, ts)
		return ft, true, err
	case "outlook_send_mail":
		ft, err := newTypedAtomicTool[OutlookSendMailArgs](b, spec, ts)
		return ft, true, err
	case "trello_list_boards":
		ft, err := newTypedAtomicTool[TrelloListBoardsArgs](b, spec, ts)
		return ft, true, err
	case "trello_list_cards":
		ft, err := newTypedAtomicTool[TrelloBoardIDArgs](b, spec, ts)
		return ft, true, err
	case "trello_create_card":
		ft, err := newTypedAtomicTool[TrelloCreateCardArgs](b, spec, ts)
		return ft, true, err
	case "trello_move_card":
		ft, err := newTypedAtomicTool[TrelloMoveCardArgs](b, spec, ts)
		return ft, true, err
	default:
		return nil, false, nil
	}
}
