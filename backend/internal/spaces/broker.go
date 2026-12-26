package spaces

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"
)

// Broker realiza fan-out SSE em memória por space_id.
type Broker struct {
	mu   sync.RWMutex
	subs map[string]map[chan OpEvent]struct{}
}

// NewBroker instancia um broker SSE para spaces.
func NewBroker() *Broker {
	return &Broker{
		subs: make(map[string]map[chan OpEvent]struct{}),
	}
}

// Subscribe registra um canal bufferizado para um espaço.
func (b *Broker) Subscribe(spaceID string) (<-chan OpEvent, func()) {
	ch := make(chan OpEvent, 32)
	b.mu.Lock()
	if b.subs[spaceID] == nil {
		b.subs[spaceID] = make(map[chan OpEvent]struct{})
	}
	b.subs[spaceID][ch] = struct{}{}
	b.mu.Unlock()

	return ch, func() {
		b.mu.Lock()
		if set := b.subs[spaceID]; set != nil {
			delete(set, ch)
			if len(set) == 0 {
				delete(b.subs, spaceID)
			}
		}
		b.mu.Unlock()
		close(ch)
	}
}

// Publish envia um evento de atualização para todos os clientes do espaço.
func (b *Broker) Publish(evt OpEvent) {
	if b == nil || evt.SpaceID == "" {
		return
	}
	b.mu.RLock()
	for ch := range b.subs[evt.SpaceID] {
		select {
		case ch <- evt:
		default:
		}
	}
	b.mu.RUnlock()
}

// ServeSSE transmite atualizações do espaço via text/event-stream.
func (b *Broker) ServeSSE(w http.ResponseWriter, r *http.Request, space *Space) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming não suportado", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)

	// Snapshot inicial imediato.
	initData, _ := json.Marshal(map[string]any{
		"space_id":      space.ID,
		"slug":          space.Slug,
		"state_version": space.StateVersion,
		"state_json":    space.StateJSON,
	})
	_, _ = fmt.Fprintf(w, "event: snapshot\ndata: %s\n\n", string(initData))
	flusher.Flush()

	ch, unsub := b.Subscribe(space.ID)
	defer unsub()

	keepAlive := time.NewTicker(25 * time.Second)
	defer keepAlive.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case evt := <-ch:
			data, _ := json.Marshal(evt)
			_, _ = fmt.Fprintf(w, "event: state.updated\ndata: %s\n\n", string(data))
			flusher.Flush()
		case <-keepAlive.C:
			_, _ = fmt.Fprint(w, ": ping\n\n")
			flusher.Flush()
		}
	}
}
