package adkengine

import (
	"fmt"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
	"google.golang.org/adk/v2/agent"
)

var (
	stepSecretRe = regexp.MustCompile(`(?i)(bearer\s+\S+|sk-[a-z0-9_-]+|pluggy_sk_\S+|AIza[a-z0-9_-]+|password\S*|token\S*)`)
	stepEmailRe  = regexp.MustCompile(`[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}`)
	stepDigitsRe = regexp.MustCompile(`\d{8,}`)
	stepTimers   sync.Map // key: "turnID:toolName" -> time.Time
)

func stepTimerKey(ctx agent.Context, toolName string) string {
	execCtx := buildToolExecutionContextFromAgent(ctx)
	return execCtx.TurnID + ":" + strings.ToLower(strings.TrimSpace(toolName))
}

// ClassifyToolStep mapeia uma tool para domínio semântico e rótulo PT-BR legível.
func ClassifyToolStep(toolName string) (domainName, label string) {
	n := strings.ToLower(strings.TrimSpace(toolName))
	switch {
	case strings.Contains(n, "hub_discover") || strings.Contains(n, "discover_actions"):
		return "integrations", "Buscando ferramentas da integração"
	case strings.Contains(n, "hub_invoke") || strings.Contains(n, "invoke_actions"):
		return "integrations", "Executando ação na integração"
	case strings.Contains(n, "composio"):
		return "integrations", "Consultando integração"
	case strings.Contains(n, "sandbox") || strings.Contains(n, "code_sandbox") || strings.Contains(n, "eval_expression") || strings.Contains(n, "analyze_csv"):
		return "sandbox", "Executando cálculo em sandbox"
	case strings.Contains(n, "drive") || strings.Contains(n, "docs") || strings.Contains(n, "sheet") || strings.Contains(n, "workspace"):
		return "workspace", "Acessando Google Workspace"
	case strings.Contains(n, "util_") || strings.Contains(n, "weather") || strings.Contains(n, "exchange") || strings.Contains(n, "convert"):
		return "utilities", "Consultando utilitários"
	case strings.Contains(n, "maps_check_route") || strings.Contains(n, "maps_leave_alert") || strings.Contains(n, "check_route") || strings.Contains(n, "leave_alert"):
		return "maps", "Calculando rota e trânsito"
	case strings.Contains(n, "maps") || strings.Contains(n, "commute") || strings.Contains(n, "route"):
		return "maps", "Calculando deslocamento"
	case strings.Contains(n, "connected_apps") || strings.Contains(n, "mcp") || strings.Contains(n, "notion") || strings.Contains(n, "linear") || strings.Contains(n, "slack") || strings.Contains(n, "telegram") || strings.Contains(n, "outlook") || strings.Contains(n, "trello"):
		return "integrations", "Consultando integração conectada"
	case strings.Contains(n, "whatsapp"):
		return "whatsapp", "Verificando WhatsApp"
	case strings.Contains(n, "gmail") || strings.Contains(n, "email") || strings.Contains(n, "mail"):
		return "gmail", "Verificando Gmail"
	case strings.Contains(n, "googlemeet"):
		return "calendar", "Criando sala no Google Meet"
	case strings.Contains(n, "calendar_create_event"):
		return "calendar", "Agendando compromisso"
	case strings.Contains(n, "calendar_delete_event"):
		return "calendar", "Removendo compromisso"
	case strings.Contains(n, "calendar_list_events"):
		return "calendar", "Consultando Agenda"
	case strings.Contains(n, "calendar") || strings.Contains(n, "event") || strings.Contains(n, "agenda") || strings.Contains(n, "booking") || strings.Contains(n, "meeting"):
		return "calendar", "Consultando Agenda"
	case strings.Contains(n, "finance") || strings.Contains(n, "pluggy") || strings.Contains(n, "spending") || strings.Contains(n, "account") || strings.Contains(n, "transaction"):
		return "finance", "Consultando Finanças"
	case strings.Contains(n, "todo") || strings.Contains(n, "task") || strings.Contains(n, "reminder"):
		return "tasks", "Organizando Tarefas"
	case strings.Contains(n, "bot") || strings.Contains(n, "routine") || strings.Contains(n, "trigger"):
		return "bots", "Consultando Rotinas"
	case strings.HasPrefix(n, "app_"):
		return "app_settings", "Ajustando aplicativo"
	case strings.Contains(n, "memory") || strings.Contains(n, "preference") || strings.Contains(n, "profile"):
		return "memory", "Lembrando preferências"
	case strings.Contains(n, "search") || strings.Contains(n, "web") || strings.Contains(n, "searx") || strings.Contains(n, "browse") || strings.Contains(n, "fetch_url"):
		return "search", "Pesquisando na web"
	default:
		clean := strings.ReplaceAll(strings.TrimSpace(toolName), "_", " ")
		if clean == "" {
			return "system", "Executando ação"
		}
		return "system", clean
	}
}

