package adkengine

import (
	"sort"
	"strings"

	"google.golang.org/adk/v2/model"
	"google.golang.org/adk/v2/tool"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/domain"
)

const (
	// DefaultMaxToolsPerTurn limita o schema enviado ao modelo a 10 tools por turno (D4 / MLY-14).
	DefaultMaxToolsPerTurn = 10
	// HardMaxToolsPerTurn define o teto máximo permitido em seleção dinâmica.
	HardMaxToolsPerTurn = 16
)

// MacroToolSpec consolida operações atômicas de um domínio sob uma macro-tool com aliases legados.
type MacroToolSpec struct {
	MacroName   string
	ToolsetName domain.ToolsetName
	Actions     []string
	Description string
}

var domainMacroSpecs = []MacroToolSpec{
	{MacroName: "calendar_manager", ToolsetName: domain.ToolsetCalendar, Actions: []string{"list_events", "create_event", "delete_event"}, Description: "Gerencia agenda: listar, criar e remover compromissos."},
	{MacroName: "task_manager", ToolsetName: domain.ToolsetTaskPending, Actions: []string{"list_todos", "create_todo", "complete_todo", "delete_todo"}, Description: "Gerencia tarefas e pendências do usuário."},
	{MacroName: "finance_query", ToolsetName: domain.ToolsetFinance, Actions: []string{"get_summary", "get_accounts", "list_transactions", "get_budgets", "get_cards", "get_spending_by_category", "detect_subscriptions_and_recurring", "simulate_savings_plan", "get_spending_limits_status"}, Description: "Consulta e analisa finanças, Safe-to-Spend, faturas, limites e assinaturas."},
	{MacroName: "comms_manager", ToolsetName: domain.ToolsetWhatsApp, Actions: []string{"search_messages", "recent_chats", "send_message", "search_emails", "create_draft", "send_email"}, Description: "Gerencia mensagens de WhatsApp e e-mails do Gmail sob HITL."},
	{MacroName: "bots_manager", ToolsetName: domain.ToolsetBots, Actions: []string{"list_triggers", "create_trigger", "delete_trigger", "save_routine_memory", "update_routine"}, Description: "Gerencia rotinas, bots e vigílias proativas."},
}

// SelectToolsForTurn seleciona dinamicamente apenas as tools dos domínios da intenção (<= 12).
func SelectToolsForTurn(bridge *ToolsetBridge, userText string, maxTools int) []tool.Tool {
	if bridge == nil {
		return nil
	}
	if maxTools <= 0 {
		maxTools = DefaultMaxToolsPerTurn
	}
	if maxTools > HardMaxToolsPerTurn {
		maxTools = HardMaxToolsPerTurn
	}

	domains := inferRelevantToolsets(strings.ToLower(strings.TrimSpace(userText)))
	selected := bridge.BuildDomainTools(domains...)
	if len(selected) <= maxTools {
		return selected
	}
	return selected[:maxTools]
}

// ResolveMacroOrAtomicCall resolve macro-tools consolidadas (campo action/operation) ou aliases atômicos legados.
func ResolveMacroOrAtomicCall(bridge *ToolsetBridge, toolName string, args map[string]any) (*ToolResolution, bool) {
	if bridge == nil {
		return nil, false
	}

	// 1. Tenta resolução canônica/atômica direta (retrocompatibilidade total com bots e testes).
	if res, ok := bridge.ResolveCall(toolName, args); ok && res != nil && res.Operation != "default" {
		return res, true
	}

	// 2. Resolve macro-tools do Plano 16 com campo `action` ou `operation`.
	op := ""
	if v, ok := args["action"].(string); ok && strings.TrimSpace(v) != "" {
		op = strings.TrimSpace(v)
	} else if v, ok := args["operation"].(string); ok && strings.TrimSpace(v) != "" {
		op = strings.TrimSpace(v)
	}
	if op == "" {
		return bridge.ResolveCall(toolName, args)
	}

	targetTS := resolveToolsetForMacro(toolName, op)
	if targetTS == "" {
		return bridge.ResolveCall(toolName, args)
	}
	ts, exists := bridge.registry.Get(targetTS)
	if !exists || ts == nil {
		return nil, false
	}

	cleanArgs := make(map[string]any, len(args))
	for k, v := range args {
		if k == "action" || k == "operation" {
			continue
		}
		cleanArgs[k] = v
	}
	return &ToolResolution{
		Toolset:   ts,
		Operation: op,
		Params:    extractCleanParams(cleanArgs),
	}, true
}

