package proactive

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"
)

// BlockSSEEvent representa um evento SSE emitido quando o LoopCloser resolve um open_loop.
type BlockSSEEvent struct {
	Event   string         `json:"event"`
	LoopID  string         `json:"loop_id"`
	Payload map[string]any `json:"payload"`
}

// BlockEventBroadcaster distribui eventos SSE `block.updated` em tempo real por userID.
type BlockEventBroadcaster struct {
	mu   sync.RWMutex
	subs map[string]map[chan BlockSSEEvent]struct{}
}

// NewBlockEventBroadcaster instancia o hub leve de eventos SSE para a Home.
func NewBlockEventBroadcaster() *BlockEventBroadcaster {
	return &BlockEventBroadcaster{
		subs: make(map[string]map[chan BlockSSEEvent]struct{}),
	}
}

// Emit publica um evento `block.updated` para todos os clientes conectados daquele usuário.
func (b *BlockEventBroadcaster) Emit(userID, loopID, eventType string, payload map[string]any) {
	if b == nil || userID == "" {
		return
	}
	evt := BlockSSEEvent{
		Event:   eventType,
		LoopID:  loopID,
		Payload: payload,
	}
	b.mu.RLock()
	clients := b.subs[userID]
	for ch := range clients {
		select {
		case ch <- evt:
		default:
		}
	}
	b.mu.RUnlock()
}

// Subscribe registra um canal bufferizado para um usuário e retorna função de cancelamento.
func (b *BlockEventBroadcaster) Subscribe(userID string) (<-chan BlockSSEEvent, func()) {
	ch := make(chan BlockSSEEvent, 16)
	b.mu.Lock()
	if b.subs[userID] == nil {
		b.subs[userID] = make(map[chan BlockSSEEvent]struct{})
	}
	b.subs[userID][ch] = struct{}{}
	b.mu.Unlock()

	return ch, func() {
		b.mu.Lock()
		if set := b.subs[userID]; set != nil {
			delete(set, ch)
			if len(set) == 0 {
				delete(b.subs, userID)
			}
		}
		b.mu.Unlock()
		close(ch)
	}
}

// ServeHTTP expõe GET /api/v1/feed/stream via Server-Sent Events.
func (b *BlockEventBroadcaster) ServeStream(userIDFrom UserIDExtractor) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		uid := ""
		if userIDFrom != nil {
			uid = userIDFrom(r)
		}
		if uid == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
			return
		}
		flusher, ok := w.(http.Flusher)
		if !ok {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "streaming unsupported"})
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")
		w.WriteHeader(http.StatusOK)
		flusher.Flush()

		ch, unsub := b.Subscribe(uid)
		defer unsub()

		keepAlive := time.NewTicker(25 * time.Second)
		defer keepAlive.Stop()

		for {
			select {
			case <-r.Context().Done():
				return
			case evt := <-ch:
				data, _ := json.Marshal(evt.Payload)
				_, _ = fmt.Fprintf(w, "event: %s\ndata: %s\n\n", evt.Event, string(data))
				flusher.Flush()
			case <-keepAlive.C:
				_, _ = fmt.Fprint(w, ": ping\n\n")
				flusher.Flush()
			}
		}
	}
}
