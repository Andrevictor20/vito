package adkengine

import (
	"encoding/json"
	"fmt"
	"log"
	"strings"

	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/tool"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

// ToolResolution descreve como uma tool invocada pela LLM mapeia para um DomainToolset e operação.
type ToolResolution struct {
	Toolset   domain.DomainToolset
	Operation string
	Params    json.RawMessage
}

// AtomicToolSpec especifica uma functiontool atômica derivada de um DomainToolset.
type AtomicToolSpec struct {
	AtomicName  string
	ToolsetName domain.ToolsetName
	Operation   string
	Description string
	ActionKey   string
}

var canonicalAtomicSpecs = []AtomicToolSpec{
	// Rotina: Agenda
	{AtomicName: "calendar_list_events", ToolsetName: domain.ToolsetCalendar, Operation: "list_events", Description: "Lista os compromissos e reuniões na agenda do usuário.", ActionKey: "cal:list"},
	{AtomicName: "calendar_create_event", ToolsetName: domain.ToolsetCalendar, Operation: "create_event", Description: "Cria um novo evento ou reunião na agenda do usuário.", ActionKey: "cal:create"},
	{AtomicName: "calendar_delete_event", ToolsetName: domain.ToolsetCalendar, Operation: "delete_event", Description: "Exclui um compromisso existente da agenda do usuário.", ActionKey: "cal:delete"},
	// Rotina: Tarefas e Pendências
	{AtomicName: "todo_list_todos", ToolsetName: domain.ToolsetTaskPending, Operation: "list_todos", Description: "Lista as tarefas e pendências ativas do usuário.", ActionKey: "todo:list"},
	{AtomicName: "todo_create_todo", ToolsetName: domain.ToolsetTaskPending, Operation: "create_todo", Description: "Cria uma nova tarefa ou pendência para o usuário.", ActionKey: "todo:create"},
	{AtomicName: "todo_complete_todo", ToolsetName: domain.ToolsetTaskPending, Operation: "complete_todo", Description: "Marca uma tarefa existente como concluída.", ActionKey: "todo:complete"},
	{AtomicName: "todo_delete_todo", ToolsetName: domain.ToolsetTaskPending, Operation: "delete_todo", Description: "Remove uma tarefa do usuário.", ActionKey: "todo:delete"},
	// Rotina: Booking e Reuniões
	{AtomicName: "booking_list_types", ToolsetName: domain.ToolsetMeetingBooking, Operation: "list_booking_types", Description: "Lista os links públicos de agendamento (Vito Booking) ativos do usuário.", ActionKey: "book:list"},
	{AtomicName: "booking_create_link", ToolsetName: domain.ToolsetMeetingBooking, Operation: "create_booking_link", Description: "Cria um novo link público de agendamento (Vito Booking).", ActionKey: "book:create"},
	// Comunicações: WhatsApp
	{AtomicName: "whatsapp_search_messages", ToolsetName: domain.ToolsetWhatsApp, Operation: "search_messages", Description: "Pesquisa mensagens no histórico do WhatsApp por termo ou contato.", ActionKey: "wa:waread"},
	{AtomicName: "whatsapp_recent_chats", ToolsetName: domain.ToolsetWhatsApp, Operation: "recent_chats", Description: "Lista as conversas recentes do WhatsApp do usuário.", ActionKey: "wa:waread"},
	{AtomicName: "whatsapp_send_message", ToolsetName: domain.ToolsetWhatsApp, Operation: "send_message", Description: "Envia uma mensagem de WhatsApp para um contato ou número.", ActionKey: "wa:wasend"},
	// Comunicações: Gmail
	{AtomicName: "gmail_search_emails", ToolsetName: domain.ToolsetGmail, Operation: "search_emails", Description: "Pesquisa e-mails, faturas e voos recentes na caixa de entrada do Gmail.", ActionKey: "gmail:mailr"},
	{AtomicName: "gmail_create_draft", ToolsetName: domain.ToolsetGmail, Operation: "create_draft", Description: "Cria um rascunho de e-mail no Gmail.", ActionKey: "gmail:draft"},
	{AtomicName: "gmail_send_email", ToolsetName: domain.ToolsetGmail, Operation: "send_email", Description: "Envia um e-mail pelo Gmail do usuário.", ActionKey: "gmail:mailsend"},
	// Pesquisa Web & Coletores Verticais
	{AtomicName: "web_search", ToolsetName: domain.ToolsetWebSearch, Operation: "search", Description: "Realiza busca factual em tempo real na web, notícias, cotações financeiras e preços de produtos.", ActionKey: "web:search"},
	{AtomicName: "web_read_page", ToolsetName: domain.ToolsetWebSearch, Operation: "read_page", Description: "Lê o conteúdo completo em Markdown de uma URL específica.", ActionKey: "web:read"},
	// Memória e Perfil
	{AtomicName: "memory_search", ToolsetName: domain.ToolsetMemoryProfile, Operation: "search_memories", Description: "Pesquisa fatos e preferências nas memórias de longo prazo do usuário.", ActionKey: "mem:read"},
	{AtomicName: "memory_get_profile", ToolsetName: domain.ToolsetMemoryProfile, Operation: "get_profile", Description: "Obtém o perfil permanente e preferências conhecidas do usuário.", ActionKey: "mem:read"},
	{AtomicName: "memory_update_profile", ToolsetName: domain.ToolsetMemoryProfile, Operation: "update_profile", Description: "Registra uma nova preferência ou fato de longo prazo sobre o usuário.", ActionKey: "mem:write"},
	// Bots e Vigílias
	{AtomicName: "bot_list_bots", ToolsetName: domain.ToolsetBots, Operation: "list_triggers", Description: "Lista os bots e vigílias proativas ativas do usuário.", ActionKey: "bot:list"},
	{AtomicName: "bot_create_bot", ToolsetName: domain.ToolsetBots, Operation: "create_trigger", Description: "Cria um novo bot ou vigília proativa para monitorar preços, notícias ou mudanças.", ActionKey: "bot:create"},
	{AtomicName: "bot_delete_bot", ToolsetName: domain.ToolsetBots, Operation: "delete_trigger", Description: "Exclui um bot ou vigília proativa existente.", ActionKey: "bot:delete"},
	{AtomicName: "bot_save_routine_memory", ToolsetName: domain.ToolsetBots, Operation: "save_routine_memory", Description: "Salva uma preferência ou instrução permanente na memória da rotina em contexto.", ActionKey: "bot:memory"},
	{AtomicName: "bot_update_routine", ToolsetName: domain.ToolsetBots, Operation: "update_routine", Description: "Atualiza objetivo, título, frequência, horário ou status (active/paused) de uma rotina existente.", ActionKey: "bot:update"},
	// Finanças (Plano 05)
	{AtomicName: "finance_get_summary", ToolsetName: domain.ToolsetFinance, Operation: "get_summary", Description: "Obtém o resumo financeiro Safe-to-Spend, faturas e despesas por categoria.", ActionKey: "fin:summary"},
	{AtomicName: "finance_get_accounts", ToolsetName: domain.ToolsetFinance, Operation: "get_accounts", Description: "Lista todas as contas bancárias, poupanças, investimentos e cartões conectados com saldos e IDs.", ActionKey: "fin:summary"},
	{AtomicName: "finance_list_transactions", ToolsetName: domain.ToolsetFinance, Operation: "list_transactions", Description: "Lista as transações financeiras recentes com filtros opcionais por conta, instituição, descrição ou categoria.", ActionKey: "fin:summary"},
	{AtomicName: "finance_get_budgets", ToolsetName: domain.ToolsetFinance, Operation: "get_budgets", Description: "Consulta os orçamentos por categoria e o progresso no mês.", ActionKey: "fin:summary"},
	{AtomicName: "finance_get_cards", ToolsetName: domain.ToolsetFinance, Operation: "get_cards", Description: "Lista os cartões de crédito conectados e suas faturas atuais.", ActionKey: "fin:summary"},
	{AtomicName: "finance_get_spending_by_category", ToolsetName: domain.ToolsetFinance, Operation: "get_spending_by_category", Description: "Agrega gastos por categoria no mês com comparação histórica.", ActionKey: "fin:analytics"},
	{AtomicName: "finance_detect_subscriptions", ToolsetName: domain.ToolsetFinance, Operation: "detect_subscriptions_and_recurring", Description: "Detecta assinaturas e cobranças recorrentes com alertas de reajuste.", ActionKey: "fin:analytics"},
	{AtomicName: "finance_simulate_savings_plan", ToolsetName: domain.ToolsetFinance, Operation: "simulate_savings_plan", Description: "Simula quanto poupar por mês e o impacto no Safe-to-Spend diário.", ActionKey: "fin:analytics"},
	{AtomicName: "finance_get_limits_status", ToolsetName: domain.ToolsetFinance, Operation: "get_spending_limits_status", Description: "Consulta o consumo atual e projeção dos limites de gasto configurados.", ActionKey: "fin:analytics"},
	{AtomicName: "finance_upsert_spending_limit", ToolsetName: domain.ToolsetFinance, Operation: "upsert_spending_limit", Description: "Cria ou ajusta um limite de gasto por cartão, categoria, assinaturas ou loja (exige confirmação).", ActionKey: "fin:write"},
}

// canonicalActionAliases mapeia action_keys curtas/canônicas do Plano 04 §3 para as specs atômicas do bridge.
var canonicalActionAliases = map[string]string{
	"free":      "cal:list",
	"gcal:free": "cal:list",
	"evt":       "cal:create",
	"gcal:evt":  "cal:create",
	"task":      "todo:create",
	"vito:task": "todo:create",
	"waread":    "wa:waread",
	"wasend":    "wa:wasend",
	"mailr":     "gmail:mailr",
	"draft":     "gmail:draft",
	"mailsend":  "gmail:mailsend",
	"search":    "web:search",
	"spend":     "fin:summary",
	"fin:spend": "fin:summary",
	"gdread":    "gws:read",
	"tgnotify":  "tg:notify",
	"tgsend":    "tg:send",
}

// ToolsetBridge converte os DomainToolsets do Vito em functiontool.New(...) fortemente tipadas do Google ADK,
// mantendo compatibilidade retroativa com nomes de macro-toolsets legados.
type ToolsetBridge struct {
	registry   *toolsets.ToolsetsRegistry
	atomicMap  map[string]AtomicToolSpec
	actionKeys map[string][]string
}

// NewToolsetBridge cria a ponte de ferramentas para o motor Google ADK.
func NewToolsetBridge(registry *toolsets.ToolsetsRegistry) *ToolsetBridge {
	b := &ToolsetBridge{
		registry:   registry,
		atomicMap:  make(map[string]AtomicToolSpec),
		actionKeys: make(map[string][]string),
	}
	for _, spec := range allAtomicSpecs() {
		b.atomicMap[spec.AtomicName] = spec
		b.actionKeys[spec.ActionKey] = append(b.actionKeys[spec.ActionKey], spec.AtomicName)
	}
	return b
}

func allAtomicSpecs() []AtomicToolSpec {
	out := make([]AtomicToolSpec, 0, len(canonicalAtomicSpecs)+len(plano14AtomicSpecs)+len(integrationsAtomicSpecs)+len(appSettingsAtomicSpecs))
	out = append(out, canonicalAtomicSpecs...)
	out = append(out, plano14AtomicSpecs...)
	out = append(out, integrationsAtomicSpecs...)
	out = append(out, appSettingsAtomicSpecs...)
	return out
}

// ResolveCall resolve o nome da ferramenta e argumentos (seja uma functiontool atômica como "calendar_create_event"
// ou uma macro-ferramenta legada como "calendar_manager" com envelope {"operation": "...", "params": {...}}).
func (b *ToolsetBridge) ResolveCall(toolName string, args map[string]any) (*ToolResolution, bool) {
	if b.registry == nil {
		return nil, false
	}

	// 1. Verifica se é uma functiontool atômica
	if spec, ok := b.atomicMap[toolName]; ok {
		ts, exists := b.registry.Get(spec.ToolsetName)
		if !exists {
			return nil, false
		}
		rawParams := extractCleanParams(args)
		return &ToolResolution{
			Toolset:   ts,
			Operation: spec.Operation,
			Params:    rawParams,
		}, true
	}

	// 2. Verifica se é uma macro-ferramenta legada (compatibilidade retroativa)
	ts, exists := b.registry.Get(domain.ToolsetName(toolName))
	if !exists {
		return nil, false
	}

	op := ""
	if opVal, ok := args["operation"].(string); ok && strings.TrimSpace(opVal) != "" {
		op = strings.TrimSpace(opVal)
	}
	if op == "" {
		op = "default"
	}

	rawParams := extractCleanParams(args)
	return &ToolResolution{
		Toolset:   ts,
		Operation: op,
		Params:    rawParams,
	}, true
}

func extractCleanParams(args map[string]any) json.RawMessage {
	if len(args) == 0 {
		return json.RawMessage(`{}`)
	}
	if nested, ok := args["params"]; ok && nested != nil {
		if b, err := json.Marshal(nested); err == nil && len(b) > 0 && string(b) != "null" {
			return b
		}
	}
	clean := make(map[string]any, len(args))
	for k, v := range args {
		if k == "operation" {
			continue
		}
		clean[k] = v
	}
	if b, err := json.Marshal(clean); err == nil {
		return b
	}
	return json.RawMessage(`{}`)
}

// BuildAtomicTools constrói as functiontool.New(...) atômicas para os toolsets registrados no registry.
func (b *ToolsetBridge) BuildAtomicTools() []tool.Tool {
	return b.buildToolsFiltered(nil)
}

// BuildDomainTools retorna as tools atômicas filtradas para um conjunto específico de DomainToolsets.
func (b *ToolsetBridge) BuildDomainTools(allowedToolsets ...domain.ToolsetName) []tool.Tool {
	filter := make(map[domain.ToolsetName]bool, len(allowedToolsets))
	for _, ts := range allowedToolsets {
		filter[ts] = true
	}
	return b.buildToolsFiltered(filter)
}

// FilterByActionKeys retorna apenas as functiontool.New(...) cujos ActionKeys pertençam à lista permitida (Plano 04 Bots).
func (b *ToolsetBridge) FilterByActionKeys(allowedActionKeys []string) []tool.Tool {
	if b.registry == nil || len(allowedActionKeys) == 0 {
		return nil
	}
	allowed := make(map[string]bool, len(allowedActionKeys)*2)
	for _, k := range allowedActionKeys {
		trimmed := strings.TrimSpace(k)
		if trimmed == "" {
			continue
		}
		allowed[trimmed] = true
		if mapped, ok := canonicalActionAliases[trimmed]; ok {
			allowed[mapped] = true
		}
	}
	var out []tool.Tool
	for _, spec := range allAtomicSpecs() {
		if !allowed[spec.ActionKey] {
			continue
		}
		ts, exists := b.registry.Get(spec.ToolsetName)
		if !exists {
			continue
		}
		if ft, err := b.newAtomicFunctionTool(spec, ts); err == nil && ft != nil {
			out = append(out, ft)
		}
	}
	return out
}

// ToolsForBotContext constrói o slice []tool.Tool filtrando exclusivamente pelas operações/toolsets/políticas
// permitidos no ToolExecutionContext do bot (Plano 04 §6 Fase 1 & AC-04).
func (b *ToolsetBridge) ToolsForBotContext(execCtx *domain.ToolExecutionContext) []tool.Tool {
	if b.registry == nil || execCtx == nil {
		return nil
	}
	allowedTS := make(map[domain.ToolsetName]bool, len(execCtx.AllowedToolsets))
	for _, ts := range execCtx.AllowedToolsets {
		allowedTS[ts] = true
	}
	allowedOps := make(map[domain.ToolsetName]map[string]bool, len(execCtx.AllowedOperations))
	for ts, ops := range execCtx.AllowedOperations {
		m := make(map[string]bool, len(ops))
		for _, op := range ops {
			m[op] = true
		}
		allowedOps[ts] = m
	}

	var out []tool.Tool
	for _, spec := range allAtomicSpecs() {
		if len(allowedTS) > 0 && !allowedTS[spec.ToolsetName] {
			continue
		}
		if len(allowedOps) > 0 {
			opsMap, ok := allowedOps[spec.ToolsetName]
			if !ok || !opsMap[spec.Operation] {
				continue
			}
		}
		if len(execCtx.ActionPolicies) > 0 {
			pol, hasPol := lookupActionPolicy(execCtx.ActionPolicies, spec.ActionKey)
			if hasPol && pol == domain.ActionPolicyOff {
				continue
			}
			if !hasPol && len(allowedTS) == 0 && len(allowedOps) == 0 {
				continue
			}
		}
		ts, exists := b.registry.Get(spec.ToolsetName)
		if !exists {
			continue
		}
		if ft, err := b.newAtomicFunctionTool(spec, ts); err == nil && ft != nil {
			out = append(out, ft)
		}
	}
	return out
}

func lookupActionPolicy(policies map[string]domain.ActionPolicy, bridgeActionKey string) (domain.ActionPolicy, bool) {
	if p, ok := policies[bridgeActionKey]; ok {
		return p, true
	}
	for alias, target := range canonicalActionAliases {
		if target == bridgeActionKey {
			if p, ok := policies[alias]; ok {
				return p, true
			}
		}
	}
	return "", false
}

// SpecForTool retorna a especificação atômica associada ao nome da tool.
func (b *ToolsetBridge) SpecForTool(toolName string) (AtomicToolSpec, bool) {
	spec, ok := b.atomicMap[toolName]
	return spec, ok
}

// BuildAllRegisteredTools retorna todas as functiontool.New(...) atômicas tipadas registradas no bridge.
func (b *ToolsetBridge) BuildAllRegisteredTools() []tool.Tool {
	return b.BuildAtomicTools()
}

func (b *ToolsetBridge) buildToolsFiltered(allowed map[domain.ToolsetName]bool) []tool.Tool {
	if b.registry == nil {
		return nil
	}
	var out []tool.Tool
	for _, spec := range allAtomicSpecs() {
		if allowed != nil && !allowed[spec.ToolsetName] {
			continue
		}
		ts, exists := b.registry.Get(spec.ToolsetName)
		if !exists {
			continue
		}
		ft, err := b.newAtomicFunctionTool(spec, ts)
		if err == nil && ft != nil {
			out = append(out, ft)
		}
	}
	return out
}

func (b *ToolsetBridge) newAtomicFunctionTool(spec AtomicToolSpec, ts domain.DomainToolset) (tool.Tool, error) {
	return b.buildTypedAtomicFunctionTool(spec, ts)
}

func (b *ToolsetBridge) executeResolved(ctx agent.Context, ts domain.DomainToolset, operation string, rawParams json.RawMessage) (map[string]any, error) {
	if len(rawParams) > 0 {
		var parsedArgs map[string]any
		if json.Unmarshal(rawParams, &parsedArgs) == nil && parsedArgs != nil {
			if valRes := ValidateToolArgs(operation, parsedArgs); !valRes.Valid {
				return BuildToolRepairResponse(operation, valRes, 1), nil
			}
		}
	}
	execCtx := buildToolExecutionContextFromAgent(ctx)
	res, err := ts.Execute(ctx, execCtx, operation, rawParams)
	if err != nil {
		log.Printf("⚠️ [ToolsetBridge] falha ao executar %s.%s: %v", ts.Name(), operation, err)
		return map[string]any{
			"status":          "ERROR",
			"summary_for_llm": fmt.Sprintf("Falha ao executar %s (%s): %v", ts.Name(), operation, err),
			"error":           err.Error(),
		}, nil
	}
	if res == nil {
		return map[string]any{
			"status":          "COMPLETED",
			"summary_for_llm": "Operação concluída.",
		}, nil
	}
	if len(res.Cards) > 0 {
		if col := turnCollectorFromAgentContext(ctx); col != nil {
			col.Mu.Lock()
			col.AddCards(res.Cards)
			col.Mu.Unlock()
		}
	}
	return encodeToolExecutionResultMap(res, string(ts.Name()), operation), nil
}

func buildToolExecutionContextFromAgent(ctx agent.Context) *domain.ToolExecutionContext {
	meta := TurnExecutionMetaFromContext(ctx)
	execCtx := &domain.ToolExecutionContext{
		UserID:   ctx.UserID(),
		ThreadID: ctx.SessionID(),
	}
	if meta != nil {
		if execCtx.UserID == "" {
			execCtx.UserID = meta.UserID
		}
		if execCtx.ThreadID == "" {
			execCtx.ThreadID = meta.ThreadID
		}
		execCtx.TurnID = meta.TurnID
		execCtx.BotID = meta.BotID
		execCtx.ActionPolicies = meta.BotActionPolicies
		execCtx.Channel = meta.Channel
		execCtx.FocusMode = meta.FocusMode
		execCtx.UserLocation = meta.UserLocation
	}
	if st := ctx.ReadonlyState(); st != nil {
		if tainted, err := st.Get("tainted_by_untrusted_input"); err == nil {
			if tb, ok := tainted.(bool); ok {
				execCtx.TaintedByUntrustedInput = tb
			}
		}
		if aut, err := st.Get("autonomy_level"); err == nil {
			if as, ok := aut.(string); ok {
				execCtx.AutonomyLevel = as
			}
		}
		if bid, err := st.Get("bot_id"); err == nil {
			if bs, ok := bid.(string); ok && bs != "" {
				execCtx.BotID = bs
			}
		}
		if pols, err := st.Get("bot_action_policies"); err == nil {
			if pm, ok := pols.(map[string]domain.ActionPolicy); ok && len(pm) > 0 {
				execCtx.ActionPolicies = pm
			}
		}
		if wps, err := st.Get("whatsapp_private_scope"); err == nil {
			if wb, ok := wps.(bool); ok {
				execCtx.WhatsAppPrivateScope = wb
			}
		}
	}
	return execCtx
}

func encodeToolExecutionResultMap(res *domain.ToolExecutionResult, toolsetName, operation string) map[string]any {
	out := map[string]any{
		"status":                   res.Status,
		"summary_for_llm":          res.SummaryForLLM,
		"result":                   res.SummaryForLLM,
		"toolset_name":             toolsetName,
		"operation":                operation,
		"marks_context_as_tainted": res.MarksContextAsTainted,
		"taint_source_label":       res.TaintSourceLabel,
	}
	if res.RequiresConfirmation {
		out["requires_confirmation"] = true
	}
	if res.PendingConfirmationID != "" {
		out["pending_confirmation_id"] = res.PendingConfirmationID
	}
	if res.InputSchemaJSON != "" {
		out["input_schema_json"] = res.InputSchemaJSON
	}
	if len(res.Cards) > 0 {
		out["cards"] = res.Cards
	}
	if len(res.Sources) > 0 {
		out["sources"] = res.Sources
	}
	if res.Data != nil {
		out["_entity_data"] = res.Data
	}
	if operation != "" {
		out["_action_performed"] = operation
	}
	return out
}
