package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/ai/turns"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
)

// TurnsHandler expõe retomada SSE (Last-Event-ID) e cancelamento explícito de turnos resilientes.
type TurnsHandler struct {
	mgr *turns.Manager
}

// NewTurnsHandler cria o handler HTTP de turnos resilientes.
func NewTurnsHandler(mgr *turns.Manager) *TurnsHandler {
	return &TurnsHandler{mgr: mgr}
}

// Stream serve GET /api/v1/chat/turns/{turn_id}/stream com replay determinístico por Last-Event-ID.
func (h *TurnsHandler) Stream(w http.ResponseWriter, r *http.Request) {
	if h == nil || h.mgr == nil {
		writeJSONError(w, http.StatusServiceUnavailable, "turns manager indisponível")
		return
	}
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(userID) == "" {
		writeJSONError(w, http.StatusUnauthorized, "usuário não autenticado")
		return
	}
	turnID := strings.TrimSpace(chi.URLParam(r, "turn_id"))
	turn, ok := h.mgr.Get(turnID)
	if !ok {
		writeJSONError(w, http.StatusNotFound, "turno não encontrado")
		return
	}
	if turn.UserID != "" && turn.UserID != userID {
		writeJSONError(w, http.StatusForbidden, "acesso negado ao turno")
		return
	}

	var lastSeq int64
	rawLast := strings.TrimSpace(r.Header.Get("Last-Event-ID"))
	if rawLast == "" {
		rawLast = strings.TrimSpace(r.URL.Query().Get("last_event_id"))
	}
	if rawLast != "" {
		if parsed, err := strconv.ParseInt(rawLast, 10, 64); err == nil && parsed > 0 {
			lastSeq = parsed
		}
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		writeJSONError(w, http.StatusInternalServerError, "streaming SSE não suportado")
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	replay, live, unsub := turn.ReplayAndSubscribe(lastSeq)
	defer unsub()

	for _, ev := range replay {
		_, _ = fmt.Fprintf(w, "id: %d\nevent: %s\ndata: %s\n\n", ev.Seq, ev.Event, ev.Data)
		flusher.Flush()
	}
	if live == nil {
		return
	}
	for {
		select {
		case <-r.Context().Done():
			return
		case ev, open := <-live:
			if !open {
				return
			}
			_, _ = fmt.Fprintf(w, "id: %d\nevent: %s\ndata: %s\n\n", ev.Seq, ev.Event, ev.Data)
			flusher.Flush()
		}
	}
}

// Cancel serve POST /api/v1/chat/turns/{turn_id}/cancel.
func (h *TurnsHandler) Cancel(w http.ResponseWriter, r *http.Request) {
	if h == nil || h.mgr == nil {
		writeJSONError(w, http.StatusServiceUnavailable, "turns manager indisponível")
		return
	}
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(userID) == "" {
		writeJSONError(w, http.StatusUnauthorized, "usuário não autenticado")
		return
	}
	turnID := strings.TrimSpace(chi.URLParam(r, "turn_id"))
	turn, ok := h.mgr.Get(turnID)
	if !ok {
		writeJSONError(w, http.StatusNotFound, "turno não encontrado")
		return
	}
	if turn.UserID != "" && turn.UserID != userID {
		writeJSONError(w, http.StatusForbidden, "acesso negado ao turno")
		return
	}
	if err := h.mgr.Cancel(turnID); err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]string{"status": turns.StatusCancelled, "turn_id": turnID})
}
