package domain

import (
	"context"
	"encoding/json"
)

// ToolsetName enumera as 9 Macro-Ferramentas polimórficas (§5.6.1 + Finance).
type ToolsetName string

const (
	ToolsetCalendar       ToolsetName = "calendar_manager"
	ToolsetTaskPending    ToolsetName = "task_and_pending_manager"
	ToolsetMeetingBooking ToolsetName = "meeting_and_booking_manager"
	ToolsetWhatsApp       ToolsetName = "whatsapp_assistant"
	ToolsetGmail          ToolsetName = "gmail_assistant"
	// ToolsetBots preserva a string literal histórica no SQLite para compatibilidade com registries gravados.
	ToolsetBots              ToolsetName = "radar_and_trigger_manager"
	ToolsetMemoryProfile     ToolsetName = "memory_and_profile"
	ToolsetWebSearch         ToolsetName = "web_and_vertical_search"
	ToolsetFinance           ToolsetName = "finance_manager"
	ToolsetBrowserAutomation ToolsetName = "browser_automation"
	ToolsetGoogleWorkspace   ToolsetName = "google_workspace"
	ToolsetDailyUtilities    ToolsetName = "daily_utilities"
	ToolsetConnectedAppsHub  ToolsetName = "connected_apps_hub"
	ToolsetTelegram          ToolsetName = "telegram_bot"
	ToolsetNotion            ToolsetName = "notion_workspace"
	ToolsetLinear            ToolsetName = "linear_mcp"
	ToolsetSlack             ToolsetName = "slack_workspace"
	ToolsetMapsCommute       ToolsetName = "maps_commute"
	ToolsetOutlook           ToolsetName = "outlook_assistant"
	ToolsetTrello            ToolsetName = "trello_board"
	ToolsetCodeSandbox       ToolsetName = "code_sandbox"
	ToolsetAppSettings       ToolsetName = "app_settings_manager"
)

// PolicyDecision representa o veredito granular de aprovação por parâmetro (Plano 08 - Bloco 0).
type PolicyDecision string

const (
	PolicyAllow           PolicyDecision = "allow"
	PolicyRequireApproval PolicyDecision = "require_approval"
	PolicyDeny            PolicyDecision = "deny"
)

// GeoPoint representa coordenadas geográficas opcionais enviadas sob demanda pelo app.
type GeoPoint struct {
	Lat float64 `json:"lat"`
	Lng float64 `json:"lng"`
}

// ToolExecutionContext carrega metadados de segurança e Taint Tracking do turno atual.
type ToolExecutionContext struct {
	UserID                  string
	ThreadID                string
	TurnID                  string
	Channel                 string // "app_mobile", "app_desktop", "whatsapp", "voice", "bot"
	FocusMode               string // "default", "finance", "shopping", "jobs", "academic"
	AutonomyLevel           string
	WhatsAppPrivateScope    bool
	TaintedByUntrustedInput bool
	TaintSources            []string
	BotID                   string
	AllowedToolsets         []ToolsetName
	AllowedOperations       map[ToolsetName][]string
	AllowedHubToolkits      []string
	ActionPolicies          map[string]ActionPolicy // action_key -> "auto" | "ask" | "off"
	HubActionPolicies       map[string]ActionPolicy // hub:<toolkit> -> "auto" | "ask" | "off"
	UserLocation            *GeoPoint
}

// BotActionSpec descreve uma ação plugável exposta por um DomainToolset para uso em Bots (Plano 04 §6 Fase 5).
type BotActionSpec struct {
	AppKey      string   `json:"app_key"`
	ActionKey   string   `json:"action_key"`
	Label       string   `json:"label"`
	Description string   `json:"description"`
	IsWrite     bool     `json:"is_write"`
	AlwaysAsk   bool     `json:"always_ask"`
	Operations  []string `json:"operations"`
}

// BotCapableToolset é implementado por toolsets que expõem ações plugáveis para Bots (antigo RadarCapableToolset).
type BotCapableToolset interface {
	DomainToolset
	BotActions() []BotActionSpec
}

// ToolOperationEnvelope é a estrutura polimórfica padrão de qualquer chamada aos 8 Toolsets.
type ToolOperationEnvelope struct {
	Operation string          `json:"operation"`
	Params    json.RawMessage `json:"params"`
}

