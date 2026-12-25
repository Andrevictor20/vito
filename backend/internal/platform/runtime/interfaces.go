package runtime

import (
	"context"
	"time"
)

// PubSubBroker desacopla o fan-out de eventos em tempo real (SSE, Spaces, notificações).
// Implementação padrão: InMemPubSubBroker (Pi single-node). Futuro: Redis/NATS.
type PubSubBroker interface {
	Subscribe(ctx context.Context, topic string) (<-chan []byte, func())
	Publish(ctx context.Context, topic string, payload []byte) error
}

// RateLimiterStore abstrai o armazenamento de contadores por chave composta (user_id + route).
type RateLimiterStore interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration) (allowed bool, remaining int, err error)
}

// TurnBufferStore armazena chunks de turnos SSE recentes para retomada via Last-Event-ID.
type TurnBufferStore interface {
	Append(ctx context.Context, turnID string, seq int64, data []byte) error
	ReadSince(ctx context.Context, turnID string, lastSeq int64) ([][]byte, error)
}

// DistributedLock evita execuções concorrentes duplicadas de rotinas/webhooks em múltiplas réplicas.
type DistributedLock interface {
	Acquire(ctx context.Context, key string, ttl time.Duration) (release func(), ok bool, err error)
}
