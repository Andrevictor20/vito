package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/ai/turns"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
)

func TestTurnsHandler_SSEReplayAndCancel(t *testing.T) {
	mgr := turns.NewManager(5 * time.Second)
	mgr.Start("turn_abc", "u1", "c1", func(_ context.Context, emit func(event, data string)) error {
		emit("tool.progress", "Checando Google Agenda...")
		emit("token", "Resposta completa")
		return nil
	})
	// Aguarda encerramento rápido
	time.Sleep(50 * time.Millisecond)

	h := NewTurnsHandler(mgr)
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			ctx := context.WithValue(req.Context(), middleware.UserIDKey, "u1")
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})
	r.Get("/api/v1/chat/turns/{turn_id}/stream", h.Stream)
	r.Post("/api/v1/chat/turns/{turn_id}/cancel", h.Cancel)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/chat/turns/turn_abc/stream", nil)
	req.Header.Set("Last-Event-ID", "1")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("esperava 200, veio %d (%s)", rec.Code, rec.Body.String())
	}
	body := rec.Body.String()
	if strings.Contains(body, "Checando Google Agenda") {
		t.Fatalf("replay não deveria repetir seq=1: %s", body)
	}
	if !strings.Contains(body, "id: 2") || !strings.Contains(body, "Resposta completa") {
		t.Fatalf("replay deveria incluir seq=2: %s", body)
	}
}
