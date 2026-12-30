package domain

import (
	"errors"
	"strings"
	"time"
)

const MaxBotSkills = 6

var (
	ErrBotNotFound              = errors.New("bot não encontrado")
	ErrUnknownAction            = errors.New("ação desconhecida no catálogo")
	ErrAlwaysAskPolicyViolation = errors.New("ação sensível sempre exige aprovação e não pode ser automática")
	ErrInvalidActionPolicy      = errors.New("política de ação inválida")
	ErrMaxSkillsExceeded        = errors.New("limite máximo de habilidades por bot atingido")
	ErrSkillNotFound            = errors.New("habilidade não encontrada")
)

// ActionPolicy define o nível de autonomia de uma ação do bot.
type ActionPolicy string

const (
	ActionPolicyAuto ActionPolicy = "auto"
	ActionPolicyAsk  ActionPolicy = "ask"
	ActionPolicyOff  ActionPolicy = "off"
)

// IsValid informa se a política pertence ao conjunto permitido.
func (p ActionPolicy) IsValid() bool {
	return p == ActionPolicyAuto || p == ActionPolicyAsk || p == ActionPolicyOff
}

// AlwaysAskActions reúne ações irreversíveis ou externas que nunca podem virar auto.
var AlwaysAskActions = map[string]bool{
	"wasend": true,
	"tgsend": true,
}

// IsAlwaysAskAction retorna true se a ação pertence ao conjunto ALWAYS.
func IsAlwaysAskAction(actionKey string) bool {
	return AlwaysAskActions[actionKey]
}

// ActionSpec descreve uma ação do catálogo (§3 do Plano 04).
type ActionSpec struct {
	AppKey        string       `json:"app_key"`
	ActionKey     string       `json:"action_key"`
	Label         string       `json:"label"`
	Toolset       string       `json:"toolset,omitempty"`
	Operations    []string     `json:"operations,omitempty"`
	IsWrite       bool         `json:"is_write"`
	AlwaysAsk     bool         `json:"always_ask"`
	DefaultPolicy ActionPolicy `json:"default_policy"`
}

