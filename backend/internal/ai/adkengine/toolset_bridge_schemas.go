package adkengine

import (
	"encoding/json"

	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/tool"
	"google.golang.org/adk/v2/tool/functiontool"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// --- Schemas tipados para Calendar ---

type CalendarListEventsArgs struct {
	StartTime string `json:"start_time,omitempty" jsonschema:"Data/hora inicial opcional (ISO 8601 ou YYYY-MM-DD)."`
	EndTime   string `json:"end_time,omitempty" jsonschema:"Data/hora final opcional (ISO 8601 ou YYYY-MM-DD)."`
}

type CalendarCreateEventArgs struct {
	Title       string   `json:"title" jsonschema:"Título do compromisso ou reunião."`
	Description string   `json:"description,omitempty" jsonschema:"Descrição ou pauta opcional do evento."`
	Location    string   `json:"location,omitempty" jsonschema:"Local físico ou URL da reunião (ex.: link do Google Meet)."`
	StartTime   string   `json:"start_time" jsonschema:"Data e hora de início (ISO 8601 com fuso horário, ex.: 2026-11-24T15:00:00-03:00)."`
	EndTime     string   `json:"end_time,omitempty" jsonschema:"Data e hora de término opcional (ISO 8601)."`
	CreateMeet  bool     `json:"create_meet,omitempty" jsonschema:"Solicita geração de sala do Google Meet quando suportado."`
	Attendees   []string `json:"attendees,omitempty" jsonschema:"Lista opcional de e-mails dos participantes."`
}

type CalendarDeleteEventArgs struct {
	EventID string `json:"event_id" jsonschema:"Identificador único do evento a ser removido."`
}

// --- Schemas tipados para Tarefas & Pendências ---

type TodoListArgs struct {
	Category string `json:"category,omitempty" jsonschema:"Categoria opcional para filtrar tarefas."`
}

type TodoCreateArgs struct {
	Title       string `json:"title" jsonschema:"Título claro da tarefa ou pendência."`
	Description string `json:"description,omitempty" jsonschema:"Detalhes adicionais da tarefa."`
	Category    string `json:"category,omitempty" jsonschema:"Categoria da tarefa (ex.: geral, trabalho, casa)."`
	Priority    string `json:"priority,omitempty" jsonschema:"Prioridade opcional da tarefa (low, medium, high)."`
	DueDate     string `json:"due_date,omitempty" jsonschema:"Prazo opcional em ISO 8601 ou YYYY-MM-DD."`
}

type TodoIDArgs struct {
	TodoID string `json:"todo_id" jsonschema:"Identificador único da tarefa."`
}

// --- Schemas tipados para Booking ---

type BookingListTypesArgs struct{}

type BookingCreateLinkArgs struct {
	Title           string `json:"title" jsonschema:"Título público do tipo de agendamento."`
	DurationMinutes int    `json:"duration_minutes,omitempty" jsonschema:"Duração em minutos (padrão 30)."`
}

// --- Schemas tipados para WhatsApp ---

type WhatsAppSearchArgs struct {
	Query string `json:"query" jsonschema:"Termo, assunto ou nome do contato para buscar no histórico do WhatsApp."`
}

type WhatsAppRecentChatsArgs struct {
	Query string `json:"query,omitempty" jsonschema:"Filtro opcional por nome de contato ou grupo."`
}

type WhatsAppSendMessageArgs struct {
	Recipient string `json:"recipient" jsonschema:"Nome do contato, número em E.164 ou JID do destinatário."`
	Message   string `json:"message" jsonschema:"Conteúdo exato da mensagem a ser enviada."`
}

// --- Schemas tipados para Gmail ---

type GmailSearchEmailsArgs struct {
	Query string `json:"query" jsonschema:"Consulta de busca no Gmail (remetente, assunto ou palavra-chave)."`
}

type GmailSendOrDraftArgs struct {
	To      string `json:"to" jsonschema:"Endereço de e-mail do destinatário."`
	Subject string `json:"subject" jsonschema:"Assunto do e-mail."`
	Body    string `json:"body" jsonschema:"Corpo completo do e-mail."`
}

// --- Schemas tipados para Pesquisa Web ---

type WebSearchArgs struct {
	Query    string `json:"query" jsonschema:"Termos de pesquisa factual na web."`
	Category string `json:"category,omitempty" jsonschema:"Categoria opcional (general, news, finance)."`
}

type WebReadPageArgs struct {
	URL string `json:"url" jsonschema:"URL completa da página web a ser lida."`
}

// --- Schemas tipados para Memória e Perfil ---

type MemorySearchArgs struct {
	Query string `json:"query" jsonschema:"Tema ou palavra-chave para buscar nas memórias de longo prazo."`
}

type MemoryGetProfileArgs struct{}

type MemoryUpdateProfileArgs struct {
	Preferences string `json:"preferences" jsonschema:"Fato permanente ou preferência explícita do usuário a salvar."`
}

// --- Schemas tipados para Bots / Gatilhos ---

type BotListArgs struct{}

type BotCreateArgs struct {
	Title            string   `json:"title" jsonschema:"Nome curto do bot proativo."`
	Goal             string   `json:"goal" jsonschema:"Objetivo ou instrução de monitoramento do bot."`
	TemplateKey      string   `json:"template_key,omitempty" jsonschema:"Chave opcional de template pronto do catálogo."`
	SuggestedSkill   string   `json:"suggested_skill,omitempty" jsonschema:"Habilidade sugerida para o bot."`
	Actions          []string `json:"actions,omitempty" jsonschema:"Lista de action_keys permitidas para o bot."`
	Archetype        string   `json:"archetype,omitempty" jsonschema:"Arquétipo: habit, monitor ou agent_routine."`
	ScheduleMode     string   `json:"schedule_mode,omitempty" jsonschema:"Modo de agendamento: daily, interval, cron ou event."`
	ScheduledTime    string   `json:"scheduled_time,omitempty" jsonschema:"Horário no formato HH:MM (ex.: 08:30)."`
	IntervalMinutes  int      `json:"interval_minutes,omitempty" jsonschema:"Intervalo em minutos quando schedule_mode=interval."`
	CronExpr         string   `json:"cron_expr,omitempty" jsonschema:"Expressão cron opcional quando schedule_mode=cron."`
	EventSource      string   `json:"event_source,omitempty" jsonschema:"Fonte de evento: whatsapp, pluggy, composio, calendar ou telegram."`
	ActiveHoursStart string   `json:"active_hours_start,omitempty" jsonschema:"Início da janela ativa (ex.: 08:00)."`
	ActiveHoursEnd   string   `json:"active_hours_end,omitempty" jsonschema:"Fim da janela ativa (ex.: 22:00)."`
	ActiveDays       string   `json:"active_days,omitempty" jsonschema:"Dias ativos: daily, weekdays, weekends ou CSV."`
	ConditionType    string   `json:"condition_type,omitempty" jsonschema:"Condição: always, price_below, price_above, change_detected ou event_match."`
	TargetValue      string   `json:"target_value,omitempty" jsonschema:"Valor alvo opcional da condição."`
	TargetURL        string   `json:"target_url,omitempty" jsonschema:"URL alvo opcional da condição."`
	BoundToolkits    []string `json:"bound_toolkits,omitempty" jsonschema:"Toolkits externos vinculados (ex.: gmail, github, pluggy)."`
	DeliveryChannel  string   `json:"delivery_channel,omitempty" jsonschema:"Canal de entrega: app, whatsapp, telegram ou feed."`
	OnlyOnChange     *bool    `json:"only_on_change,omitempty" jsonschema:"Se true, só notifica quando houver novidade."`
	HabitTarget      int      `json:"habit_target,omitempty" jsonschema:"Meta numérica diária quando archetype=habit."`
}

type BotDeleteArgs struct {
	BotID     string `json:"bot_id,omitempty" jsonschema:"ID do bot a remover."`
	TriggerID string `json:"trigger_id,omitempty" jsonschema:"ID alternativo do gatilho/bot a remover."`
}

type BotSaveRoutineMemoryArgs struct {
	BotID   string `json:"bot_id,omitempty" jsonschema:"ID opcional da rotina (usa a rotina selecionada no contexto quando omitido)."`
	Content string `json:"content" jsonschema:"Preferência ou instrução permanente para lembrar nesta rotina."`
}

type BotUpdateRoutineArgs struct {
	BotID     string `json:"bot_id,omitempty" jsonschema:"ID opcional da rotina (usa a rotina selecionada no contexto quando omitido)."`
	Title     string `json:"title,omitempty" jsonschema:"Novo nome opcional da rotina."`
	Goal      string `json:"goal,omitempty" jsonschema:"Novo objetivo ou instrução principal da rotina."`
	Frequency string `json:"frequency,omitempty" jsonschema:"Nova frequência opcional (hourly, daily_morning, weekly, etc.)."`
	Schedule  string `json:"schedule,omitempty" jsonschema:"Novo horário opcional no formato HH:MM."`
	Status    string `json:"status,omitempty" jsonschema:"Novo status opcional: active ou paused."`
}

// --- Schemas tipados para Finanças ---

type FinanceSummaryArgs struct {
	Period   string `json:"period,omitempty" jsonschema:"Período opcional (ex.: month, week, safe_to_spend)."`
	Category string `json:"category,omitempty" jsonschema:"Categoria opcional de gasto para filtrar o resumo."`
}

type FinanceTransactionsArgs struct {
	Query     string `json:"query,omitempty" jsonschema:"Filtro opcional por estabelecimento, descrição ou nome da conta/instituição."`
	AccountID string `json:"account_id,omitempty" jsonschema:"ID opcional da conta para filtrar movimentações."`
	Category  string `json:"category,omitempty" jsonschema:"Categoria opcional de gasto."`
	Limit     int    `json:"limit,omitempty" jsonschema:"Quantidade máxima de transações (padrão 15)."`
}

type FinanceSimulateSavingsArgs struct {
	TargetAmount float64 `json:"target_amount" jsonschema:"Valor alvo em reais que o usuário deseja juntar."`
	Months       int     `json:"months,omitempty" jsonschema:"Prazo em meses para atingir a meta (padrão 6)."`
}

type FinanceLimitsStatusArgs struct {
	ScopeType string `json:"scope_type,omitempty" jsonschema:"Escopo opcional (CARD, CATEGORY, SUBSCRIPTIONS, MERCHANT, GLOBAL_MONTHLY)."`
}

type FinanceUpsertLimitArgs struct {
	ScopeType       string  `json:"scope_type" jsonschema:"Escopo do limite: CARD, CATEGORY, SUBSCRIPTIONS, MERCHANT ou GLOBAL_MONTHLY."`
	Title           string  `json:"title" jsonschema:"Nome descritivo do limite (ex.: Cartão Nubank, Delivery)."`
	TargetAmount    float64 `json:"target_amount" jsonschema:"Valor teto do limite em reais."`
	Category        string  `json:"category,omitempty" jsonschema:"Categoria filtrada quando scope_type=CATEGORY."`
	AccountID       string  `json:"account_id,omitempty" jsonschema:"ID do cartão quando scope_type=CARD."`
	MerchantPattern string  `json:"merchant_pattern,omitempty" jsonschema:"Nome do estabelecimento quando scope_type=MERCHANT ou SUBSCRIPTIONS."`
	PeriodType      string  `json:"period_type,omitempty" jsonschema:"Período: MONTHLY, BILLING_CYCLE, WEEKLY ou DAILY."`
	AlertThreshold  int     `json:"alert_threshold,omitempty" jsonschema:"Percentual inicial de alerta (padrão 80)."`
}

func newTypedAtomicTool[T any](b *ToolsetBridge, spec AtomicToolSpec, ts domain.DomainToolset) (tool.Tool, error) {
	return functiontool.New(functiontool.Config{
		Name:        spec.AtomicName,
		Description: spec.Description,
	}, func(ctx agent.Context, args T) (map[string]any, error) {
		raw, err := json.Marshal(args)
		if err != nil || len(raw) == 0 || string(raw) == "null" {
			raw = json.RawMessage(`{}`)
		}
		return b.executeResolved(ctx, ts, spec.Operation, raw)
	})
}

func (b *ToolsetBridge) buildTypedAtomicFunctionTool(spec AtomicToolSpec, ts domain.DomainToolset) (tool.Tool, error) {
	if ft, handled, err := b.buildPlano14TypedTool(spec, ts); handled {
		return ft, err
	}
	if ft, handled, err := b.buildAppSettingsTypedTool(spec, ts); handled {
		return ft, err
	}
	if ft, handled, err := b.buildIntegrationsTypedTool(spec, ts); handled {
		return ft, err
	}
	switch spec.AtomicName {
	case "calendar_list_events":
		return newTypedAtomicTool[CalendarListEventsArgs](b, spec, ts)
	case "calendar_create_event":
		return newTypedAtomicTool[CalendarCreateEventArgs](b, spec, ts)
	case "calendar_delete_event":
		return newTypedAtomicTool[CalendarDeleteEventArgs](b, spec, ts)
	case "todo_list_todos":
		return newTypedAtomicTool[TodoListArgs](b, spec, ts)
	case "todo_create_todo":
		return newTypedAtomicTool[TodoCreateArgs](b, spec, ts)
	case "todo_complete_todo", "todo_delete_todo":
		return newTypedAtomicTool[TodoIDArgs](b, spec, ts)
	case "booking_list_types":
		return newTypedAtomicTool[BookingListTypesArgs](b, spec, ts)
	case "booking_create_link":
		return newTypedAtomicTool[BookingCreateLinkArgs](b, spec, ts)
	case "whatsapp_search_messages":
		return newTypedAtomicTool[WhatsAppSearchArgs](b, spec, ts)
	case "whatsapp_recent_chats":
		return newTypedAtomicTool[WhatsAppRecentChatsArgs](b, spec, ts)
	case "whatsapp_send_message":
		return newTypedAtomicTool[WhatsAppSendMessageArgs](b, spec, ts)
	case "gmail_search_emails":
		return newTypedAtomicTool[GmailSearchEmailsArgs](b, spec, ts)
	case "gmail_create_draft", "gmail_send_email":
		return newTypedAtomicTool[GmailSendOrDraftArgs](b, spec, ts)
	case "web_search":
		return newTypedAtomicTool[WebSearchArgs](b, spec, ts)
	case "web_read_page":
		return newTypedAtomicTool[WebReadPageArgs](b, spec, ts)
	case "memory_search":
		return newTypedAtomicTool[MemorySearchArgs](b, spec, ts)
	case "memory_get_profile":
		return newTypedAtomicTool[MemoryGetProfileArgs](b, spec, ts)
	case "memory_update_profile":
		return newTypedAtomicTool[MemoryUpdateProfileArgs](b, spec, ts)
	case "bot_list_bots":
		return newTypedAtomicTool[BotListArgs](b, spec, ts)
	case "bot_create_bot":
		return newTypedAtomicTool[BotCreateArgs](b, spec, ts)
	case "bot_delete_bot":
		return newTypedAtomicTool[BotDeleteArgs](b, spec, ts)
	case "bot_save_routine_memory":
		return newTypedAtomicTool[BotSaveRoutineMemoryArgs](b, spec, ts)
	case "bot_update_routine":
		return newTypedAtomicTool[BotUpdateRoutineArgs](b, spec, ts)
	case "finance_get_summary", "finance_get_accounts", "finance_get_budgets", "finance_get_cards", "finance_get_spending_by_category", "finance_detect_subscriptions":
		return newTypedAtomicTool[FinanceSummaryArgs](b, spec, ts)
	case "finance_list_transactions":
		return newTypedAtomicTool[FinanceTransactionsArgs](b, spec, ts)
	case "finance_simulate_savings_plan":
		return newTypedAtomicTool[FinanceSimulateSavingsArgs](b, spec, ts)
	case "finance_get_limits_status":
		return newTypedAtomicTool[FinanceLimitsStatusArgs](b, spec, ts)
	case "finance_upsert_spending_limit":
		return newTypedAtomicTool[FinanceUpsertLimitArgs](b, spec, ts)
	default:
		return newTypedAtomicTool[map[string]any](b, spec, ts)
	}
}
