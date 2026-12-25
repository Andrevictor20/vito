package slack

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/gorilla/websocket"
)

const defaultSlackAPIBase = "https://slack.com/api"

// SlackSocketWorker mantém conexão Socket Mode (wss://) para responder a menções @vito sem portas abertas.
type SlackSocketWorker struct {
	vaultSvc   *vault.VaultService
	engine     service.AssistantEngine
	baseURL    string
	httpClient *http.Client
}

// NewSlackSocketWorker cria o worker Socket Mode do Slack.
func NewSlackSocketWorker(vaultSvc *vault.VaultService, engine service.AssistantEngine, client *http.Client) *SlackSocketWorker {
	if client == nil {
		client = httpx.ClientWithTimeout(15 * time.Second)
	}
	return &SlackSocketWorker{
		vaultSvc:   vaultSvc,
		engine:     engine,
		baseURL:    defaultSlackAPIBase,
		httpClient: client,
	}
}

// SetBaseURL sobrescreve a URL da Slack Web API (útil em testes).
func (w *SlackSocketWorker) SetBaseURL(u string) {
	if strings.TrimSpace(u) != "" {
		w.baseURL = strings.TrimRight(u, "/")
	}
}

// OpenSocketURL solicita uma URL WebSocket wss:// temporária via apps.connections.open.
func (w *SlackSocketWorker) OpenSocketURL(ctx context.Context, appToken string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, w.baseURL+"/apps.connections.open", bytes.NewReader([]byte("{}")))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(appToken))
	req.Header.Set("Content-Type", "application/json")

	resp, err := w.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	var parsed struct {
		OK    bool   `json:"ok"`
		URL   string `json:"url"`
		Error string `json:"error"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return "", err
	}
	if !parsed.OK || parsed.URL == "" {
		return "", fmt.Errorf("apps.connections.open falhou: %s", parsed.Error)
	}
	return parsed.URL, nil
}

// RunOnce conecta ao WebSocket do Slack para o usuário e processa eventos até o contexto ser cancelado.
func (w *SlackSocketWorker) RunOnce(ctx context.Context, userID string) error {
	if w.vaultSvc == nil {
		return fmt.Errorf("vault não configurado")
	}
	creds, err := w.vaultSvc.GetDecryptedCredentials(ctx, userID, "slack")
	if err != nil {
		return err
	}
	botToken := strings.TrimSpace(creds["bot_token"])
	appToken := strings.TrimSpace(creds["app_token"])
	if botToken == "" || appToken == "" {
		return fmt.Errorf("bot_token e app_token são obrigatórios para Slack Socket Mode")
	}

	wsURL, err := w.OpenSocketURL(ctx, appToken)
	if err != nil {
		return err
	}
	conn, _, err := websocket.DefaultDialer.DialContext(ctx, wsURL, nil)
	if err != nil {
		return err
	}
	defer conn.Close()

	go func() {
		<-ctx.Done()
		_ = conn.Close()
	}()

	for {
		_, msgBytes, readErr := conn.ReadMessage()
		if readErr != nil {
			if ctx.Err() != nil {
				return nil
			}
			return readErr
		}
		var env socketEnvelope
		if json.Unmarshal(msgBytes, &env) != nil {
			continue
		}
		if env.EnvelopeID != "" {
			_ = conn.WriteJSON(map[string]string{"envelope_id": env.EnvelopeID})
		}
		if env.Type == "events_api" && env.Payload.Event.Type == "app_mention" {
			_ = w.handleAppMention(ctx, userID, botToken, env.Payload.Event)
		}
	}
}

type socketEnvelope struct {
	EnvelopeID string `json:"envelope_id"`
	Type       string `json:"type"`
	Payload    struct {
		Event slackMentionEvent `json:"event"`
	} `json:"payload"`
}

type slackMentionEvent struct {
	Type     string `json:"type"`
	Channel  string `json:"channel"`
	Text     string `json:"text"`
	TS       string `json:"ts"`
	ThreadTS string `json:"thread_ts"`
}

func (w *SlackSocketWorker) handleAppMention(ctx context.Context, userID, botToken string, ev slackMentionEvent) error {
	_ = w.slackPost(ctx, botToken, "/reactions.add", map[string]any{
		"channel":   ev.Channel,
		"timestamp": ev.TS,
		"name":      "eyes",
	})

	if w.engine == nil {
		return fmt.Errorf("motor ADK não configurado no SlackSocketWorker")
	}
	threadTS := ev.ThreadTS
	if threadTS == "" {
		threadTS = ev.TS
	}
	resp, err := w.engine.Run(ctx, domain.UnifiedAssistantRequest{
		UserID:   userID,
		Channel:  "slack",
		ThreadID: "slack:" + ev.Channel + ":" + threadTS,
		Message:  strings.TrimSpace(ev.Text),
	})
	if err != nil {
		return err
	}
	reply := strings.TrimSpace(resp.Text)
	if reply == "" {
		reply = strings.TrimSpace(resp.Reply)
	}
	if reply == "" {
		reply = "Pronto."
	}
	return w.slackPost(ctx, botToken, "/chat.postMessage", map[string]any{
		"channel":   ev.Channel,
		"thread_ts": threadTS,
		"text":      reply,
	})
}

func (w *SlackSocketWorker) slackPost(ctx context.Context, botToken, path string, body any) error {
	encoded, _ := json.Marshal(body)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, w.baseURL+path, bytes.NewReader(encoded))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+botToken)
	req.Header.Set("Content-Type", "application/json")
	resp, err := w.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return fmt.Errorf("slack %s retornou HTTP %d", path, resp.StatusCode)
	}
	return nil
}
