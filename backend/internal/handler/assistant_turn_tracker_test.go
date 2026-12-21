package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
)

type fakeDetachEngine struct {
	startedCh chan struct{}
	releaseCh chan struct{}
	doneCh    chan error
}

func (f *fakeDetachEngine) Run(_ context.Context, _ domain.UnifiedAssistantRequest) (*domain.UnifiedAssistantResponse, error) {
	return nil, nil
}

func (f *fakeDetachEngine) RunStream(ctx context.Context, req domain.UnifiedAssistantRequest, onDelta func(ai.StreamDelta) error) (*domain.UnifiedAssistantResponse, error) {
	close(f.startedCh)
	<-f.releaseCh
	if err := ctx.Err(); err != nil {
		f.doneCh <- err
		return nil, err
	}
	if onDelta != nil {
		_ = onDelta(ai.StreamDelta{Type: "text", TextDelta: "Resposta em background"})
	}
	f.doneCh <- nil
	return &domain.UnifiedAssistantResponse{
		ThreadID: req.ThreadID,
		Text:     "Resposta final completa em segundo plano!",
		Reply:    "Resposta final completa em segundo plano!",
	}, nil
}

type fakePushRecorder struct {
	mu     sync.Mutex
	calls  int
	title  string
	body   string
	userID string
	data   map[string]interface{}
}

func (p *fakePushRecorder) SendPushToUser(userID, title, body, _ string, data map[string]interface{}) (int, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.calls++
	p.userID = userID
	p.title = title
	p.body = body
	p.data = data
	return 1, nil
}

func TestStream_ContinuesInBackgroundAndNotifiesOnDisconnect(t *testing.T) {
	eng := &fakeDetachEngine{
		startedCh: make(chan struct{}),
		releaseCh: make(chan struct{}),
		doneCh:    make(chan error, 1),
	}
	push := &fakePushRecorder{}
	h := NewAssistantStreamHandler(eng)
	h.SetPushNotifier(push)

	reqCtx, cancelReq := context.WithCancel(context.Background())
	body, _ := json.Marshal(domain.UnifiedAssistantRequest{
		ThreadID: "conv-bg-1",
		Message:  "teste background",
	})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/assistant/chat/stream", bytes.NewReader(body)).WithContext(
		context.WithValue(reqCtx, middleware.UserIDKey, "user-bg"),
	)
	rec := httptest.NewRecorder()

	handlerDone := make(chan struct{})
	go func() {
		h.Stream(rec, req)
		close(handlerDone)
	}()

	<-eng.startedCh
	// Simula usuário saindo do app ("Software caused connection abort")
	cancelReq()
	select {
	case <-handlerDone:
	case <-time.After(2 * time.Second):
		t.Fatal("Stream handler não encerrou após desconexão do cliente")
	}

	// Libera a conclusão do motor em segundo plano
	close(eng.releaseCh)
	if err := <-eng.doneCh; err != nil {
		t.Fatalf("motor ADK foi cancelado junto com o socket HTTP: %v", err)
	}

	// Aguarda marcação done e envio assíncrono da push notification
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		st := h.turnTracker.get("user-bg", "conv-bg-1")
		push.mu.Lock()
		calls := push.calls
		push.mu.Unlock()
		if st.Status == "done" && calls >= 1 {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}

	statusReq := httptest.NewRequest(http.MethodGet, "/api/v1/assistant/chat/status?thread_id=conv-bg-1", nil).WithContext(
		context.WithValue(context.Background(), middleware.UserIDKey, "user-bg"),
	)
	statusRec := httptest.NewRecorder()
	h.TurnStatus(statusRec, statusReq)
	if statusRec.Code != http.StatusOK {
		t.Fatalf("TurnStatus retornou %d", statusRec.Code)
	}
	var statusResp ActiveChatTurnStatus
	if err := json.Unmarshal(statusRec.Body.Bytes(), &statusResp); err != nil {
		t.Fatal(err)
	}
	if statusResp.Status != "done" || statusResp.Response == nil || statusResp.Response.Text != "Resposta final completa em segundo plano!" {
		t.Fatalf("status inesperado após background: %#v", statusResp)
	}

	push.mu.Lock()
	defer push.mu.Unlock()
	if push.calls != 1 || push.userID != "user-bg" || push.data["thread_id"] != "conv-bg-1" || push.data["type"] != "chat_turn_done" {
		t.Fatalf("push notification inesperada: calls=%d uid=%q data=%#v", push.calls, push.userID, push.data)
	}
}

func TestTruncatePushPreview_StripsMarkdownBeforeTruncating(t *testing.T) {
	raw := "Aqui está o resumo dos seus canais no Slack e do repositório **Vito** no GitHub:\n\n### 📦 Repositório GitHub (`Andrevmp/vito`)\n- **Commit:** `8528fce`"
	got := truncatePushPreview(raw, 110)
	for _, forbidden := range []string{"**", "###", "`"} {
		if strings.Contains(got, forbidden) {
			t.Errorf("preview ainda contém markdown %q: %q", forbidden, got)
		}
	}
	if !strings.Contains(got, "Andrevmp/v") {
		t.Errorf("esperava que a remoção do markdown liberasse espaço para Andrevmp/v: %q", got)
	}
	if full := truncatePushPreview(raw, 160); !strings.Contains(full, "Andrevmp/vito") || strings.Contains(full, "**") || strings.Contains(full, "###") || strings.Contains(full, "`") {
		t.Errorf("preview completo inesperado: %q", full)
	}
}
