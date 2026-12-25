package slack

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/catalog/connectors"
	"github.com/andrevmp/vito/backend/internal/integrations/restengine"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/gorilla/websocket"
)

type spySlackEngine struct {
	reply string
}

func (s *spySlackEngine) Run(_ context.Context, req domain.UnifiedAssistantRequest) (*domain.UnifiedAssistantResponse, error) {
	return &domain.UnifiedAssistantResponse{
		ThreadID: req.ThreadID,
		Text:     s.reply,
	}, nil
}

func (s *spySlackEngine) RunStream(ctx context.Context, req domain.UnifiedAssistantRequest, _ func(ai.StreamDelta) error) (*domain.UnifiedAssistantResponse, error) {
	return s.Run(ctx, req)
}

func TestSlackToolsetAndSocketModeMention(t *testing.T) {
	manifests, err := restengine.LoadManifests(connectors.ConnectorFS)
	if err != nil {
		t.Fatal(err)
	}
	var slackManifest *restengine.ConnectorManifest
	for _, m := range manifests {
		if m.ProviderKey == "slack" {
			slackManifest = m
			break
		}
	}
	if slackManifest == nil {
		t.Fatal("manifesto slack.json não encontrado")
	}

	var mu sync.Mutex
	var calls []string
	var gotAck string
	doneMention := make(chan struct{})
	upgrader := websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}

	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/apps.connections.open":
			wsURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws"
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"ok":true,"url":"` + wsURL + `"}`))
		case "/ws":
			conn, uErr := upgrader.Upgrade(w, r, nil)
			if uErr != nil {
				return
			}
			defer conn.Close()
			_ = conn.WriteJSON(map[string]any{
				"envelope_id": "env-1",
				"type":        "events_api",
				"payload": map[string]any{
					"event": map[string]any{
						"type":    "app_mention",
						"channel": "C123",
						"text":    "<@VITO> qual meu próximo compromisso?",
						"ts":      "1700000.100",
					},
				},
			})
			var ack map[string]string
			if conn.ReadJSON(&ack) == nil {
				mu.Lock()
				gotAck = ack["envelope_id"]
				mu.Unlock()
			}
			<-doneMention
		case "/reactions.add":
			mu.Lock()
			calls = append(calls, "reactions.add")
			mu.Unlock()
			_, _ = w.Write([]byte(`{"ok":true}`))
		case "/chat.postMessage":
			mu.Lock()
			calls = append(calls, "chat.postMessage")
			mu.Unlock()
			_, _ = w.Write([]byte(`{"ok":true}`))
			select {
			case <-doneMention:
			default:
				close(doneMention)
			}
		case "/conversations.history":
			_, _ = w.Write([]byte(`{"ok":true,"messages":[{"text":"Deploy ok"}]}`))
		}
	}))
	defer srv.Close()

	slackManifest.BaseURL = srv.URL

	db, err := database.Open(filepath.Join(t.TempDir(), "slack.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-s', 'S', 's@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)

	vaultSvc := vault.NewVaultService(vault.NewVaultRepository(db), vault.NewProviderRegistry(), "test-secret-key-at-least-32-bytes-long")
	_, err = vaultSvc.SaveSecretAccount(context.Background(), "u-s", vault.SaveSecretAccountInput{
		ProviderKey: "slack",
		Secrets:     map[string]string{"bot_token": "xoxb-123", "app_token": "xapp-456"},
	})
	if err != nil {
		t.Fatal(err)
	}

	ts := NewSlackToolset(slackManifest, vaultSvc, srv.Client())
	isWRead, _, _ := ts.IsWriteOperation("slack_read_channel", nil)
	isWPost, _, prevPost := ts.IsWriteOperation("slack_post_message", json.RawMessage(`{"channel":"C123","text":"oi"}`))
	if isWRead || !isWPost || prevPost["always_ask"] != true {
		t.Fatalf("classificação inesperada: read=%v post=%v prev=%v", isWRead, isWPost, prevPost)
	}
	readRes, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u-s"}, "slack_read_channel", json.RawMessage(`{"channel":"C123"}`))
	if err != nil || !strings.Contains(readRes.SummaryForLLM, "Deploy ok") {
		t.Fatalf("slack_read_channel falhou: res=%#v err=%v", readRes, err)
	}

	worker := NewSlackSocketWorker(vaultSvc, &spySlackEngine{reply: "Você tem Daily às 10h."}, srv.Client())
	worker.SetBaseURL(srv.URL)

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	go func() {
		<-doneMention
		cancel()
	}()
	_ = worker.RunOnce(ctx, "u-s")

	mu.Lock()
	defer mu.Unlock()
	if gotAck != "env-1" {
		t.Fatalf("esperava ack env-1 no Socket Mode, veio %q", gotAck)
	}
	if len(calls) < 2 || calls[0] != "reactions.add" || calls[1] != "chat.postMessage" {
		t.Fatalf("esperava reactions.add (:eyes:) seguido de chat.postMessage, veio %#v", calls)
	}
}
