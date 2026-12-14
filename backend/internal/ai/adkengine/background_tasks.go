package adkengine

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/ai"
)

// BackgroundTaskStatus indica o estado atual de uma tarefa longa assíncrona.
type BackgroundTaskStatus string

const (
	BgTaskPending   BackgroundTaskStatus = "pending"
	BgTaskRunning   BackgroundTaskStatus = "running"
	BgTaskCompleted BackgroundTaskStatus = "completed"
	BgTaskFailed    BackgroundTaskStatus = "failed"
)

const maxStoredBackgroundTasks = 200

// BackgroundTaskInfo descreve o progresso e resultado de uma tarefa em background.
type BackgroundTaskInfo struct {
	ID          string               `json:"id"`
	UserID      string               `json:"user_id"`
	ThreadID    string               `json:"thread_id,omitempty"`
	Channel     string               `json:"channel,omitempty"`
	Title       string               `json:"title"`
	Status      BackgroundTaskStatus `json:"status"`
	ProgressMsg string               `json:"progress_msg,omitempty"`
	Result      string               `json:"result,omitempty"`
	Error       string               `json:"error,omitempty"`
	StartedAt   time.Time            `json:"started_at"`
	FinishedAt  *time.Time           `json:"finished_at,omitempty"`
}

// BackgroundTaskNotifier entrega conclusões/falhas no histórico conversacional do usuário.
type BackgroundTaskNotifier interface {
	RecordProactiveNotification(ctx context.Context, userID, channel, workerType, message string) error
}

// BackgroundTaskManager gerencia execução assíncrona de tarefas longas com progresso e notificação (M6 / MLY-15).
type BackgroundTaskManager struct {
	mu            sync.RWMutex
	tasks         map[string]*BackgroundTaskInfo
	order         []string
	notifier      BackgroundTaskNotifier
	traceRecorder ai.TraceRecorder
}

// NewBackgroundTaskManager instancia o gerenciador de tarefas assíncronas.
func NewBackgroundTaskManager(notifier BackgroundTaskNotifier, traceRecorder ai.TraceRecorder) *BackgroundTaskManager {
	return &BackgroundTaskManager{
		tasks:         make(map[string]*BackgroundTaskInfo),
		notifier:      notifier,
		traceRecorder: traceRecorder,
	}
}

// Submit agenda uma tarefa em background e retorna seu ID imediatamente.
func (m *BackgroundTaskManager) Submit(
	ctx context.Context,
	userID, threadID, channel, title string,
	work func(ctx context.Context, reportProgress func(string)) (string, error),
) string {
	id := uuid.New().String()
	now := time.Now().UTC()
	info := &BackgroundTaskInfo{
		ID:          id,
		UserID:      userID,
		ThreadID:    threadID,
		Channel:     channel,
		Title:       strings.TrimSpace(title),
		Status:      BgTaskPending,
		ProgressMsg: "Iniciando tarefa em segundo plano...",
		StartedAt:   now,
	}

	m.mu.Lock()
	m.tasks[id] = info
	m.order = append(m.order, id)
	if len(m.order) > maxStoredBackgroundTasks {
		oldest := m.order[0]
		m.order = m.order[1:]
		delete(m.tasks, oldest)
	}
	m.mu.Unlock()

	if work == nil {
		m.finish(id, "", fmt.Errorf("nenhuma função de trabalho informada"))
		return id
	}

	bgCtx := context.WithoutCancel(ctx)
	go func() {
		m.setRunning(id)
		res, err := work(bgCtx, func(msg string) {
			m.updateProgress(id, msg)
		})
		m.finish(id, res, err)
	}()

	return id
}

func (m *BackgroundTaskManager) setRunning(id string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if t, ok := m.tasks[id]; ok {
		t.Status = BgTaskRunning
	}
}

func (m *BackgroundTaskManager) updateProgress(id, msg string) {
	trimmed := strings.TrimSpace(msg)
	if trimmed == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if t, ok := m.tasks[id]; ok {
		t.ProgressMsg = trimmed
	}
}

func (m *BackgroundTaskManager) finish(id, res string, err error) {
	finished := time.Now().UTC()
	var snapshot BackgroundTaskInfo

	m.mu.Lock()
	t, ok := m.tasks[id]
	if ok {
		t.FinishedAt = &finished
		if err != nil {
			t.Status = BgTaskFailed
			t.Error = err.Error()
			t.ProgressMsg = "Tarefa falhou"
		} else {
			t.Status = BgTaskCompleted
			t.Result = res
			t.ProgressMsg = "Concluída"
		}
		snapshot = *t
	}
	m.mu.Unlock()

	if !ok {
		return
	}

	if m.notifier != nil && snapshot.UserID != "" {
		msg := snapshot.Result
		if err != nil {
			msg = fmt.Sprintf("A tarefa \"%s\" falhou: %v", snapshot.Title, err)
		} else if strings.TrimSpace(msg) == "" {
			msg = fmt.Sprintf("A tarefa \"%s\" foi concluída.", snapshot.Title)
		}
		_ = m.notifier.RecordProactiveNotification(context.Background(), snapshot.UserID, snapshot.Channel, "background_task", msg)
	}

	if m.traceRecorder != nil {
		errCode := ""
		statusCode := 200
		if err != nil {
			errCode = "background_task_error"
			statusCode = 500
		}
		m.traceRecorder.RecordAsync(ai.AITrace{
			UserID:          snapshot.UserID,
			ThreadID:        snapshot.ThreadID,
			Channel:         snapshot.Channel,
			AgentName:       "background_task_manager",
			TaskType:        ai.TaskToolUse,
			ToolsetCalled:   "background_task",
			OperationCalled: snapshot.Title,
			LatencyMs:       finished.Sub(snapshot.StartedAt).Milliseconds(),
			StatusCode:      statusCode,
			ErrorCode:       errCode,
			CreatedAt:       finished,
		})
	}
}

// Get retorna uma cópia segura do estado atual de uma tarefa em background.
func (m *BackgroundTaskManager) Get(taskID string) (BackgroundTaskInfo, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	t, ok := m.tasks[taskID]
	if !ok {
		return BackgroundTaskInfo{}, false
	}
	cp := *t
	return cp, true
}

// ListByUser retorna todas as tarefas recentes pertencentes ao usuário.
func (m *BackgroundTaskManager) ListByUser(userID string) []BackgroundTaskInfo {
	m.mu.RLock()
	defer m.mu.RUnlock()
	var out []BackgroundTaskInfo
	for _, id := range m.order {
		if t, ok := m.tasks[id]; ok && t.UserID == userID {
			out = append(out, *t)
		}
	}
	return out
}