func resolveToolsetForMacro(macroName, op string) domain.ToolsetName {
	switch strings.ToLower(strings.TrimSpace(macroName)) {
	case "calendar_manager":
		return domain.ToolsetCalendar
	case "task_manager", string(domain.ToolsetTaskPending):
		return domain.ToolsetTaskPending
	case "finance_query", string(domain.ToolsetFinance):
		return domain.ToolsetFinance
	case "bots_manager", string(domain.ToolsetBots):
		return domain.ToolsetBots
	case "comms_manager":
		if strings.Contains(op, "email") || strings.Contains(op, "draft") {
			return domain.ToolsetGmail
		}
		return domain.ToolsetWhatsApp
	default:
		return ""
	}
}

func inferRelevantToolsets(lower string) []domain.ToolsetName {
	lower = strings.ToLower(strings.TrimSpace(lower))
	var out []domain.ToolsetName
	add := func(ts ...domain.ToolsetName) {
		for _, cand := range ts {
			exists := false
			for _, cur := range out {
				if cur == cand {
					exists = true
					break
				}
			}
			if !exists {
				out = append(out, cand)
			}
		}
	}

	if containsAnyCue(lower, "agenda", "compromiss", "reuni", "horário", "horario", "dentista", "booking") {
		add(domain.ToolsetCalendar, domain.ToolsetMeetingBooking)
	}
	if containsAnyCue(lower, "tarefa", "pendên", "penden", "lista", "lembrete", "todo") {
		add(domain.ToolsetTaskPending)
	}
	if containsAnyCue(lower, "fatura", "cart", "saldo", "gast", "finan", "limite", "orçament", "orcament", "pix", "boleto", "ifood", "economiz", "assinatura", "recorrent", "conta fixa", "contas fixas", "despesa fixa", "despesas fixas", "gasto fixo", "gastos fixos", "mensalidade") {
		add(domain.ToolsetFinance)
	}
	if containsAnyCue(lower, "whatsapp", "zap", "mensagem") {
		add(domain.ToolsetWhatsApp)
	}
	if containsAnyCue(lower, "e-mail", "email", "gmail", "caixa de entrada", "inbox") {
		add(domain.ToolsetConnectedAppsHub)
	}
	if containsAnyCue(lower, "telegram", "tg") {
		add(domain.ToolsetTelegram)
	}
	if containsAnyCue(lower, "pesquis", "cotação", "cotacao", "notícia", "noticia", "selic", "dólar", "dolar", "http", "site", "página", "pagina", "naveg", "compar") {
		add(domain.ToolsetWebSearch, domain.ToolsetBrowserAutomation)
	}
	if containsAnyCue(lower, "drive", "docs", "doc ", "documento", "planilha", "sheets", "google doc", "google sheet") {
		add(domain.ToolsetConnectedAppsHub)
	}
	if containsAnyCue(lower, "csv", "extrato", "tabela", "sandbox", "gráfico", "grafico", "página", "pagina", "site", "html", "artefato", "artifact", "landing", "dashboard", "protótipo", "prototipo", "svg", "mermaid", "calculadora") {
		add(domain.ToolsetCodeSandbox)
	}
	if containsAnyCue(lower, "clima", "tempo", "chuva", "previsão", "previsao", "calcul", "juros", "parcela", "conver", "câmbio", "cambio", "lembrete", "imagem", "gere uma imagem") {
		add(domain.ToolsetDailyUtilities, domain.ToolsetCodeSandbox)
	}
	if containsAnyCue(lower, "notion") {
		add(domain.ToolsetNotion)
	}
	if containsAnyCue(lower, "linear", "issue", "ticket") {
		add(domain.ToolsetLinear)
	}
	if containsAnyCue(lower, "slack", "canal") {
		add(domain.ToolsetSlack)
	}
	if containsAnyCue(lower,
		"maps", "mapa", "trânsito", "transito", "rota", "deslocamento", "tráfego", "trafego",
		"quanto demora", "quanto tempo", "sair daqui", "sair de", "como chegar", "chegar em",
		"chegar no", "chegar na", "ir para", "ir pra", "ir pro", "ir pros", "ir pras",
		"rota pro", "rota pra", "distância", "distancia", "trajeto",
		"caminho", "endereço", "endereco", "rua ", "avenida", "aeroporto", "shopping",
		"perto", "localização", "localizacao", "gps",
	) {
		add(domain.ToolsetMapsCommute)
	}
	if containsAnyCue(lower, "outlook", "microsoft", "teams", "365") {
		add(domain.ToolsetOutlook)
	}
	if containsAnyCue(lower, "trello", "kanban", "quadro", "cartão", "cartao") {
		add(domain.ToolsetTrello)
	}
	if containsAnyCue(lower,
		"mcp", "integra", "conecta", "composio", "fathom", "circleback", "reunião", "reuniao",
		"transcrição", "transcricao", "calendly", "zoom", "teams", "meet", "todoist", "clickup",
		"asana", "jira", "monday", "airtable", "github", "gitlab", "supabase", "sentry", "stripe",
		"hubspot", "pipedrive", "attio", "canva", "figma", "miro", "dropbox", "onedrive", "youtube",
		"linkedin", "discord", "reddit", "notion", "linear", "slack", "trello", "outlook",
	) {
		add(domain.ToolsetConnectedAppsHub)
	}
	if containsAnyCue(lower, "bot", "rotina", "vigília", "vigilia", "radar") {
		add(domain.ToolsetBots)
	}
	if containsAnyCue(lower, "lembr", "prefer", "memória", "memoria", "perfil") {
		add(domain.ToolsetMemoryProfile)
	}
	if containsAnyCue(lower,
		"tema", "modo escuro", "modo claro", "modo sistema", "dark mode", "light mode", "dark", "light",
		"escurec", "clareia", "clarear", "fundo preto", "fundo branco", "troca a cor", "interface", "layout", "cor do app", "aparência", "aparencia",
		"abre a tela", "abra a tela", "abrir a tela", "abre as configurações", "abre configurações",
		"vai para a tela", "vai pra tela", "ir para a tela", "ir pra tela", "navega", "mostra a tela", "mostre a tela",
		"desconectar", "conectar app", "alias", "chamamento", "configuraç", "configurac", "config",
		"exportar dados", "exportação", "lgpd", "privacidade", "suporte", "ajuda", "sobre o app",
		"notificaç", "notificac", "silencia", "muta", "autonomia", "emoji", "voz", "proativo", "assistido",
		"mais curto", "mais detalhad", "estilo de resposta", "muda o estilo", "provedor", "chave api", "byok",
		"plano", "assinatura", "desativa", "ativa ", "desliga", "liga ", "ajuste", "ajustar",
	) {
		add(domain.ToolsetAppSettings)
	}
	if len(out) == 0 {
		add(domain.ToolsetCalendar, domain.ToolsetTaskPending, domain.ToolsetMemoryProfile)
	}
	return out
}

