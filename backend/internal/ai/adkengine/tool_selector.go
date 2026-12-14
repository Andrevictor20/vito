package adkengine

import (
	"strings"

	"google.golang.org/adk/v2/tool"

	"github.com/andrevmp/vito/backend/internal/domain"
)

const (
	// DefaultMaxToolsPerTurn limita o schema enviado ao modelo a 10 tools por turno (D4 / MLY-14).
	DefaultMaxToolsPerTurn = 10
	// HardMaxToolsPerTurn define o teto máximo permitido em seleção dinâmica.
	HardMaxToolsPerTurn = 12
)

// MacroToolSpec consolida operações atômicas de um domínio sob uma macro-tool com aliases legados.
type MacroToolSpec struct {
	MacroName   string
	ToolsetName domain.ToolsetName
	Actions     []string
	Description string
}

var domainMacroSpecs = []MacroToolSpec{
	{
		MacroName:   "calendar_manager",
		ToolsetName: domain.ToolsetCalendar,
		Actions:     []string{"list_events", "create_event", "delete_event"},
		Description: "Gerencia agenda: listar, criar e remover compromissos.",
	},
	{
		MacroName:   "task_manager",
		ToolsetName: domain.ToolsetTaskPending,
		Actions:     []string{"list_todos", "create_todo", "complete_todo", "delete_todo"},
		Description: "Gerencia tarefas e pendências do usuário.",
	},
	{
		MacroName:   "finance_query",
		ToolsetName: domain.ToolsetFinance,
		Actions:     []string{"get_summary", "get_accounts", "list_transactions", "get_budgets", "get_cards", "get_spending_by_category", "detect_subscriptions_and_recurring", "simulate_savings_plan", "get_spending_limits_status"},
		Description: "Consulta e analisa finanças, Safe-to-Spend, faturas, limites e assinaturas.",
	},
	{
		MacroName:   "comms_manager",
		ToolsetName: domain.ToolsetWhatsApp,
		Actions:     []string{"search_messages", "recent_chats", "send_message", "search_emails", "create_draft", "send_email"},
		Description: "Gerencia mensagens de WhatsApp e e-mails do Gmail sob HITL.",
	},
	{
		MacroName:   "bots_manager",
		ToolsetName: domain.ToolsetBots,
		Actions:     []string{"list_triggers", "create_trigger", "delete_trigger", "save_routine_memory", "update_routine"},
		Description: "Gerencia rotinas, bots e vigílias proativas.",
	},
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
	if containsAnyCue(lower, "fatura", "cart", "saldo", "gast", "finan", "limite", "orçament", "orcament", "pix", "boleto", "ifood", "economiz") {
		add(domain.ToolsetFinance)
	}
	if containsAnyCue(lower, "whatsapp", "zap", "mensagem", "e-mail", "email", "gmail") {
		add(domain.ToolsetWhatsApp, domain.ToolsetGmail)
	}
	if containsAnyCue(lower, "telegram", "tg") {
		add(domain.ToolsetTelegram)
	}
	if containsAnyCue(lower, "pesquis", "cotação", "cotacao", "notícia", "noticia", "selic", "dólar", "dolar", "http", "site", "página", "pagina", "naveg", "compar") {
		add(domain.ToolsetWebSearch, domain.ToolsetBrowserAutomation)
	}
	if containsAnyCue(lower, "drive", "docs", "doc ", "documento", "planilha", "sheets", "google doc", "google sheet") {
		add(domain.ToolsetGoogleWorkspace)
	}
	if containsAnyCue(lower, "clima", "tempo", "chuva", "previsão", "previsao", "calcul", "juros", "parcela", "conver", "câmbio", "cambio", "lembrete", "imagem", "gere uma imagem") {
		add(domain.ToolsetDailyUtilities)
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
	if containsAnyCue(lower, "maps", "trânsito", "transito", "rota", "deslocamento", "tráfego", "trafego") {
		add(domain.ToolsetMapsCommute)
	}
	if containsAnyCue(lower, "outlook", "microsoft", "teams", "365") {
		add(domain.ToolsetOutlook)
	}
	if containsAnyCue(lower, "trello", "kanban", "quadro", "cartão", "cartao") {
		add(domain.ToolsetTrello)
	}
	if containsAnyCue(lower, "mcp", "integra", "conecta") {
		add(domain.ToolsetConnectedAppsHub)
	}
	if containsAnyCue(lower, "bot", "rotina", "vigília", "vigilia", "radar") {
		add(domain.ToolsetBots)
	}
	if containsAnyCue(lower, "lembr", "prefer", "memória", "memoria", "perfil") {
		add(domain.ToolsetMemoryProfile)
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
