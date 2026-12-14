package fastpath

import (
	"context"
	"encoding/json"
	"regexp"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

var todoIDPattern = regexp.MustCompile(`(?i)\btodo[-_\s]?(\d+)\b`)

func (r *Router) handleRoutineRoute(
	ctx context.Context,
	execCtx *domain.ToolExecutionContext,
	route string,
	msg string,
) (*domain.UnifiedAssistantResponse, bool) {
	switch route {
	case "fast_agenda_today":
		now := r.nowFunc()
		start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
		end := start.Add(24*time.Hour - time.Second)
		params, _ := json.Marshal(map[string]any{
			"start_date": start.Format(time.RFC3339),
			"end_date":   end.Format(time.RFC3339),
		})
		res, ok := r.executeToolset(ctx, execCtx, domain.ToolsetCalendar, "list_events", params, false)
		if !ok {
			return nil, false
		}
		return buildFastResponse(domain.ToolsetCalendar, "list_events", res), true

	case "fast_agenda_week":
		now := r.nowFunc()
		start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
		end := start.AddDate(0, 0, 7)
		params, _ := json.Marshal(map[string]any{
			"start_date": start.Format(time.RFC3339),
			"end_date":   end.Format(time.RFC3339),
		})
		res, ok := r.executeToolset(ctx, execCtx, domain.ToolsetCalendar, "list_events", params, false)
		if !ok {
			return nil, false
		}
		return buildFastResponse(domain.ToolsetCalendar, "list_events", res), true

	case "fast_todo_list":
		res, ok := r.executeToolset(ctx, execCtx, domain.ToolsetTaskPending, "list_todos", []byte(`{}`), false)
		if !ok {
			return nil, false
		}
		return buildFastResponse(domain.ToolsetTaskPending, "list_todos", res), true

	case "fast_todo_create":
		title := extractTodoTitle(msg)
		if len([]rune(title)) < 3 {
			return nil, false
		}
		params, _ := json.Marshal(map[string]any{"title": title})
		res, ok := r.executeToolset(ctx, execCtx, domain.ToolsetTaskPending, "create_todo", params, true)
		if !ok {
			return nil, false
		}
		return buildFastResponse(domain.ToolsetTaskPending, "create_todo", res), true

	case "fast_todo_complete":
		m := todoIDPattern.FindStringSubmatch(msg)
		if len(m) < 2 {
			return nil, false
		}
		todoID := "todo-" + m[1]
		params, _ := json.Marshal(map[string]any{"todo_id": todoID})
		res, ok := r.executeToolset(ctx, execCtx, domain.ToolsetTaskPending, "complete_todo", params, true)
		if !ok {
			return nil, false
		}
		return buildFastResponse(domain.ToolsetTaskPending, "complete_todo", res), true

	default:
		return nil, false
	}
}

func extractTodoTitle(msg string) string {
	trimmed := strings.TrimSpace(msg)
	lower := strings.ToLower(trimmed)
	prefixes := []string{
		"nova pendência:", "nova pendencia:",
		"cria tarefa ", "crie tarefa ", "criar tarefa ",
		"adiciona na lista ", "adicione na lista ",
		"bota nas tarefas ", "bote nas tarefas ", "bota na lista ",
		"anota aí ", "anota ai ", "anote ", "anota ",
	}
	for _, p := range prefixes {
		if strings.HasPrefix(lower, p) {
			trimmed = strings.TrimSpace(trimmed[len(p):])
			break
		}
	}
	trimmed = strings.TrimSuffix(trimmed, " por favor")
	trimmed = strings.TrimSuffix(trimmed, " pfv")
	return strings.TrimSpace(trimmed)
}

func buildFastResponse(tsName domain.ToolsetName, op string, res *domain.ToolExecutionResult) *domain.UnifiedAssistantResponse {
	text := strings.TrimSpace(res.SummaryForUser)
	if text == "" {
		text = domain.SanitizeUserFacingText(strings.TrimSpace(res.SummaryForLLM))
	}
	if text == "" {
		text = "Pronto, consultei as informações solicitadas."
	}
	return &domain.UnifiedAssistantResponse{
		Text:  text,
		Cards: res.Cards,
		ToolCalls: []domain.ExecutedTool{{
			Tool:      string(tsName),
			Operation: op,
			Status:    res.Status,
		}},
	}
}