func containsAnyCue(text string, cues ...string) bool {
	for _, c := range cues {
		if strings.Contains(text, c) {
			return true
		}
	}
	return false
}

// PruneLLMRequestTools reduz dinamicamente o schema enviado ao modelo para no máximo `maxTools`
// declarações no BeforeModel, preservando tools estruturais (transfer_to_agent, load_memory)
// e priorizando declarações dos domínios da intenção do turno (D4 / MLY-14).
func PruneLLMRequestTools(llmReq *model.LLMRequest, userText string, maxTools int) {
	if llmReq == nil || llmReq.Config == nil || len(llmReq.Config.Tools) == 0 {
		return
	}
	if maxTools <= 0 {
		maxTools = HardMaxToolsPerTurn
	}

	total := 0
	for _, gt := range llmReq.Config.Tools {
		if gt != nil {
			total += len(gt.FunctionDeclarations)
		}
	}
	lowerText := strings.ToLower(strings.TrimSpace(userText))
	recurringFinance := hasFinanceRecurringCue(lowerText)
	relevantList := inferRelevantToolsets(lowerText)
	relevantSet := make(map[domain.ToolsetName]bool, len(relevantList))
	for _, ts := range relevantList {
		relevantSet[ts] = true
	}

	type indexedDecl struct {
		toolIdx int
		decl    *genai.FunctionDeclaration
		layer   int
		score   int
	}

	var candidates []indexedDecl
	for ti, gt := range llmReq.Config.Tools {
		if gt == nil {
			continue
		}
		for _, fd := range gt.FunctionDeclarations {
			if fd == nil {
				continue
			}
			score := scoreToolDeclaration(fd.Name, relevantSet)
			if recurringFinance && strings.EqualFold(strings.TrimSpace(fd.Name), "finance_detect_subscriptions") {
				score = 2
			}
			layer := toolDeclarationLayer(fd.Name, relevantSet)
			candidates = append(candidates, indexedDecl{toolIdx: ti, decl: fd, layer: layer, score: score})
		}
	}

	// Ordenação determinística estável append-only mesmo quando total <= maxTools:
	// Camada 0: estruturais (ask_user_options, load_memory, transfer_to_agent) em ordem alfabética.
	// Camada 1: domínio relevante em ordem alfabética.
	// Camada 2: descobertas / hub_* / demais em ordem alfabética no final.
	sort.SliceStable(candidates, func(i, j int) bool {
		if candidates[i].layer != candidates[j].layer {
			return candidates[i].layer < candidates[j].layer
		}
		return strings.ToLower(candidates[i].decl.Name) < strings.ToLower(candidates[j].decl.Name)
	})

	selected := candidates
	if total > maxTools {
		// Quando o turno pede controle do app (app_settings) sem pedir memória, evita preencher
		// vagas residuais com memory_* para que o modelo não confunda tema/tela com preferência em memória.
		avoidMemoryNoise := relevantSet[domain.ToolsetAppSettings] && !relevantSet[domain.ToolsetMemoryProfile]
		selected = make([]indexedDecl, 0, maxTools)
		for prio := 2; prio >= 0 && len(selected) < maxTools; prio-- {
			for _, c := range candidates {
				if c.score == prio {
					if prio == 0 && avoidMemoryNoise && strings.HasPrefix(strings.ToLower(c.decl.Name), "memory_") {
						continue
					}
					selected = append(selected, c)
					if len(selected) >= maxTools {
						break
					}
				}
			}
		}
		sort.SliceStable(selected, func(i, j int) bool {
			if selected[i].layer != selected[j].layer {
				return selected[i].layer < selected[j].layer
			}
			return strings.ToLower(selected[i].decl.Name) < strings.ToLower(selected[j].decl.Name)
		})
	}

	byTool := make(map[int][]*genai.FunctionDeclaration, len(llmReq.Config.Tools))
	for _, s := range selected {
		byTool[s.toolIdx] = append(byTool[s.toolIdx], s.decl)
	}
	for ti, gt := range llmReq.Config.Tools {
		if gt == nil {
			continue
		}
		if len(gt.FunctionDeclarations) > 0 {
			gt.FunctionDeclarations = byTool[ti]
		}
	}
}

