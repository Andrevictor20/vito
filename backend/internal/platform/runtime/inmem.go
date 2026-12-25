package runtime

import (
	"context"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/cache"
)

// --- InMemPubSubBroker ---

// InMemPubSubBroker implementa PubSubBroker em memória para execução single-node no Pi.
type InMemPubSubBroker struct {
	mu   sync.RWMutex
	subs map[string]map[int]chan []byte
	next int
}

// NewInMemPubSubBroker cria um broker PubSub em memória.
func NewInMemPubSubBroker() *InMemPubSubBroker {
	return &InMemPubSubBroker{
		subs: make(map[string]map[int]chan []byte),
	}
}

func (b *InMemPubSubBroker) Subscribe(ctx context.Context, topic string) (<-chan []byte, func()) {
	ch := make(chan []byte, 32)
	b.mu.Lock()
	b.next++
	id := b.next
	if b.subs[topic] == nil {
		b.subs[topic] = make(map[int]chan []byte)
	}
	b.subs[topic][id] = ch
	b.mu.Unlock()

	var once sync.Once
	unsub := func() {
		once.Do(func() {
			b.mu.Lock()
			if topicSubs, ok := b.subs[topic]; ok {
				delete(topicSubs, id)
				if len(topicSubs) == 0 {
					delete(b.subs, topic)
				}
			}
			b.mu.Unlock()
			close(ch)
		})
	}
	if ctx != nil {
		go func() {
			<-ctx.Done()
			unsub()
		}()
	}
	return ch, unsub
}

func (b *InMemPubSubBroker) Publish(_ context.Context, topic string, payload []byte) error {
	b.mu.RLock()
	defer b.mu.RUnlock()
	for _, ch := range b.subs[topic] {
		cp := make([]byte, len(payload))
		copy(cp, payload)
		select {
		case ch <- cp:
		default:
			// Backpressure: não bloqueia o publisher se um cliente estiver lento.
		}
	}
	return nil
}

// --- InMemRateLimiterStore ---

type rateWindow struct {
	count   int
	resetAt time.Time
}

// InMemRateLimiterStore implementa RateLimiterStore usando cache bounded LRU+TTL.
type InMemRateLimiterStore struct {
	mu    sync.Mutex
	store *cache.BoundedTTL[string, rateWindow]
	now   func() time.Time
}

// NewInMemRateLimiterStore cria um limiter bounded (default 4096 chaves para o Pi).
func NewInMemRateLimiterStore(maxKeys int) *InMemRateLimiterStore {
	if maxKeys <= 0 {
		maxKeys = 4096
	}
	return &InMemRateLimiterStore{
		store: cache.NewBoundedTTL[string, rateWindow](maxKeys, 5*time.Minute),
		now:   time.Now,
	}
}

func (s *InMemRateLimiterStore) Allow(_ context.Context, key string, limit int, window time.Duration) (bool, int, error) {
	if limit <= 0 {
		return true, 0, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	now := s.now()
	w, ok := s.store.Get(key)
	if !ok || now.After(w.resetAt) {
		w = rateWindow{count: 1, resetAt: now.Add(window)}
		s.store.SetWithTTL(key, w, window)
		return true, limit - 1, nil
	}
	if w.count >= limit {
		return false, 0, nil
	}
	w.count++
	ttl := time.Until(w.resetAt)
	if ttl <= 0 {
		ttl = window
	}
	s.store.SetWithTTL(key, w, ttl)
	return true, limit - w.count, nil
}

// --- InMemTurnBufferStore ---

type turnChunk struct {
	seq  int64
	data []byte
}

// InMemTurnBufferStore guarda chunks SSE recentes com limite rígido de turnos em memória.
type InMemTurnBufferStore struct {
	mu       sync.Mutex
	maxPerID int
	turns    *cache.BoundedTTL[string, []turnChunk]
}

// NewInMemTurnBufferStore cria um store de retomada SSE limitado para baixo uso de RAM.
func NewInMemTurnBufferStore(maxTurns, maxChunksPerTurn int, ttl time.Duration) *InMemTurnBufferStore {
	if maxTurns <= 0 {
		maxTurns = 256
	}
	if maxChunksPerTurn <= 0 {
		maxChunksPerTurn = 128
	}
	if ttl <= 0 {
		ttl = 10 * time.Minute
	}
	return &InMemTurnBufferStore{
		maxPerID: maxChunksPerTurn,
		turns:    cache.NewBoundedTTL[string, []turnChunk](maxTurns, ttl),
	}
}

func (b *InMemTurnBufferStore) Append(_ context.Context, turnID string, seq int64, data []byte) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	cp := make([]byte, len(data))
	copy(cp, data)
	chunks, _ := b.turns.Get(turnID)
	chunks = append(chunks, turnChunk{seq: seq, data: cp})
	if len(chunks) > b.maxPerID {
		chunks = chunks[len(chunks)-b.maxPerID:]
	}
	b.turns.Set(turnID, chunks)
	return nil
}

func (b *InMemTurnBufferStore) ReadSince(_ context.Context, turnID string, lastSeq int64) ([][]byte, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	chunks, ok := b.turns.Get(turnID)
	if !ok {
		return nil, nil
	}
	var out [][]byte
	for _, c := range chunks {
		if c.seq > lastSeq {
			cp := make([]byte, len(c.data))
			copy(cp, c.data)
			out = append(out, cp)
		}
	}
	return out, nil
}

// --- InMemDistributedLock ---

// InMemDistributedLock implementa exclusão mútua com TTL para execução single-node.
type InMemDistributedLock struct {
	mu    sync.Mutex
	locks map[string]time.Time
	now   func() time.Time
}

// NewInMemDistributedLock cria um gerenciador de locks em memória.
func NewInMemDistributedLock() *InMemDistributedLock {
	return &InMemDistributedLock{
		locks: make(map[string]time.Time),
		now:   time.Now,
	}
}

func (l *InMemDistributedLock) Acquire(_ context.Context, key string, ttl time.Duration) (func(), bool, error) {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
	if exp, exists := l.locks[key]; exists && now.Before(exp) {
		return nil, false, nil
	}
	l.locks[key] = now.Add(ttl)
	var once sync.Once
	release := func() {
		once.Do(func() {
			l.mu.Lock()
			delete(l.locks, key)
			l.mu.Unlock()
		})
	}
	return release, true, nil
}