// ActionCatalog define todas as ações oficiais suportadas pelos bots (§3).
var ActionCatalog = map[string]ActionSpec{
	"notify": {AppKey: "vito", ActionKey: "notify", Label: "Avisar você", DefaultPolicy: ActionPolicyAuto},
	"task":   {AppKey: "vito", ActionKey: "task", Label: "Criar tarefa", Toolset: "task_and_pending_manager", Operations: []string{"create_todo"}, IsWrite: true, DefaultPolicy: ActionPolicyAsk},
	"search": {AppKey: "web", ActionKey: "search", Label: "Pesquisar fontes", Toolset: "web_and_vertical_search", Operations: []string{"search", "read_page"}, DefaultPolicy: ActionPolicyAuto},
	"spend":         {AppKey: "fin", ActionKey: "spend", Label: "Ler gastos e orçamentos", Toolset: "finance_manager", Operations: []string{"get_summary", "list_transactions", "list_budgets", "get_accounts", "get_cards", "get_spending_by_category", "detect_subscriptions_and_recurring", "get_spending_limits_status"}, DefaultPolicy: ActionPolicyAuto},
	"fin_analytics": {AppKey: "fin", ActionKey: "fin_analytics", Label: "Análise financeira avançada", Toolset: "finance_manager", Operations: []string{"get_spending_by_category", "detect_subscriptions_and_recurring", "simulate_savings_plan", "get_spending_limits_status"}, DefaultPolicy: ActionPolicyAuto},
	"fin_write":     {AppKey: "fin", ActionKey: "fin_write", Label: "Ajustar limites financeiros", Toolset: "finance_manager", Operations: []string{"upsert_spending_limit"}, IsWrite: true, DefaultPolicy: ActionPolicyAsk},
	"free":          {AppKey: "gcal", ActionKey: "free", Label: "Ver horários livres", Toolset: "calendar_manager", Operations: []string{"list_events", "check_conflicts"}, DefaultPolicy: ActionPolicyAuto},
	"evt":           {AppKey: "gcal", ActionKey: "evt", Label: "Criar evento", Toolset: "calendar_manager", Operations: []string{"create_event"}, IsWrite: true, DefaultPolicy: ActionPolicyAsk},
	"mailr":         {AppKey: "gmail", ActionKey: "mailr", Label: "Ler e-mails", Toolset: "gmail_assistant", Operations: []string{"search_emails", "scan_emails"}, DefaultPolicy: ActionPolicyAuto},
	"draft":         {AppKey: "gmail", ActionKey: "draft", Label: "Rascunhar resposta", Toolset: "gmail_assistant", Operations: []string{"create_draft"}, DefaultPolicy: ActionPolicyAuto},
	"waread":        {AppKey: "wa", ActionKey: "waread", Label: "Ler conversas e mensagens", Toolset: "whatsapp_assistant", Operations: []string{"search_messages", "recent_chats"}, DefaultPolicy: ActionPolicyAuto},
	"wasend":        {AppKey: "wa", ActionKey: "wasend", Label: "Enviar mensagem", Toolset: "whatsapp_assistant", Operations: []string{"send_message"}, IsWrite: true, AlwaysAsk: true, DefaultPolicy: ActionPolicyAsk},
	"tgnotify":      {AppKey: "telegram", ActionKey: "tgnotify", Label: "Notificar no Telegram", Toolset: "telegram_bot", Operations: []string{"send_owner_briefing"}, DefaultPolicy: ActionPolicyAuto},
	"tgsend":        {AppKey: "telegram", ActionKey: "tgsend", Label: "Enviar mensagem no Telegram", Toolset: "telegram_bot", Operations: []string{"send_message"}, IsWrite: true, AlwaysAsk: true, DefaultPolicy: ActionPolicyAsk},
	"omail":         {AppKey: "outlook", ActionKey: "omail", Label: "Ler e-mails do Outlook", Toolset: "outlook_assistant", Operations: []string{"search_emails"}, DefaultPolicy: ActionPolicyAuto},
	"oevt":          {AppKey: "outlook", ActionKey: "oevt", Label: "Criar evento no Outlook", Toolset: "outlook_assistant", Operations: []string{"create_event"}, IsWrite: true, DefaultPolicy: ActionPolicyAsk},
	"route":         {AppKey: "maps", ActionKey: "route", Label: "Calcular rota e tempo", Toolset: "maps_commute", Operations: []string{"check_route"}, DefaultPolicy: ActionPolicyAuto},
	"leave":         {AppKey: "maps", ActionKey: "leave", Label: "Avisar a hora de sair", Toolset: "maps_commute", Operations: []string{"leave_alert"}, DefaultPolicy: ActionPolicyAuto},
	"tcard":         {AppKey: "trello", ActionKey: "tcard", Label: "Criar cartão", Toolset: "trello_board", Operations: []string{"create_card"}, IsWrite: true, DefaultPolicy: ActionPolicyAsk},
	"tmove":         {AppKey: "trello", ActionKey: "tmove", Label: "Mover cartão", Toolset: "trello_board", Operations: []string{"move_card"}, IsWrite: true, DefaultPolicy: ActionPolicyAsk},
	"browser_read":  {AppKey: "web", ActionKey: "browser_read", Label: "Navegar e ler páginas", Toolset: "browser_automation", Operations: []string{"open", "inspect", "extract", "close"}, DefaultPolicy: ActionPolicyAuto},
	"deep_research": {AppKey: "web", ActionKey: "deep_research", Label: "Pesquisa profunda", Toolset: "web_and_vertical_search", Operations: []string{"deep_research"}, DefaultPolicy: ActionPolicyAuto},
	"sandbox_eval":  {AppKey: "vito", ActionKey: "sandbox_eval", Label: "Cálculos e tabelas", Toolset: "code_sandbox", Operations: []string{"eval_expression", "analyze_csv", "format_table"}, DefaultPolicy: ActionPolicyAuto},
	"hub_read":      {AppKey: "hub", ActionKey: "hub_read", Label: "Descobrir apps conectados", Toolset: "connected_apps_hub", Operations: []string{"discover_actions", "describe_action"}, DefaultPolicy: ActionPolicyAuto},
	"hub_write":     {AppKey: "hub", ActionKey: "hub_write", Label: "Executar ações em apps conectados", Toolset: "connected_apps_hub", Operations: []string{"invoke_actions"}, IsWrite: true, DefaultPolicy: ActionPolicyAsk},
}