func toolDeclarationLayer(name string, relevant map[domain.ToolsetName]bool) int {
	n := strings.ToLower(strings.TrimSpace(name))
	if n == "ask_user_options" || n == "load_memory" || n == "transfer_to_agent" {
		return 0
	}
	if strings.HasPrefix(n, "hub_") {
		return 2
	}
	ts := inferToolsetFromDeclName(n)
	if ts != "" && relevant[ts] {
		return 1
	}
	return 2
}

func hasFinanceRecurringCue(lower string) bool {
	if containsAnyCue(lower, "plano do vito", "vito pro", "meu plano", "upgrade") {
		return false
	}
	return containsAnyCue(lower,
		"assinatura", "assinaturas",
		"conta fixa", "contas fixas",
		"recorrent",
		"despesa fixa", "despesas fixas",
		"gasto fixo", "gastos fixos",
		"mensalidade",
	)
}

var vaultOnlyToolPrefixes = map[string]string{
	"trello_":  "trello",
	"slack_":   "slack",
	"linear_":  "linear",
	"notion_":  "notion",
	"outlook_": "outlook",
}

// StripDisconnectedVaultTools remove declarações de tools Vault-only cujo provider não esteja conectado.
func StripDisconnectedVaultTools(llmReq *model.LLMRequest, connectedVault map[string]bool) {
	if llmReq == nil || llmReq.Config == nil || connectedVault == nil {
		return
	}
	for _, gt := range llmReq.Config.Tools {
		if gt == nil || len(gt.FunctionDeclarations) == 0 {
			continue
		}
		kept := gt.FunctionDeclarations[:0]
		for _, fd := range gt.FunctionDeclarations {
			if fd == nil {
				continue
			}
			lowerName := strings.ToLower(strings.TrimSpace(fd.Name))
			drop := false
			for prefix, provider := range vaultOnlyToolPrefixes {
				if strings.HasPrefix(lowerName, prefix) && !connectedVault[provider] {
					drop = true
					break
				}
			}
			if !drop {
				kept = append(kept, fd)
			}
		}
		gt.FunctionDeclarations = kept
	}
}

