package adkengine

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// BackgroundTaskStatus indica o estado atual de uma tarefa longa assíncrona.
type BackgroundTaskStatus string

const (
	BgTaskPending     BackgroundTaskStatus = "pending"
	BgTaskRunning     BackgroundTaskStatus = "running"
	BgTaskCompleted   BackgroundTaskStatus = "completed"
	BgTaskFailed      BackgroundTaskStatus = "failed"
	BgTaskInterrupted BackgroundTaskStatus = "interrupted"
)

// BackgroundTaskCheckpoint representa um ponto de restauração persistido no SQLite.
type BackgroundTaskCheckpoint struct {
	TaskID    string
	UserID    string
	StepIndex int
	Status    string
	StateJSON string
	UpdatedAt time.Time
}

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
	steps         map[string]int
	notifier      BackgroundTaskNotifier
	traceRecorder ai.TraceRecorder
	checkpointDB  *sql.DB
}

// NewBackgroundTaskManager instancia o gerenciador de tarefas assíncronas.
func NewBackgroundTaskManager(notifier BackgroundTaskNotifier, traceRecorder ai.TraceRecorder) *BackgroundTaskManager {
	return &BackgroundTaskManager{
		tasks:         make(map[string]*BackgroundTaskInfo),
		steps:         make(map[string]int),
		notifier:      notifier,
		traceRecorder: traceRecorder,
	}
}

// SetCheckpointDB configura o banco SQLite para checkpoints duráveis de tarefas em background.
func (m *BackgroundTaskManager) SetCheckpointDB(db *sql.DB) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.checkpointDB = db
}

func (m *BackgroundTaskManager) getCheckpointDB() *sql.DB {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.checkpointDB
}

// SaveCheckpoint persiste um checkpoint de execução de tarefa no SQLite.
func (m *BackgroundTaskManager) SaveCheckpoint(ctx context.Context, taskID, userID string, stepIndex int, status, stateJSON string) error {
	db := m.getCheckpointDB()
	if db == nil {
		return nil
	}
	if strings.TrimSpace(stateJSON) == "" {
		stateJSON = "{}"
	}
	return database.ExecuteQueuedWrite(ctx, func() error {
		_, err := db.ExecContext(ctx, `
			INSERT OR REPLACE INTO background_task_checkpoints
				(task_id, user_id, step_index, status, state_json, updated_at)
			VALUES (?, ?, ?, ?, ?, ?)
		`, taskID, userID, stepIndex, status, stateJSON, time.Now().UTC())
		return err
	})
}

