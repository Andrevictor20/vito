package handler

import (
	"strings"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service"
)

const activeTurnTTL = 15 * time.Minute

// AssistantPushNotifier abstrai envio de push notifications para evitar acoplamento direto com service.NotificationService.
type AssistantPushNotifier interface {
	SendPushToUser(userID, title, body, priority string, data map[string]interface{}) (int, error)
}

// ActiveChatTurnStatus representa o estado serializado de um turno em andamento ou recém-concluído.
type ActiveChatTurnStatus struct {
	Status     string                           `json:"status"` // "idle" | "running" | "done" | "error"
	ThreadID   string                           `json:"thread_id"`
	Response   *domain.UnifiedAssistantResponse `json:"response,omitempty"`
	Error      string                           `json:"error,omitempty"`
	StartedAt  int64                            `json:"started_at,omitempty"`
	FinishedAt int64                            `json:"finished_at,omitempty"`
}

type activeTurnTracker struct {
	mu    sync.RWMutex
	turns map[string]ActiveChatTurnStatus
}

func newActiveTurnTracker() *activeTurnTracker {
	return &activeTurnTracker{
		turns: make(map[string]ActiveChatTurnStatus),
	}
}

func turnTrackerKey(userID, threadID string) string {
	return strings.TrimSpace(userID) + ":" + strings.TrimSpace(threadID)
}

func (t *activeTurnTracker) markRunning(userID, threadID string) {
	if strings.TrimSpace(threadID) == "" {
		return
	}
	now := time.Now()
	t.mu.Lock()
	defer t.mu.Unlock()
	t.pruneLocked(now)
	t.turns[turnTrackerKey(userID, threadID)] = ActiveChatTurnStatus{
		Status:    "running",
		ThreadID:  strings.TrimSpace(threadID),
		StartedAt: now.UnixMilli(),
	}
}

func (t *activeTurnTracker) markDone(userID, threadID string, resp *domain.UnifiedAssistantResponse) {
	if strings.TrimSpace(threadID) == "" {
		return
	}
	now := time.Now()
	t.mu.Lock()
	defer t.mu.Unlock()
	key := turnTrackerKey(userID, threadID)
	prev := t.turns[key]
	t.turns[key] = ActiveChatTurnStatus{
		Status:     "done",
		ThreadID:   strings.TrimSpace(threadID),
		Response:   resp,
		StartedAt:  prev.StartedAt,
		FinishedAt: now.UnixMilli(),
	}
}

func (t *activeTurnTracker) markError(userID, threadID, friendlyErr string) {
	if strings.TrimSpace(threadID) == "" {
		return
	}
	now := time.Now()
	t.mu.Lock()
	defer t.mu.Unlock()
	key := turnTrackerKey(userID, threadID)
	prev := t.turns[key]
	t.turns[key] = ActiveChatTurnStatus{
		Status:     "error",
		ThreadID:   strings.TrimSpace(threadID),
		Error:      friendlyErr,
		StartedAt:  prev.StartedAt,
		FinishedAt: now.UnixMilli(),
	}
}

func (t *activeTurnTracker) get(userID, threadID string) ActiveChatTurnStatus {
	tid := strings.TrimSpace(threadID)
	if tid == "" {
		return ActiveChatTurnStatus{Status: "idle"}
	}
	t.mu.RLock()
	entry, ok := t.turns[turnTrackerKey(userID, tid)]
	t.mu.RUnlock()
	if !ok {
		return ActiveChatTurnStatus{Status: "idle", ThreadID: tid}
	}
	if entry.FinishedAt > 0 && time.Since(time.UnixMilli(entry.FinishedAt)) > activeTurnTTL {
		return ActiveChatTurnStatus{Status: "idle", ThreadID: tid}
	}
	return entry
}

func (t *activeTurnTracker) pruneLocked(now time.Time) {
	for k, v := range t.turns {
		ref := v.FinishedAt
		if ref == 0 {
			ref = v.StartedAt
		}
		if ref > 0 && now.Sub(time.UnixMilli(ref)) > activeTurnTTL {
			delete(t.turns, k)
		}
	}
}

func truncatePushPreview(text string, maxRunes int) string {
	clean := service.StripMarkdownForNotification(text)
	if clean == "" {
		return "Toque para ver a resposta completa."
	}
	r := []rune(clean)
	if len(r) <= maxRunes {
		return clean
	}
	return strings.TrimRight(string(r[:maxRunes-1]), " ") + "…"
}