func scoreToolDeclaration(name string, relevant map[domain.ToolsetName]bool) int {
	n := strings.ToLower(strings.TrimSpace(name))
	if n == "transfer_to_agent" || n == "load_memory" || n == "ask_user_options" {
		return 2
	}
	if n == "sandbox_create_artifact" && relevant[domain.ToolsetCodeSandbox] {
		return 2
	}
	if (n == "hub_discover_actions" || n == "hub_invoke_actions") && relevant[domain.ToolsetConnectedAppsHub] {
		return 2
	}
	if strings.HasPrefix(n, "app_") && relevant[domain.ToolsetAppSettings] {
		return 2
	}
	if strings.HasPrefix(n, "maps_") && relevant[domain.ToolsetMapsCommute] {
		return 2
	}
	ts := inferToolsetFromDeclName(n)
	if ts != "" && relevant[ts] {
		return 1
	}
	return 0
}

var toolPrefixMap = []struct {
	prefix string
	ts     domain.ToolsetName
}{
	{"calendar_", domain.ToolsetCalendar},
	{"todo_", domain.ToolsetTaskPending},
	{"task_", domain.ToolsetTaskPending},
	{"booking_", domain.ToolsetMeetingBooking},
	{"meeting_", domain.ToolsetMeetingBooking},
	{"whatsapp_", domain.ToolsetWhatsApp},
	{"gmail_", domain.ToolsetGmail},
	{"finance_", domain.ToolsetFinance},
	{"web_", domain.ToolsetWebSearch},
	{"browser_", domain.ToolsetBrowserAutomation},
	{"gdrive_", domain.ToolsetGoogleWorkspace},
	{"gdocs_", domain.ToolsetGoogleWorkspace},
	{"gsheets_", domain.ToolsetGoogleWorkspace},
	{"util_", domain.ToolsetDailyUtilities},
	{"sandbox_", domain.ToolsetCodeSandbox},
	{"hub_", domain.ToolsetConnectedAppsHub},
	{"bot_", domain.ToolsetBots},
	{"memory_", domain.ToolsetMemoryProfile},
	{"telegram_", domain.ToolsetTelegram},
	{"notion_", domain.ToolsetNotion},
	{"linear_", domain.ToolsetLinear},
	{"slack_", domain.ToolsetSlack},
	{"maps_", domain.ToolsetMapsCommute},
	{"outlook_", domain.ToolsetOutlook},
	{"trello_", domain.ToolsetTrello},
	{"app_", domain.ToolsetAppSettings},
}

func inferToolsetFromDeclName(n string) domain.ToolsetName {
	for _, entry := range toolPrefixMap {
		if strings.HasPrefix(n, entry.prefix) {
			return entry.ts
		}
	}
	return ""
}
