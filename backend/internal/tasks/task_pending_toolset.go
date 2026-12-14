package tasks

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/timeutil"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/google/uuid"
)

type TodoServiceContract interface {
	GetTodos(ctx context.Context, userID string) ([]*domain.Todo, error)
	CreateTodo(ctx context.Context, todo *domain.Todo) error
	CompleteTodo(ctx context.Context, id, userID string) error
	DeleteTodo(ctx context.Context, id, userID string) error
}

type TaskPendingToolset struct {
	todoService TodoServiceContract
}

func NewTaskPendingToolset(svc TodoServiceContract) *TaskPendingToolset {
	return &TaskPendingToolset{todoService: svc}
}

// NewTaskPendingToolsetFromService constrói o TaskPendingToolset diretamente a partir de *TodoService.
func NewTaskPendingToolsetFromService(svc *TodoService) *TaskPendingToolset {
	if svc == nil {
		return NewTaskPendingToolset(nil)
	}
	return NewTaskPendingToolset(&todoServiceAdapter{svc: svc})
}

type todoServiceAdapter struct {
	svc *TodoService
}

func (a *todoServiceAdapter) GetTodos(_ context.Context, userID string) ([]*domain.Todo, error) {
	todos, err := a.svc.ListTodos(userID, "")
	if err != nil {
		return nil, err
	}
	res := make([]*domain.Todo, 0, len(todos))
	for i := range todos {
		res = append(res, &todos[i])
	}
	return res, nil
}

func (a *todoServiceAdapter) CreateTodo(_ context.Context, todo *domain.Todo) error {
	created, err := a.svc.CreateTodo(todo.UserID, todo.Title, string(todo.Priority), todo.DueDate)
	if err != nil {
		return err
	}
	if created != nil {
		*todo = *created
	}
	return nil
}

func (a *todoServiceAdapter) CompleteTodo(_ context.Context, id, userID string) error {
	return a.svc.CompleteTodo(id, userID)
}

func (a *todoServiceAdapter) DeleteTodo(_ context.Context, id, userID string) error {
	return a.svc.DeleteTodo(id, userID)
}

func (t *TaskPendingToolset) Name() domain.ToolsetName {
	return domain.ToolsetTaskPending
}

func (t *TaskPendingToolset) Description() string {
	return "Gerencia tarefas e pendências do usuário (listar, criar, concluir e excluir)."
}

func (t *TaskPendingToolset) IsWriteOperation(op string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	preview := make(map[string]any)
	_ = json.Unmarshal(rawParams, &preview)

	switch op {
	case "create_todo", "complete_todo":
		return true, false, preview
	case "delete_todo":
		return true, true, preview
	default:
		return false, false, preview
	}
}

func (t *TaskPendingToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, op string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	var params struct {
		Title       string `json:"title"`
		Description string `json:"description"`
		Category    string `json:"category"`
		DueDate     string `json:"due_date"`
		TodoID      string `json:"todo_id"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}

	switch op {
	case "create_todo":
		cat := params.Category
		if cat == "" {
			cat = "geral"
		}
		var dueDate *time.Time
		if parsed := timeutil.ParseFlexibleDateTime(params.DueDate); !parsed.IsZero() {
			dueDate = &parsed
		}
		todo := &domain.Todo{
			ID:        uuid.New().String(),
			UserID:    execCtx.UserID,
			Title:     params.Title,
			Priority:  "medium",
			Category:  cat,
			DueDate:   dueDate,
			Status:    domain.TodoStatusPending,
			CreatedAt: time.Now().UTC(),
			UpdatedAt: time.Now().UTC(),
		}
		if t.todoService != nil {
			if err := t.todoService.CreateTodo(ctx, todo); err != nil {
				return nil, err
			}
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          todo,
			SummaryForLLM: fmt.Sprintf("Tarefa '%s' criada com sucesso.", todo.Title),
			Cards: []domain.ChatCard{{
				ID:          todo.ID,
				Type:        "todo",
				Title:       todo.Title,
				Subtitle:    "Pendente",
				ActionLabel: "Ver Tarefa",
			}},
		}, nil

	case "complete_todo":
		if t.todoService != nil && params.TodoID != "" {
			if err := t.todoService.CompleteTodo(ctx, params.TodoID, execCtx.UserID); err != nil {
				return nil, err
			}
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Tarefa %s marcada como concluída.", params.TodoID),
		}, nil

	case "delete_todo":
		todoID := strings.TrimSpace(params.TodoID)
		if t.todoService != nil && todoID != "" {
			err := t.todoService.DeleteTodo(ctx, todoID, execCtx.UserID)
			if err != nil {
				if todos, listErr := t.todoService.GetTodos(ctx, execCtx.UserID); listErr == nil {
					targetLower := strings.ToLower(todoID)
					for _, td := range todos {
						if strings.Contains(strings.ToLower(td.Title), targetLower) || strings.EqualFold(td.ID, todoID) {
							if delErr := t.todoService.DeleteTodo(ctx, td.ID, execCtx.UserID); delErr == nil {
								todoID = td.ID
								err = nil
								break
							}
						}
					}
				}
			}
			if err != nil {
				return nil, err
			}
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Tarefa %s excluída.", todoID),
		}, nil

	default: // "list_todos"
		var todos []*domain.Todo
		if t.todoService != nil {
			todos, _ = t.todoService.GetTodos(ctx, execCtx.UserID)
		}
		var cards []domain.ChatCard
		var sb strings.Builder
		var userSb strings.Builder
		sb.WriteString(fmt.Sprintf("Tarefas ativas (%d):\n", len(todos)))
		if len(todos) == 0 {
			userSb.WriteString("Nenhuma tarefa pendente no momento.")
		} else {
			userSb.WriteString(fmt.Sprintf("**Tarefas (%d)**\n", len(todos)))
		}
		for _, td := range todos {
			sb.WriteString(fmt.Sprintf("- [%s] %s (%s) [ID: %s]\n", td.Status, td.Title, td.Category, td.ID))
			statusLabel := "Pendente"
			if strings.EqualFold(string(td.Status), "DONE") || strings.EqualFold(string(td.Status), "COMPLETED") {
				statusLabel = "Concluída"
			}
			catSuffix := ""
			if strings.TrimSpace(td.Category) != "" {
				catSuffix = " · " + strings.TrimSpace(td.Category)
			}
			userSb.WriteString(fmt.Sprintf("- **%s** (%s%s)\n", td.Title, statusLabel, catSuffix))
			cards = append(cards, domain.ChatCard{
				ID:          td.ID,
				Type:        "todo",
				Title:       td.Title,
				Subtitle:    td.Category,
				ActionLabel: "Concluir",
			})
		}
		return &domain.ToolExecutionResult{
			Status:         "COMPLETED",
			Data:           todos,
			SummaryForLLM:  sb.String(),
			SummaryForUser: strings.TrimSpace(userSb.String()),
			Cards:          cards,
		}, nil
	}
}

// BotActions declara as ações de tarefas disponíveis para Bots (Plano 04 §3 / Fase 5).
func (t *TaskPendingToolset) BotActions() []domain.BotActionSpec {
	return []domain.BotActionSpec{
		{
			AppKey:      "vito",
			ActionKey:   "vito:task",
			Label:       "Criar tarefa",
			Description: "Cria uma nova tarefa ou pendência na lista do usuário.",
			IsWrite:     true,
			AlwaysAsk:   false,
			Operations:  []string{"create_todo", "list_todos"},
		},
	}
}
