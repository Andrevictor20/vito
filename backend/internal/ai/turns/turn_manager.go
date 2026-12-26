package turns

import (
	"context"
	"fmt"
	"sync"
	"time"
)

// TurnStatus descreve o ciclo de vida de um turno resiliente.
const (
	StatusRunning   = "running"
	StatusCompleted = "completed"
	StatusFailed    = "failed"
	StatusCancelled = "cancelled"
)

// TurnEvent representa um evento SSE sequencial dentro de um turno.
type TurnEvent struct {
	Seq   int64  `json:"seq"`
	Event string `json:"event"` // "token" | "tool.progress" | "block.created" | "block.updated" | "done" | "error"
	Data  string `json:"data"`
}

// Turn mantém o estado em memória (espelhável em chat_turns) e broadcast para clientes reconectados.
type Turn struct {
	ID             string
	UserID         string
	ConversationID string
	Status         string
	CreatedAt      time.Time
	UpdatedAt      time.Time

	mu     sync.Mutex
	events []TurnEvent
	subs   map[chan TurnEvent]struct{}
	cancel context.CancelFunc
	closed bool
}

// Manager desacopla a execução do Runner.Run do r.Context() HTTP.
type Manager struct {
	mu      sync.RWMutex
	turns   map[string]*Turn
	timeout time.Duration
}

// NewManager cria um gerenciador de turnos resilientes (timeout padrão 3 min).
func NewManager(timeout time.Duration) *Manager {
	if timeout <= 0 {
		timeout = 3 * time.Minute
	}
	return &Manager{
		turns:   make(map[string]*Turn),
		timeout: timeout,
	}
}

// Start cria um turno e executa fn em goroutine desacoplada do contexto HTTP.
func (m *Manager) Start(turnID, userID, conversationID string, fn func(ctx context.Context, emit func(event, data string)) error) *Turn {
	ctx, cancel := context.WithTimeout(context.Background(), m.timeout)
	now := time.Now().UTC()
	t := &Turn{
		ID:             turnID,
		UserID:         userID,
		ConversationID: conversationID,
		Status:         StatusRunning,
		CreatedAt:      now,
		UpdatedAt:      now,
		subs:           make(map[chan TurnEvent]struct{}),
		cancel:         cancel,
	}
	m.mu.Lock()
	m.turns[turnID] = t
	m.mu.Unlock()

	emit := func(event, data string) {
		t.Append(event, data)
	}

	go func() {
		defer cancel()
		err := fn(ctx, emit)
		t.mu.Lock()
		if t.Status == StatusRunning {
			if ctx.Err() == context.Canceled {
				t.Status = StatusCancelled
			} else if err != nil {
				t.Status = StatusFailed
				t.appendLocked("error", err.Error())
			} else {
				t.Status = StatusCompleted
				t.appendLocked("done", "{}")
			}
		}
		t.UpdatedAt = time.Now().UTC()
		t.closed = true
		for ch := range t.subs {
			close(ch)
			delete(t.subs, ch)
		}
		t.mu.Unlock()
	}()
	return t
}

// Get retorna o turno pelo ID.
func (m *Manager) Get(turnID string) (*Turn, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	t, ok := m.turns[turnID]
	return t, ok
}

// Cancel cancela explicitamente um turno em execução.
func (m *Manager) Cancel(turnID string) error {
	t, ok := m.Get(turnID)
	if !ok {
		return fmt.Errorf("turno %q não encontrado", turnID)
	}
	t.mu.Lock()
	if t.Status == StatusRunning {
		t.Status = StatusCancelled
		t.UpdatedAt = time.Now().UTC()
		if t.cancel != nil {
			t.cancel()
		}
	}
	t.mu.Unlock()
	return nil
}

// Append adiciona um novo evento sequencial e notifica todos os assinantes ativos.
func (t *Turn) Append(event, data string) TurnEvent {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.appendLocked(event, data)
}

func (t *Turn) appendLocked(event, data string) TurnEvent {
	ev := TurnEvent{
		Seq:   int64(len(t.events) + 1),
		Event: event,
		Data:  data,
	}
	t.events = append(t.events, ev)
	t.UpdatedAt = time.Now().UTC()
	for ch := range t.subs {
		select {
		case ch <- ev:
		default:
		}
	}
	return ev
}

// ReplayAndSubscribe reenvia deterministicamente todos os eventos com seq > lastEventSeq
// e devolve um canal para os eventos futuros (nil se o turno já encerrou).
func (t *Turn) ReplayAndSubscribe(lastEventSeq int64) (replay []TurnEvent, live <-chan TurnEvent, unsub func()) {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, ev := range t.events {
		if ev.Seq > lastEventSeq {
			replay = append(replay, ev)
		}
	}
	if t.closed {
		return replay, nil, func() {}
	}
	ch := make(chan TurnEvent, 64)
	t.subs[ch] = struct{}{}
	return replay, ch, func() {
		t.mu.Lock()
		if _, ok := t.subs[ch]; ok {
			delete(t.subs, ch)
			close(ch)
		}
		t.mu.Unlock()
	}
}
