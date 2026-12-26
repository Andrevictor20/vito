package proactive

import (
	"context"
	"sync"
	"time"

	"github.com/google/uuid"
)

// EventDirection indica a direção de um evento normalizado no EventBus.
type EventDirection string

const (
	DirectionInbound  EventDirection = "inbound"
	DirectionOutbound EventDirection = "outbound"
	DirectionTick     EventDirection = "tick"
)

// InboundEvent é o formato unificado de eventos de whatsmeow, Telegram, Composio, Pluggy e Rotinas.
type InboundEvent struct {
	ID          string         `json:"id"`
	UserID      string         `json:"user_id"`
	Toolkit     string         `json:"toolkit"`   // "whatsapp" | "telegram" | "gmail" | "pluggy" | "routine"
	Direction   EventDirection `json:"direction"` // "inbound" | "outbound" | "tick"
	ExternalRef string         `json:"external_ref"`
	Fingerprint string         `json:"fingerprint"`
	Text        string         `json:"text,omitempty"`
	AmountCents int64          `json:"amount_cents,omitempty"`
	Issuer      string         `json:"issuer,omitempty"`
	OccurredAt  time.Time      `json:"occurred_at"`
	Metadata    map[string]any `json:"metadata,omitempty"`
}

// EventSubscriber recebe eventos publicados no EventBus.
type EventSubscriber func(ctx context.Context, ev InboundEvent) error

// EventBus centraliza eventos proativos e reativos em memória (0 CGO, baixa latência).
type EventBus struct {
	mu          sync.RWMutex
	subscribers []EventSubscriber
}

// NewEventBus cria um novo barramento de eventos unificado.
func NewEventBus() *EventBus {
	return &EventBus{}
}

// Subscribe registra um handler para receber eventos publicados.
func (b *EventBus) Subscribe(fn EventSubscriber) {
	if b == nil || fn == nil {
		return
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	b.subscribers = append(b.subscribers, fn)
}

// Publish normaliza ID/timestamp e despacha o evento de forma síncrona aos inscritos.
// A camada determinística (LoopCloser) roda em ~1ms sem bloquear com chamadas de LLM.
func (b *EventBus) Publish(ctx context.Context, ev InboundEvent) error {
	if b == nil {
		return nil
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if ev.ID == "" {
		ev.ID = uuid.New().String()
	}
	if ev.OccurredAt.IsZero() {
		ev.OccurredAt = time.Now().UTC()
	}
	b.mu.RLock()
	subs := make([]EventSubscriber, len(b.subscribers))
	copy(subs, b.subscribers)
	b.mu.RUnlock()

	var firstErr error
	for _, fn := range subs {
		if err := fn(ctx, ev); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}