// ValidateActionPolicy valida existência da ação e bloqueia auto em ações ALWAYS.
func ValidateActionPolicy(actionKey string, policy ActionPolicy) error {
	if strings.HasPrefix(actionKey, "hub:") && len(strings.TrimSpace(strings.TrimPrefix(actionKey, "hub:"))) > 0 {
		if !policy.IsValid() {
			return ErrInvalidActionPolicy
		}
		if (strings.HasSuffix(actionKey, ":write") || IsAlwaysAskAction(actionKey)) && policy == ActionPolicyAuto {
			return ErrAlwaysAskPolicyViolation
		}
		return nil
	}
	spec, ok := ActionCatalog[actionKey]
	if !ok {
		return ErrUnknownAction
	}
	if !policy.IsValid() {
		return ErrInvalidActionPolicy
	}
	if (spec.AlwaysAsk || IsAlwaysAskAction(actionKey)) && policy == ActionPolicyAuto {
		return ErrAlwaysAskPolicyViolation
	}
	return nil
}

// Bot representa um agente especializado persistido sobre triggers + tabelas bot_*.
type Bot struct {
	ID                  string           `json:"id"`
	UserID              string           `json:"user_id"`
	Title               string           `json:"title"`
	Goal                string           `json:"goal"`
	Rules               []string         `json:"rules"`
	Category            string           `json:"category"`
	Icon                string           `json:"icon"`
	Color               string           `json:"color"`
	SkinJSON            string           `json:"skin_json"`
	TemplateKey         string           `json:"template_key,omitempty"`
	Query               string           `json:"query,omitempty"`
	ConditionType       string           `json:"condition_type,omitempty"`
	TargetValue         string           `json:"target_value,omitempty"`
	CurrentValue        string           `json:"current_value,omitempty"`
	Status              TriggerStatus    `json:"status"`
	Frequency           TriggerFrequency `json:"frequency"`
	ScheduledTime       string           `json:"scheduled_time,omitempty"`
	DaysOfWeek          string           `json:"days_of_week,omitempty"`
	QuietOnlyOnChange   bool             `json:"quiet_only_on_change"`
	ThreadID            string           `json:"thread_id,omitempty"`
	ConsecutiveFailures int              `json:"consecutive_failures"`
	ModelPref           string           `json:"model_pref,omitempty"`
	EffortPref          string           `json:"effort_pref,omitempty"`
	LastRunStatus       string           `json:"last_run_status,omitempty"`
	LastError           string           `json:"last_error,omitempty"`
	LastCheckedAt       *time.Time       `json:"last_checked_at,omitempty"`
	NextCheckAt         *time.Time       `json:"next_check_at,omitempty"`
	CreatedAt           time.Time        `json:"created_at"`
	UpdatedAt           time.Time        `json:"updated_at"`
	Actions             []BotAction      `json:"actions,omitempty"`
	Skills              []BotSkill       `json:"skills,omitempty"`
	Memories            []BotMemory      `json:"memories,omitempty"`
}

// BotAction representa uma permissão de ação configurada para um bot.
type BotAction struct {
	ID         string       `json:"id"`
	BotID      string       `json:"bot_id"`
	UserID     string       `json:"user_id"`
	ActionKey  string       `json:"action_key"`
	Policy     ActionPolicy `json:"policy"`
	ConfigJSON string       `json:"config_json,omitempty"`
	CreatedAt  time.Time    `json:"created_at"`
	UpdatedAt  time.Time    `json:"updated_at"`
}

// BotSkill representa um pacote de habilidade versionado anexado a um bot.
type BotSkill struct {
	ID        string    `json:"id"`
	BotID     string    `json:"bot_id"`
	UserID    string    `json:"user_id"`
	SkillKey  string    `json:"skill_key"`
	Version   int       `json:"version"`
	CreatedAt time.Time `json:"created_at"`
}