// ToolExecutionResult é o retorno rico de uma Macro-Ferramenta para o AgentLoop.
type ToolExecutionResult struct {
	Status                string         `json:"status"` // "COMPLETED", "AWAITING_USER_CONFIRMATION", "ERROR"
	Data                  any            `json:"data,omitempty"`
	SummaryForLLM         string         `json:"summary_for_llm"`
	SummaryForUser        string         `json:"summary_for_user,omitempty"`
	Cards                 []ChatCard     `json:"cards,omitempty"`
	Sources               []SearchSource `json:"sources,omitempty"`
	MarksContextAsTainted bool           `json:"marks_context_as_tainted,omitempty"`
	TaintSourceLabel      string         `json:"taint_source_label,omitempty"`
	RequiresConfirmation  bool           `json:"requires_confirmation,omitempty"`
	PendingConfirmationID string         `json:"pending_confirmation_id,omitempty"`
	InputSchemaJSON       string         `json:"input_schema_json,omitempty"`
}

// SearchSource representa uma fonte verificável retornada por web_and_vertical_search.
type SearchSource struct {
	Title   string `json:"title"`
	URL     string `json:"url"`
	Snippet string `json:"snippet,omitempty"`
}

// ChatCard representa um card estruturado renderizável no chat (Mobile e Desktop).
type ChatCard struct {
	ID          string         `json:"id"`
	Type        string         `json:"type"` // "event", "todo", "booking", "meeting", "trigger", "pending", "gmail", "whatsapp", "route_map"
	Title       string         `json:"title"`
	Subtitle    string         `json:"subtitle,omitempty"`
	ActionLabel string         `json:"action_label,omitempty"`
	ActionValue string         `json:"action_value,omitempty"`
	Confirm     bool           `json:"confirm,omitempty"`
	Dismiss     bool           `json:"dismiss,omitempty"`
	InputSchema map[string]any `json:"input_schema,omitempty"`
	Data        map[string]any `json:"data,omitempty"`
}

// DomainToolset é a interface implementada por cada uma das 9 Macro-Ferramentas.
type DomainToolset interface {
	Name() ToolsetName
	Description() string
	// IsWriteOperation informa se a operação altera estado externo ou exige Confirmation Gate.
	IsWriteOperation(operation string, rawParams json.RawMessage) (isWrite bool, isDestructive bool, preview map[string]any)
	// Execute roda a operação em Go e já constrói os ChatCards correspondentes.
	Execute(ctx context.Context, execCtx *ToolExecutionContext, operation string, rawParams json.RawMessage) (*ToolExecutionResult, error)
}

// PreviewEnricher permite que um DomainToolset enriqueça o preview de confirmação com dados vivos.
type PreviewEnricher interface {
	EnrichPreview(ctx context.Context, execCtx *ToolExecutionContext, operation string, preview map[string]any) map[string]any
}

// ScopeGuard é a interface para verificação de segurança antes de execução de escrita.
// Implementado pelo Agente 2 (a ser criado), integrado ao agent_loop.go e ao confirmation_state_machine.go.
type ScopeGuard interface {
	// CanExecute retorna se a operação pode ser executada sem confirmação humana.
	// Se isWrite for true e o contexto estiver tainted, retorna false.
	CanExecute(ctx context.Context, execCtx *ToolExecutionContext, operation string, isWrite bool) (allowed bool, reason string)
	// MarkTainted marca o turno atual como contaminado por dados externos não confiáveis.
	MarkTainted(ctx context.Context, turnID string, source string)
	// IsTainted retorna se o turno está contaminado.
	IsTainted(ctx context.Context, turnID string) bool
}

// ParameterAwareScopeGuard estende ScopeGuard para avaliar parâmetros reais em tempo de chamada.
type ParameterAwareScopeGuard interface {
	ScopeGuard
	EvaluateAction(ctx context.Context, execCtx *ToolExecutionContext, operation string, isWrite bool, rawParams json.RawMessage) (PolicyDecision, string)
}

// ConversationHistoryItem representa uma mensagem passada enviada pelo cliente.
type ConversationHistoryItem struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// AssistantAttachment representa um arquivo multimodal enviado direto no turno (PDF, fatura, áudio longo, CSV/TXT).
type AssistantAttachment struct {
	Filename    string `json:"filename,omitempty"`
	MimeType    string `json:"mime_type"`
	DataB64     string `json:"data_b64,omitempty"`
	TextExtract string `json:"text_extract,omitempty"`
}