var safeDetailKeys = []string{
	"query", "q", "search", "search_query", "title", "name",
	"start_date", "end_date", "date", "month", "category", "period",
}

// SanitizeStepDetail extrai apenas metadados seguros para exibição em tempo real.
// Nunca expõe corpos de mensagem, tokens, senhas, e-mails completos ou números longos.
func SanitizeStepDetail(args map[string]any) string {
	if len(args) == 0 {
		return ""
	}
	var raw string
	for _, key := range safeDetailKeys {
		if v, ok := args[key]; ok && v != nil {
			s := strings.TrimSpace(fmt.Sprint(v))
			if s != "" && s != "<nil>" {
				raw = s
				break
			}
		}
	}
	if raw == "" {
		return ""
	}
	if stepSecretRe.MatchString(raw) {
		return ""
	}
	raw = stepEmailRe.ReplaceAllString(raw, "[e-mail]")
	raw = stepDigitsRe.ReplaceAllString(raw, "•••")
	raw = strings.Join(strings.Fields(raw), " ")
	runes := []rune(raw)
	if len(runes) > 60 {
		raw = string(runes[:57]) + "..."
	}
	return raw
}

// SummarizeStepResult resume o retorno de uma ferramenta em um rótulo curto PT-BR.
func SummarizeStepResult(result map[string]any, err error) string {
	if err != nil {
		return "falha"
	}
	if result == nil {
		return "concluído"
	}
	if rawSources, ok := result["sources"].([]domain.SearchSource); ok && len(rawSources) > 0 {
		if len(rawSources) == 1 {
			return "1 fonte"
		}
		return fmt.Sprintf("%d fontes", len(rawSources))
	}
	if rawCards, ok := result["cards"].([]domain.ChatCard); ok && len(rawCards) > 0 {
		if len(rawCards) == 1 {
			return "1 item"
		}
		return fmt.Sprintf("%d itens", len(rawCards))
	}
	if count, ok := result["count"].(int); ok && count > 0 {
		return fmt.Sprintf("%d itens", count)
	}
	return "concluído"
}

// BuildStepDelta monta o StreamDelta estruturado (step_start, step_done ou step_error).
func BuildStepDelta(eventType, toolName string, args, result map[string]any, durationMs int64, err error) ai.StreamDelta {
	dom, label := ClassifyToolStep(toolName)
	stepID := strings.ToLower(strings.TrimSpace(toolName))
	delta := ai.StreamDelta{
		Type:     eventType,
		ToolName: toolName,
		StepID:   stepID,
		Domain:   dom,
		Label:    label,
		Detail:   SanitizeStepDetail(args),
	}
	if eventType == "step_done" || eventType == "step_error" {
		delta.DurationMs = durationMs
		delta.ResultSummary = SummarizeStepResult(result, err)
	}
	return delta
}

func emitStepStart(ctx agent.Context, toolName string, args map[string]any) {
	key := stepTimerKey(ctx, toolName)
	stepTimers.Store(key, time.Now())
	if meta := TurnExecutionMetaFromContext(ctx); meta != nil && meta.OnDelta != nil {
		_ = meta.OnDelta(BuildStepDelta("step_start", toolName, args, nil, 0, nil))
	}
}

func emitStepDone(ctx agent.Context, toolName string, args, result map[string]any, err error) {
	key := stepTimerKey(ctx, toolName)
	var durationMs int64
	if started, ok := stepTimers.LoadAndDelete(key); ok {
		if t, ok := started.(time.Time); ok {
			durationMs = time.Since(t).Milliseconds()
		}
	}
	meta := TurnExecutionMetaFromContext(ctx)
	if meta == nil || meta.OnDelta == nil {
		return
	}
	eventType := "step_done"
	if err != nil {
		eventType = "step_error"
	} else if status, _ := result["status"].(string); strings.EqualFold(status, "ERROR") {
		eventType = "step_error"
	}
	_ = meta.OnDelta(BuildStepDelta(eventType, toolName, args, result, durationMs, err))
}