// BotMemory representa uma memória isolada pertencente a um bot.
type BotMemory struct {
	ID        string    `json:"id"`
	BotID     string    `json:"bot_id"`
	UserID    string    `json:"user_id"`
	Content   string    `json:"content"`
	Source    string    `json:"source"`
	IsActive  bool      `json:"is_active"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// BotPriceOffer representa uma oferta encontrada em monitoramentos de preço.
type BotPriceOffer struct {
	Store       string  `json:"store"`
	Price       float64 `json:"price,omitempty"`
	Display     string  `json:"display"`
	Installment string  `json:"installment,omitempty"`
	URL         string  `json:"url,omitempty"`
}

// BotPricePoint representa um ponto histórico de preço em execuções anteriores.
type BotPricePoint struct {
	Label string  `json:"label"`
	Value float64 `json:"value"`
	At    string  `json:"at,omitempty"`
}

// BotPriceResult reúne o resumo comparativo e histórico de um monitoramento de preços.
type BotPriceResult struct {
	ItemName      string          `json:"item_name,omitempty"`
	Currency      string          `json:"currency,omitempty"`
	BestPrice     float64         `json:"best_price,omitempty"`
	BestDisplay   string          `json:"best_display,omitempty"`
	TargetPrice   float64         `json:"target_price,omitempty"`
	TargetDisplay string          `json:"target_display,omitempty"`
	DeltaPercent  float64         `json:"delta_percent,omitempty"`
	BestStore     string          `json:"best_store,omitempty"`
	Offers        []BotPriceOffer `json:"offers,omitempty"`
	History       []BotPricePoint `json:"history,omitempty"`
}

// BotNewsItem representa uma notícia ou item de resumo estruturado.
type BotNewsItem struct {
	Title       string `json:"title"`
	Source      string `json:"source,omitempty"`
	Summary     string `json:"summary,omitempty"`
	URL         string `json:"url,omitempty"`
	PublishedAt string `json:"published_at,omitempty"`
	Tag         string `json:"tag,omitempty"`
}

// BotCommuteResult representa os dados de deslocamento/trânsito de uma rotina.
type BotCommuteResult struct {
	Origin         string  `json:"origin,omitempty"`
	Destination    string  `json:"destination,omitempty"`
	DurationSec    int     `json:"duration_sec,omitempty"`
	DistanceMeters int     `json:"distance_meters,omitempty"`
	Summary        string  `json:"summary,omitempty"`
	LeaveAt        string  `json:"leave_at,omitempty"`
	OriginLat      float64 `json:"origin_lat,omitempty"`
	OriginLng      float64 `json:"origin_lng,omitempty"`
	DestLat        float64 `json:"dest_lat,omitempty"`
	DestLng        float64 `json:"dest_lng,omitempty"`
	TrafficStatus  string  `json:"traffic_status,omitempty"`
}

// BotFinanceMetric representa um indicador financeiro pontual.
type BotFinanceMetric struct {
	Label string `json:"label"`
	Value string `json:"value"`
	Tone  string `json:"tone,omitempty"`
}

// BotFinanceResult representa o resumo financeiro estruturado de uma rotina.
type BotFinanceResult struct {
	HeadlineLabel string             `json:"headline_label,omitempty"`
	HeadlineValue string             `json:"headline_value,omitempty"`
	LimitLabel    string             `json:"limit_label,omitempty"`
	ProgressRatio float64            `json:"progress_ratio,omitempty"`
	Items         []BotFinanceMetric `json:"items,omitempty"`
}

// BotAgendaItem representa um compromisso ou item de pauta do dia.
type BotAgendaItem struct {
	Time     string `json:"time,omitempty"`
	Title    string `json:"title"`
	Subtitle string `json:"subtitle,omitempty"`
	Status   string `json:"status,omitempty"`
}

// BotStructuredResult organiza o último resultado da rotina conforme o seu assunto.
type BotStructuredResult struct {
	Kind      string            `json:"kind"`
	UpdatedAt string            `json:"updated_at,omitempty"`
	Price     *BotPriceResult   `json:"price,omitempty"`
	News      []BotNewsItem     `json:"news,omitempty"`
	Commute   *BotCommuteResult `json:"commute,omitempty"`
	Finance   *BotFinanceResult `json:"finance,omitempty"`
	Agenda    []BotAgendaItem   `json:"agenda,omitempty"`
}

// BotRunReport estrutura o payload v2 de trigger_logs para execuções de bots.
type BotRunReport struct {
	Summary                string               `json:"summary"`
	Verified               []string             `json:"verified"`
	Did                    []string             `json:"did"`
	Waiting                []string             `json:"waiting"`
	Cant                   []string             `json:"cant"`
	PendingConfirmationIDs []string             `json:"pending_confirmation_ids,omitempty"`
	ModelUsed              string               `json:"model_used,omitempty"`
	ShouldNotify           bool                 `json:"should_notify,omitempty"`
	Structured             *BotStructuredResult `json:"structured,omitempty"`
}