// UnifiedAssistantRequest é o contrato único de entrada para Mobile, Desktop, WhatsApp e Voz.
type UnifiedAssistantRequest struct {
	UserID               string                    `json:"user_id"`
	ThreadID             string                    `json:"thread_id,omitempty"`
	BotID                string                    `json:"bot_id,omitempty"`
	Channel              string                    `json:"channel"` // "app_mobile", "app_desktop", "whatsapp", "voice"
	Message              string                    `json:"message"`
	Prompt               string                    `json:"prompt,omitempty"` // Alias compatível com clientes legados
	FocusMode            string                    `json:"focus_mode,omitempty"`
	StyleOverride        string                    `json:"style_override,omitempty"`
	EffortOverride       string                    `json:"effort_override,omitempty"`
	ConfirmPendingID     string                    `json:"confirm_pending_id,omitempty"`
	RejectPendingID      string                    `json:"reject_pending_id,omitempty"`
	ConfirmInputs        map[string]any            `json:"confirm_inputs,omitempty"`
	QuotedContext        string                    `json:"quoted_context,omitempty"`
	ImageB64             string                    `json:"image_b64,omitempty"`
	ImageMime            string                    `json:"image_mime,omitempty"`
	Attachments          []AssistantAttachment     `json:"attachments,omitempty"`
	History              []ConversationHistoryItem `json:"history,omitempty"`
	ResetHistory         bool                      `json:"reset_history,omitempty"`
	IsNewSession         bool                      `json:"is_new_session,omitempty"`
	WhatsAppPrivateScope bool                      `json:"whatsapp_private_scope,omitempty"`
	UserLocation         *GeoPoint                 `json:"user_location,omitempty"`
}

// UnifiedAssistantResponse é o contrato único de saída para todos os canais (§5.6.7).
type UnifiedAssistantResponse struct {
	ThreadID              string               `json:"thread_id"`
	TurnID                string               `json:"turn_id"`
	Text                  string               `json:"text"`
	Reply                 string               `json:"reply,omitempty"`   // Paridade com Mobile e Desktop
	Message               string               `json:"message,omitempty"` // Paridade com Mobile e Desktop
	ActionPerformed       string               `json:"action_performed,omitempty"`
	Event                 *Event               `json:"event,omitempty"`
	Conflict              *ConflictInfo        `json:"conflict,omitempty"`
	Todo                  *Todo                `json:"todo,omitempty"`
	Trigger               *Trigger             `json:"trigger,omitempty"`
	Pending               *PendingItem         `json:"pending,omitempty"`
	Booking               *BookingType         `json:"booking,omitempty"`
	BookingURL            string               `json:"booking_url,omitempty"`
	BookingShortURL       string               `json:"booking_short_url,omitempty"`
	Meeting               *MeetingWithDetails  `json:"meeting,omitempty"`
	MeetingURL            string               `json:"meeting_url,omitempty"`
	MeetingShortURL       string               `json:"meeting_short_url,omitempty"`
	MeetingWhatsAppURL    string               `json:"meeting_whatsapp_url,omitempty"`
	Reasoning             []string             `json:"reasoning,omitempty"`
	ToolCalls             []ExecutedTool       `json:"tool_calls,omitempty"`
	Cards                 []ChatCard           `json:"cards,omitempty"`
	Sources               []SearchSource       `json:"sources,omitempty"`
	RequiresConfirmation  bool                 `json:"requires_confirmation"`
	PendingConfirmationID string               `json:"pending_confirmation_id,omitempty"`
	WhatsAppMessage       *ChatWhatsAppMessage `json:"whatsapp_message,omitempty"`
	GmailMessage          *ChatGmailMessage    `json:"gmail_message,omitempty"`
	SuggestedActions      []string             `json:"suggested_actions,omitempty"`
	ModelUsed             string               `json:"model_used,omitempty"`
	FallbackNotice        string               `json:"fallback_notice,omitempty"`
	Telemetry             TurnTelemetry        `json:"telemetry"`
}

type ExecutedTool struct {
	Tool      string `json:"tool"`
	Operation string `json:"operation"`
	Status    string `json:"status"`
}

type TurnTelemetry struct {
	ProviderUsed   string           `json:"provider_used"`
	ModelUsed      string           `json:"model_used"`
	FallbackNotice string           `json:"fallback_notice,omitempty"`
	TokensIn       int              `json:"tokens_in"`
	CachedTokensIn int              `json:"cached_tokens_in,omitempty"`
	TokensOut      int              `json:"tokens_out"`
	LatencyMs      int64            `json:"latency_ms"`
	StageTimings   map[string]int64 `json:"stage_timings,omitempty"`
}
