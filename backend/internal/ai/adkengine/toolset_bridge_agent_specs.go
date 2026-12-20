package adkengine

import (
	"google.golang.org/adk/v2/tool"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// --- Schemas tipados para Browser Interativo (Plano 14 - Onda A1) ---

type BrowserOpenArgs struct {
	URL string `json:"url" jsonschema:"URL HTTP/HTTPS pública da página a ser aberta no navegador interativo."`
}

type BrowserInspectArgs struct {
	Filter string `json:"filter,omitempty" jsonschema:"Filtro opcional por texto, tag ou papel (ex.: botão, preço, busca)."`
}

type BrowserExtractArgs struct {
	Mode string `json:"mode,omitempty" jsonschema:"Modo de extração: markdown, links ou structured_data."`
}

type BrowserClickArgs struct {
	ElementID   string `json:"element_id" jsonschema:"ID curto retornado por browser_inspect (ex.: e1, e4)."`
	Intent      string `json:"intent,omitempty" jsonschema:"Motivo do clique (ex.: paginação, filtro, comprar, login)."`
	ElementText string `json:"element_text,omitempty" jsonschema:"Texto visível do elemento para auditoria de segurança."`
	ElementType string `json:"element_type,omitempty" jsonschema:"Tipo HTML opcional do elemento."`
}

type BrowserFillArgs struct {
	ElementID   string `json:"element_id" jsonschema:"ID curto do campo retornado por browser_inspect."`
	Value       string `json:"value" jsonschema:"Valor a preencher no campo."`
	Submit      bool   `json:"submit,omitempty" jsonschema:"Se true, submete o formulário após preencher."`
	Intent      string `json:"intent,omitempty" jsonschema:"Contexto do preenchimento."`
	ElementText string `json:"element_text,omitempty" jsonschema:"Rótulo/placeholder do campo."`
	ElementType string `json:"element_type,omitempty" jsonschema:"Tipo do campo (ex.: search, text)."`
}

type BrowserCloseArgs struct{}

// --- Schemas tipados para Deep Research (Plano 14 - Onda A2) ---

type WebDeepResearchArgs struct {
	Topic string `json:"topic" jsonschema:"Tema ou pergunta comparativa que exige pesquisa em múltiplas fontes."`
	Depth string `json:"depth,omitempty" jsonschema:"Profundidade: standard (3 frentes, padrão) ou deep (5 frentes)."`
	Focus string `json:"focus,omitempty" jsonschema:"Foco ou critério prioritário (ex.: preço no Brasil, prós e contras)."`
}

// --- Schemas tipados para Google Docs, Sheets & Drive (Plano 14 - Onda A3) ---

type GDriveSearchArgs struct {
	Query    string `json:"query" jsonschema:"Termo de busca no nome ou conteúdo dos arquivos no Google Drive."`
	MimeType string `json:"mime_type,omitempty" jsonschema:"Filtro opcional de tipo (docs, sheets, pdf ou mimeType completo)."`
	Limit    int    `json:"limit,omitempty" jsonschema:"Quantidade máxima de arquivos retornados (padrão 10)."`
}

type GDriveReadFileArgs struct {
	FileID   string `json:"file_id" jsonschema:"ID do arquivo no Google Drive."`
	MaxChars int    `json:"max_chars,omitempty" jsonschema:"Limite máximo de caracteres exportados (padrão 12000)."`
}

type GDocsReadArgs struct {
	DocumentID string `json:"document_id" jsonschema:"ID do documento no Google Docs."`
}

type GDocsCreateArgs struct {
	Title           string `json:"title" jsonschema:"Título do novo Google Doc."`
	MarkdownContent string `json:"markdown_content" jsonschema:"Conteúdo inicial do documento em Markdown."`
}

type GDocsAppendArgs struct {
	DocumentID      string `json:"document_id" jsonschema:"ID do Google Doc existente."`
	MarkdownContent string `json:"markdown_content" jsonschema:"Seção ou texto em Markdown a adicionar ao final do documento."`
}

type GSheetsReadArgs struct {
	SpreadsheetID string `json:"spreadsheet_id" jsonschema:"ID da planilha no Google Sheets."`
	Range         string `json:"range" jsonschema:"Intervalo A1 (ex.: Página1!A1:D20)."`
}

type GSheetsCreateArgs struct {
	Title     string   `json:"title" jsonschema:"Título da nova planilha no Google Sheets."`
	SheetName string   `json:"sheet_name,omitempty" jsonschema:"Nome da aba inicial (padrão Dados)."`
	Headers   []string `json:"headers,omitempty" jsonschema:"Cabeçalhos opcionais da primeira linha."`
}

type GSheetsAppendRowsArgs struct {
	SpreadsheetID string  `json:"spreadsheet_id" jsonschema:"ID da planilha no Google Sheets."`
	Range         string  `json:"range" jsonschema:"Intervalo destino (ex.: Dados!A:D)."`
	Rows          [][]any `json:"rows" jsonschema:"Linhas a inserir ao final da tabela."`
}

type GSheetsUpdateRangeArgs struct {
	SpreadsheetID string  `json:"spreadsheet_id" jsonschema:"ID da planilha no Google Sheets."`
	Range         string  `json:"range" jsonschema:"Intervalo A1 exato a sobrescrever (ex.: Dados!B2:C5)."`
	Values        [][]any `json:"values" jsonschema:"Matriz de valores a gravar no intervalo (exige confirmação humana)."`
}

// --- Schemas tipados para Utilitários Determinísticos (Plano 14 - Onda A4) ---

type UtilWeatherArgs struct {
	Location string `json:"location" jsonschema:"Cidade ou localidade (ex.: São Paulo, Curitiba)."`
	Days     int    `json:"days,omitempty" jsonschema:"Quantidade de dias de previsão (1 a 7, padrão 3)."`
}

type UtilCalculateArgs struct {
	Expression string `json:"expression" jsonschema:"Expressão matemática ou financeira (ex.: (1250*0.15)+80, juros_compostos(1000,0.01,12), dias_entre(2026-12-13,2026-12-31))."`
}

type UtilConvertArgs struct {
	Value    float64 `json:"value" jsonschema:"Valor numérico a converter (para fusos, use 0 ou o valor desejado)."`
	FromUnit string  `json:"from_unit" jsonschema:"Unidade ou fuso de origem (ex.: km, C, kg, mb, America/Sao_Paulo)."`
	ToUnit   string  `json:"to_unit" jsonschema:"Unidade ou fuso de destino (ex.: mi, F, lb, gb, Europe/Lisbon)."`
	Datetime string  `json:"datetime,omitempty" jsonschema:"Data/hora opcional em ISO 8601 ou YYYY-MM-DD HH:MM para conversão de fuso."`
}

type UtilExchangeRateArgs struct {
	Amount       float64 `json:"amount" jsonschema:"Quantia na moeda de origem (padrão 1)."`
	FromCurrency string  `json:"from_currency" jsonschema:"Código ISO da moeda de origem (ex.: USD, EUR, BRL)."`
	ToCurrency   string  `json:"to_currency" jsonschema:"Código ISO da moeda de destino (ex.: BRL, USD, EUR)."`
}

type UtilQuickReminderArgs struct {
	Message          string `json:"message" jsonschema:"Texto do lembrete rápido."`
	TriggerInMinutes int    `json:"trigger_in_minutes,omitempty" jsonschema:"Disparar em quantos minutos a partir de agora (ex.: 20)."`
	TriggerAt        string `json:"trigger_at,omitempty" jsonschema:"Horário exato opcional em ISO 8601."`
}

type UtilGenerateImageArgs struct {
	Prompt      string `json:"prompt" jsonschema:"Descrição detalhada da imagem a gerar usando a chave BYOK do usuário."`
	AspectRatio string `json:"aspect_ratio,omitempty" jsonschema:"Proporção opcional (1:1, 16:9, 9:16)."`
}

// --- Schemas tipados para Connected Apps Hub (Plano 08 - Bloco 0) ---

type HubDiscoverActionsArgs struct {
	Query    string `json:"query,omitempty" jsonschema:"Termo opcional para filtrar ações disponíveis."`
	Provider string `json:"provider,omitempty" jsonschema:"Chave opcional do provedor/servidor MCP."`
}

type HubDescribeActionArgs struct {
	ActionID string `json:"action_id" jsonschema:"Identificador canônico da ação retornado por hub_discover_actions."`
}

type HubInvokeCall struct {
	ActionID string         `json:"action_id" jsonschema:"Identificador canônico da ação."`
	Params   map[string]any `json:"params,omitempty" jsonschema:"Parâmetros de entrada da ação."`
}

type HubInvokeActionsArgs struct {
	Calls []HubInvokeCall `json:"calls" jsonschema:"Lista de chamadas a executar no hub de aplicativos conectados."`
}

// --- Schemas tipados para Telegram Bot (Plano 08 - Bloco 1) ---

type TelegramSendOwnerBriefingArgs struct {
	Text string `json:"text" jsonschema:"Texto em Markdown a enviar ao proprietário autorizado no Telegram."`
}

type TelegramSendMessageArgs struct {
	TargetChatID string `json:"target_chat_id,omitempty" jsonschema:"Chat ID de destino (opcional; se omitido, envia ao proprietário)."`
	Text         string `json:"text" jsonschema:"Texto da mensagem a enviar no Telegram."`
}

// --- Schemas tipados para Code Sandbox (Plano 16 - Onda M7) ---

type SandboxEvalArgs struct {
	Expression string `json:"expression" jsonschema:"Expressão matemática ou financeira (suporta round, abs, min, max, sqrt, pow, compound, pmt)."`
}

type SandboxAnalyzeCSVArgs struct {
	CSV        string `json:"csv" jsonschema:"Conteúdo CSV completo em texto para análise estatística em memória."`
	GroupByCol string `json:"group_by_col,omitempty" jsonschema:"Nome opcional da coluna de agrupamento (ex.: categoria)."`
	ValueCol   string `json:"value_col,omitempty" jsonschema:"Nome opcional da coluna numérica a somar no agrupamento."`
}

type SandboxFormatTableArgs struct {
	Headers  []string   `json:"headers" jsonschema:"Cabeçalhos das colunas da tabela."`
	Rows     [][]string `json:"rows" jsonschema:"Linhas da tabela."`
	LabelCol int        `json:"label_col,omitempty" jsonschema:"Índice opcional da coluna de rótulo para série de gráfico."`
	ValueCol int        `json:"value_col,omitempty" jsonschema:"Índice opcional da coluna numérica para série de gráfico."`
}

type SandboxCreateArtifactArgs struct {
	ArtifactID  string `json:"artifact_id,omitempty" jsonschema:"ID opcional para atualizar um artefato existente."`
	Title       string `json:"title" jsonschema:"Título curto exibido no cabeçalho do artefato."`
	Kind        string `json:"kind,omitempty" jsonschema:"Tipo do artefato: html, svg, mermaid ou markdown."`
	Code        string `json:"code" jsonschema:"Código autocontido do artefato (HTML/CSS/JS, SVG, Mermaid ou Markdown)."`
	Description string `json:"description,omitempty" jsonschema:"Resumo breve do que o artefato faz."`
	Version     int    `json:"version,omitempty" jsonschema:"Número da versão (use 2, 3... ao atualizar)."`
}

var plano14AtomicSpecs = []AtomicToolSpec{
	// Browser Automation (Onda A1)
	{AtomicName: "browser_open", ToolsetName: domain.ToolsetBrowserAutomation, Operation: "open", Description: "Abre uma URL dinâmica/SPA no navegador interativo e extrai texto e contagem de elementos.", ActionKey: "browser:read"},
	{AtomicName: "browser_inspect", ToolsetName: domain.ToolsetBrowserAutomation, Operation: "inspect", Description: "Lista botões, links e campos interativos indexados (e1, e2...) da página atual.", ActionKey: "browser:read"},
	{AtomicName: "browser_extract", ToolsetName: domain.ToolsetBrowserAutomation, Operation: "extract", Description: "Extrai markdown, links ou structured_data da página atualmente aberta no navegador.", ActionKey: "browser:read"},
	{AtomicName: "browser_click", ToolsetName: domain.ToolsetBrowserAutomation, Operation: "click", Description: "Clica em um elemento indexado (e1, e2...). Ações de compra, login ou envio exigem confirmação.", ActionKey: "browser:interact"},
	{AtomicName: "browser_fill", ToolsetName: domain.ToolsetBrowserAutomation, Operation: "fill", Description: "Preenche um campo indexado (e1, e2...) no navegador.", ActionKey: "browser:interact"},
	{AtomicName: "browser_close", ToolsetName: domain.ToolsetBrowserAutomation, Operation: "close", Description: "Encerra a sessão ativa do navegador interativo e libera memória.", ActionKey: "browser:read"},
	// Deep Research (Onda A2)
	{AtomicName: "web_deep_research", ToolsetName: domain.ToolsetWebSearch, Operation: "deep_research", Description: "Executa pesquisa profunda multi-frentes em paralelo (SearXNG + WebReader/CDP) e sintetiza relatório com citações.", ActionKey: "web:deep_research"},
	// Google Docs, Sheets & Drive (Onda A3)
	{AtomicName: "gdrive_search", ToolsetName: domain.ToolsetGoogleWorkspace, Operation: "gdrive_search", Description: "Pesquisa documentos, planilhas e arquivos no Google Drive do usuário.", ActionKey: "gws:read"},
	{AtomicName: "gdrive_read_file", ToolsetName: domain.ToolsetGoogleWorkspace, Operation: "gdrive_read_file", Description: "Lê o conteúdo textual/CSV de um arquivo no Google Drive.", ActionKey: "gws:read"},
	{AtomicName: "gdocs_read", ToolsetName: domain.ToolsetGoogleWorkspace, Operation: "gdocs_read", Description: "Lê o conteúdo completo de um documento do Google Docs.", ActionKey: "gws:read"},
	{AtomicName: "gdocs_create", ToolsetName: domain.ToolsetGoogleWorkspace, Operation: "gdocs_create", Description: "Cria um novo Google Doc formatado a partir de Markdown e retorna link clicável.", ActionKey: "gws:docs_write"},
	{AtomicName: "gdocs_append", ToolsetName: domain.ToolsetGoogleWorkspace, Operation: "gdocs_append", Description: "Adiciona texto em Markdown ao final de um Google Doc existente.", ActionKey: "gws:docs_write"},
	{AtomicName: "gsheets_read", ToolsetName: domain.ToolsetGoogleWorkspace, Operation: "gsheets_read", Description: "Lê células de um intervalo A1 em uma planilha do Google Sheets.", ActionKey: "gws:read"},
	{AtomicName: "gsheets_create", ToolsetName: domain.ToolsetGoogleWorkspace, Operation: "gsheets_create", Description: "Cria uma nova planilha no Google Sheets com cabeçalhos opcionais.", ActionKey: "gws:sheets_write"},
	{AtomicName: "gsheets_append_rows", ToolsetName: domain.ToolsetGoogleWorkspace, Operation: "gsheets_append_rows", Description: "Adiciona novas linhas ao final de uma planilha do Google Sheets.", ActionKey: "gws:sheets_write"},
	{AtomicName: "gsheets_update_range", ToolsetName: domain.ToolsetGoogleWorkspace, Operation: "gsheets_update_range", Description: "Sobrescreve células em um intervalo do Google Sheets (sempre exige confirmação humana).", ActionKey: "gws:sheets_write"},
	// Utilitários Determinísticos (Onda A4)
	{AtomicName: "util_weather", ToolsetName: domain.ToolsetDailyUtilities, Operation: "weather", Description: "Consulta previsão do tempo atual e próximos dias para qualquer cidade (Open-Meteo).", ActionKey: "util:read"},
	{AtomicName: "util_calculate", ToolsetName: domain.ToolsetDailyUtilities, Operation: "calculate", Description: "Calcula expressões matemáticas, porcentagens, juros compostos, parcelas e diferença entre datas com precisão.", ActionKey: "util:read"},
	{AtomicName: "util_convert", ToolsetName: domain.ToolsetDailyUtilities, Operation: "convert", Description: "Converte unidades físicas, dados digitais e fusos horários.", ActionKey: "util:read"},
	{AtomicName: "util_exchange_rate", ToolsetName: domain.ToolsetDailyUtilities, Operation: "exchange_rate", Description: "Converte valores entre moedas usando cotação de câmbio real atualizada.", ActionKey: "util:read"},
	{AtomicName: "util_quick_reminder", ToolsetName: domain.ToolsetDailyUtilities, Operation: "quick_reminder", Description: "Agenda um lembrete rápido pontual em X minutos ou em um horário exato.", ActionKey: "util:remind"},
	{AtomicName: "util_generate_image", ToolsetName: domain.ToolsetDailyUtilities, Operation: "generate_image", Description: "Gera uma imagem usando exclusivamente a chave BYOK configurada pelo usuário.", ActionKey: "util:image"},
	// Connected Apps Hub (Plano 08 - Bloco 0)
	{AtomicName: "hub_discover_actions", ToolsetName: domain.ToolsetConnectedAppsHub, Operation: "discover_actions", Description: "Lista ações disponíveis nos aplicativos conectados e servidores MCP do usuário.", ActionKey: "hub:read"},
	{AtomicName: "hub_describe_action", ToolsetName: domain.ToolsetConnectedAppsHub, Operation: "describe_action", Description: "Inspeciona o schema JSON e detalhes de uma ação específica do hub de aplicativos.", ActionKey: "hub:read"},
	{AtomicName: "hub_invoke_actions", ToolsetName: domain.ToolsetConnectedAppsHub, Operation: "invoke_actions", Description: "Executa uma ou mais ações nos aplicativos conectados ou servidores MCP do usuário.", ActionKey: "hub:invoke"},
	// Telegram Bot (Plano 08 - Bloco 1)
	{AtomicName: "telegram_send_owner_briefing", ToolsetName: domain.ToolsetTelegram, Operation: "send_owner_briefing", Description: "Envia aviso ou briefing diretamente ao proprietário no Telegram.", ActionKey: "tg:notify"},
	{AtomicName: "telegram_send_message", ToolsetName: domain.ToolsetTelegram, Operation: "send_message", Description: "Envia mensagem via Telegram (envio para terceiros sempre exige confirmação humana).", ActionKey: "tg:send"},
	// Code Sandbox (Plano 16 - Onda M7)
	{AtomicName: "sandbox_eval_expression", ToolsetName: domain.ToolsetCodeSandbox, Operation: "eval_expression", Description: "Avalia expressão matemática/financeira exata (juros compostos, parcela Price) em sandbox sem rede.", ActionKey: "sandbox:eval"},
	{AtomicName: "sandbox_analyze_csv", ToolsetName: domain.ToolsetCodeSandbox, Operation: "analyze_csv", Description: "Analisa dados CSV em memória (soma, média, mediana, min/max e agrupamento por categoria).", ActionKey: "sandbox:csv"},
	{AtomicName: "sandbox_format_table", ToolsetName: domain.ToolsetCodeSandbox, Operation: "format_table", Description: "Formata tabela Markdown e extrai série estruturada para visualização.", ActionKey: "sandbox:table"},
	{AtomicName: "sandbox_create_artifact", ToolsetName: domain.ToolsetCodeSandbox, Operation: "create_artifact", Description: "Cria ou atualiza um artefato visual interativo renderizado no chat (página web HTML/CSS/JS autocontida, dashboard, calculadora, SVG ou diagrama Mermaid).", ActionKey: "sandbox:artifact"},
}

func (b *ToolsetBridge) buildPlano14TypedTool(spec AtomicToolSpec, ts domain.DomainToolset) (tool.Tool, bool, error) {
	switch spec.AtomicName {
	case "browser_open":
		ft, err := newTypedAtomicTool[BrowserOpenArgs](b, spec, ts)
		return ft, true, err
	case "browser_inspect":
		ft, err := newTypedAtomicTool[BrowserInspectArgs](b, spec, ts)
		return ft, true, err
	case "browser_extract":
		ft, err := newTypedAtomicTool[BrowserExtractArgs](b, spec, ts)
		return ft, true, err
	case "browser_click":
		ft, err := newTypedAtomicTool[BrowserClickArgs](b, spec, ts)
		return ft, true, err
	case "browser_fill":
		ft, err := newTypedAtomicTool[BrowserFillArgs](b, spec, ts)
		return ft, true, err
	case "browser_close":
		ft, err := newTypedAtomicTool[BrowserCloseArgs](b, spec, ts)
		return ft, true, err
	case "web_deep_research":
		ft, err := newTypedAtomicTool[WebDeepResearchArgs](b, spec, ts)
		return ft, true, err
	case "gdrive_search":
		ft, err := newTypedAtomicTool[GDriveSearchArgs](b, spec, ts)
		return ft, true, err
	case "gdrive_read_file":
		ft, err := newTypedAtomicTool[GDriveReadFileArgs](b, spec, ts)
		return ft, true, err
	case "gdocs_read":
		ft, err := newTypedAtomicTool[GDocsReadArgs](b, spec, ts)
		return ft, true, err
	case "gdocs_create":
		ft, err := newTypedAtomicTool[GDocsCreateArgs](b, spec, ts)
		return ft, true, err
	case "gdocs_append":
		ft, err := newTypedAtomicTool[GDocsAppendArgs](b, spec, ts)
		return ft, true, err
	case "gsheets_read":
		ft, err := newTypedAtomicTool[GSheetsReadArgs](b, spec, ts)
		return ft, true, err
	case "gsheets_create":
		ft, err := newTypedAtomicTool[GSheetsCreateArgs](b, spec, ts)
		return ft, true, err
	case "gsheets_append_rows":
		ft, err := newTypedAtomicTool[GSheetsAppendRowsArgs](b, spec, ts)
		return ft, true, err
	case "gsheets_update_range":
		ft, err := newTypedAtomicTool[GSheetsUpdateRangeArgs](b, spec, ts)
		return ft, true, err
	case "util_weather":
		ft, err := newTypedAtomicTool[UtilWeatherArgs](b, spec, ts)
		return ft, true, err
	case "util_calculate":
		ft, err := newTypedAtomicTool[UtilCalculateArgs](b, spec, ts)
		return ft, true, err
	case "util_convert":
		ft, err := newTypedAtomicTool[UtilConvertArgs](b, spec, ts)
		return ft, true, err
	case "util_exchange_rate":
		ft, err := newTypedAtomicTool[UtilExchangeRateArgs](b, spec, ts)
		return ft, true, err
	case "util_quick_reminder":
		ft, err := newTypedAtomicTool[UtilQuickReminderArgs](b, spec, ts)
		return ft, true, err
	case "util_generate_image":
		ft, err := newTypedAtomicTool[UtilGenerateImageArgs](b, spec, ts)
		return ft, true, err
	case "hub_discover_actions":
		ft, err := newTypedAtomicTool[HubDiscoverActionsArgs](b, spec, ts)
		return ft, true, err
	case "hub_describe_action":
		ft, err := newTypedAtomicTool[HubDescribeActionArgs](b, spec, ts)
		return ft, true, err
	case "hub_invoke_actions":
		ft, err := newTypedAtomicTool[HubInvokeActionsArgs](b, spec, ts)
		return ft, true, err
	case "telegram_send_owner_briefing":
		ft, err := newTypedAtomicTool[TelegramSendOwnerBriefingArgs](b, spec, ts)
		return ft, true, err
	case "telegram_send_message":
		ft, err := newTypedAtomicTool[TelegramSendMessageArgs](b, spec, ts)
		return ft, true, err
	case "sandbox_eval_expression":
		ft, err := newTypedAtomicTool[SandboxEvalArgs](b, spec, ts)
		return ft, true, err
	case "sandbox_analyze_csv":
		ft, err := newTypedAtomicTool[SandboxAnalyzeCSVArgs](b, spec, ts)
		return ft, true, err
	case "sandbox_format_table":
		ft, err := newTypedAtomicTool[SandboxFormatTableArgs](b, spec, ts)
		return ft, true, err
	case "sandbox_create_artifact":
		ft, err := newTypedAtomicTool[SandboxCreateArtifactArgs](b, spec, ts)
		return ft, true, err
	default:
		return nil, false, nil
	}
}