// LoadLatestCheckpoint retorna o checkpoint mais recente de uma tarefa isolado por userID.
func (m *BackgroundTaskManager) LoadLatestCheckpoint(ctx context.Context, taskID, userID string) (*BackgroundTaskCheckpoint, error) {
	db := m.getCheckpointDB()
	if db == nil {
		return nil, nil
	}
	var cp BackgroundTaskCheckpoint
	err := db.QueryRowContext(ctx, `
		SELECT task_id, user_id, step_index, status, state_json, updated_at
		FROM background_task_checkpoints
		WHERE task_id = ? AND user_id = ?
		ORDER BY step_index DESC
		LIMIT 1
	`, taskID, userID).Scan(&cp.TaskID, &cp.UserID, &cp.StepIndex, &cp.Status, &cp.StateJSON, &cp.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &cp, nil
}

// RecoverInterruptedTasks marca como interrompidas tarefas que ficaram em 'pending'/'running' após restart.
func (m *BackgroundTaskManager) RecoverInterruptedTasks(ctx context.Context) (int, error) {
	db := m.getCheckpointDB()
	if db == nil {
		return 0, nil
	}
	rows, err := db.QueryContext(ctx, `
		SELECT c.task_id, c.user_id, c.step_index, c.status, c.state_json, c.updated_at
		FROM background_task_checkpoints c
		INNER JOIN (
			SELECT task_id, MAX(step_index) AS max_step
			FROM background_task_checkpoints
			GROUP BY task_id
		) latest ON c.task_id = latest.task_id AND c.step_index = latest.max_step
		WHERE c.status IN ('pending', 'running')
	`)
	if err != nil {
		return 0, err
	}
	defer rows.Close()

	var pending []BackgroundTaskCheckpoint
	for rows.Next() {
		var cp BackgroundTaskCheckpoint
		if err := rows.Scan(&cp.TaskID, &cp.UserID, &cp.StepIndex, &cp.Status, &cp.StateJSON, &cp.UpdatedAt); err != nil {
			return 0, err
		}
		pending = append(pending, cp)
	}
	if err := rows.Err(); err != nil {
		return 0, err
	}

	recovered := 0
	now := time.Now().UTC()
	for _, cp := range pending {
		if err := m.SaveCheckpoint(ctx, cp.TaskID, cp.UserID, cp.StepIndex+1, string(BgTaskInterrupted), `{"reason":"server_restart"}`); err != nil {
			return recovered, err
		}
		var meta struct {
			Title    string `json:"title"`
			Channel  string `json:"channel"`
			ThreadID string `json:"thread_id"`
		}
		_ = json.Unmarshal([]byte(cp.StateJSON), &meta)
		if strings.TrimSpace(meta.Title) == "" {
			meta.Title = "Tarefa em segundo plano"
		}
		finished := now
		info := &BackgroundTaskInfo{
			ID:          cp.TaskID,
			UserID:      cp.UserID,
			ThreadID:    meta.ThreadID,
			Channel:     meta.Channel,
			Title:       meta.Title,
			Status:      BgTaskInterrupted,
			ProgressMsg: "Tarefa interrompida por reinício do servidor",
			StartedAt:   cp.UpdatedAt,
			FinishedAt:  &finished,
		}
		m.mu.Lock()
		m.tasks[cp.TaskID] = info
		m.order = append(m.order, cp.TaskID)
		if len(m.order) > maxStoredBackgroundTasks {
			oldest := m.order[0]
			m.order = m.order[1:]
			delete(m.tasks, oldest)
		}
		m.mu.Unlock()

		if m.notifier != nil && cp.UserID != "" {
			msg := fmt.Sprintf("A tarefa \"%s\" foi interrompida por reinício do servidor.", meta.Title)
			_ = m.notifier.RecordProactiveNotification(ctx, cp.UserID, meta.Channel, "background_task", msg)
		}
		recovered++
	}
	return recovered, nil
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
	m.steps[id] = 0
	m.order = append(m.order, id)
	if len(m.order) > maxStoredBackgroundTasks {
		oldest := m.order[0]
		m.order = m.order[1:]
		delete(m.tasks, oldest)
		delete(m.steps, oldest)
	}
	m.mu.Unlock()

	if m.getCheckpointDB() != nil {
		raw, _ := json.Marshal(map[string]string{
			"title":     info.Title,
			"channel":   info.Channel,
			"thread_id": info.ThreadID,
		})
		_ = m.SaveCheckpoint(context.Background(), id, userID, 0, string(BgTaskPending), string(raw))
	}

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
	var userID string
	m.mu.Lock()
	if t, ok := m.tasks[id]; ok {
		t.Status = BgTaskRunning
		userID = t.UserID
		m.steps[id] = 1
	}
	m.mu.Unlock()
	if userID != "" {
		_ = m.SaveCheckpoint(context.Background(), id, userID, 1, string(BgTaskRunning), "{}")
	}
}

func (m *BackgroundTaskManager) updateProgress(id, msg string) {
	trimmed := strings.TrimSpace(msg)
	if trimmed == "" {
		return
	}
	var userID string
	var step int
	m.mu.Lock()
	if t, ok := m.tasks[id]; ok {
		t.ProgressMsg = trimmed
		userID = t.UserID
		step = m.steps[id] + 1
		if step < 2 {
			step = 2
		}
		m.steps[id] = step
	}
	m.mu.Unlock()
	if userID != "" {
		raw, _ := json.Marshal(map[string]string{"progress": trimmed})
		_ = m.SaveCheckpoint(context.Background(), id, userID, step, string(BgTaskRunning), string(raw))
	}
}

func (m *BackgroundTaskManager) finish(id, res string, err error) {
	finished := time.Now().UTC()
	var snapshot BackgroundTaskInfo
	var step int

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
		step = m.steps[id] + 1
		delete(m.steps, id)
		snapshot = *t
	}
	m.mu.Unlock()

	if !ok {
		return
	}

	if m.getCheckpointDB() != nil {
		payload := map[string]string{}
		if err != nil {
			payload["error"] = snapshot.Error
		} else {
			payload["result"] = snapshot.Result
		}
		raw, _ := json.Marshal(payload)
		_ = m.SaveCheckpoint(context.Background(), id, snapshot.UserID, step, string(snapshot.Status), string(raw))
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
