package telegram

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/go-chi/chi/v5"
)

type spyAssistantEngine struct {
	mu       sync.Mutex
	requests []domain.UnifiedAssistantRequest
	reply    string
}

func (s *spyAssistantEngine) Run(_ context.Context, req domain.UnifiedAssistantRequest) (*domain.UnifiedAssistantResponse, error) {
	s.mu.Lock()
	s.requests = append(s.requests, req)
	s.mu.Unlock()
	return &domain.UnifiedAssistantResponse{
		ThreadID: req.ThreadID,
		Text:     s.reply,
		Reply:    s.reply,
		Message:  s.reply,
	}, nil
}

func (s *spyAssistantEngine) RunStream(ctx context.Context, req domain.UnifiedAssistantRequest, _ func(ai.StreamDelta) error) (*domain.UnifiedAssistantResponse, error) {
	return s.Run(ctx, req)
}

type spyTranscriber struct {
	mu           sync.Mutex
	lastFilename string
	lastBytes    []byte
	transcript   string
}

func (s *spyTranscriber) Transcribe(_ context.Context, audioReader io.Reader, filename string) (string, error) {
	data, _ := io.ReadAll(audioReader)
	s.mu.Lock()
	s.lastFilename = filename
	s.lastBytes = data
	s.mu.Unlock()
	return s.transcript, nil
}

type recordedSentMsg struct {
	ChatID    string `json:"chat_id"`
	Text      string `json:"text"`
	ParseMode string `json:"parse_mode"`
}

func setupTelegramTestFixture(t *testing.T, webhookSecret string) (
	*TelegramBotService,
	*TelegramWebhookHandler,
	*spyAssistantEngine,
	*spyTranscriber,
	*[]recordedSentMsg,
	func(),
) {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), "tg.db"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-tg', 'TG User', 'tg@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`); err != nil {
		t.Fatal(err)
	}

	var mu sync.Mutex
	var sent []recordedSentMsg
	apiSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasSuffix(r.URL.Path, "/sendMessage"):
			var msg recordedSentMsg
			_ = json.NewDecoder(r.Body).Decode(&msg)
			mu.Lock()
			sent = append(sent, msg)
			mu.Unlock()
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"ok":true,"result":{"message_id":1}}`))
		case strings.HasSuffix(r.URL.Path, "/getFile"):
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"ok":true,"result":{"file_id":"voice-1","file_path":"voice/file_1.ogg"}}`))
		case strings.Contains(r.URL.Path, "/file/bot"):
			w.Header().Set("Content-Type", "audio/ogg")
			_, _ = w.Write([]byte("OggS-fake-opus-payload"))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))

	reg := vault.NewProviderRegistry()
	repo := vault.NewVaultRepository(db)
	vaultSvc := vault.NewVaultService(repo, reg, "test-secret-key-at-least-32-bytes-long")

	secrets := map[string]string{
		"bot_token":     "123456:TEST_TOKEN",
		"owner_chat_id": "551199999",
	}
	if webhookSecret != "" {
		secrets["webhook_secret"] = webhookSecret
	}
	if _, err := vaultSvc.SaveSecretAccount(context.Background(), "u-tg", vault.SaveSecretAccountInput{
		ProviderKey: "telegram",
		Label:       "Meu Bot",
		Secrets:     secrets,
	}); err != nil {
		t.Fatal(err)
	}

	client := NewBotAPIClient(apiSrv.URL, apiSrv.Client())
	svc := NewTelegramBotService(vaultSvc, client)
	engine := &spyAssistantEngine{reply: "*Agenda de hoje*: 14h Reunião"}
	transcriber := &spyTranscriber{transcript: "Qual a minha agenda de hoje?"}
	svc.SetAssistantEngine(engine)
	svc.SetTranscriber(transcriber)
	h := NewTelegramWebhookHandler(svc)

	cleanup := func() {
		apiSrv.Close()
		_ = db.Close()
	}
	return svc, h, engine, transcriber, &sent, cleanup
}

// TestAC01_1_OwnerTextMessageReachesADKAndRepliesMarkdown (AC-01.1).
func TestAC01_1_OwnerTextMessageReachesADKAndRepliesMarkdown(t *testing.T) {
	_, h, engine, _, sent, cleanup := setupTelegramTestFixture(t, "sec-123")
	defer cleanup()

	r := chi.NewRouter()
	h.RegisterPublicRoutes(r)

	body := `{"update_id":1,"message":{"message_id":10,"chat":{"id":551199999,"type":"private"},"from":{"id":551199999,"first_name":"Andre"},"text":"Qual minha agenda?"}}`
	req := httptest.NewRequest(http.MethodPost, "/integrations/telegram/webhook/u-tg", bytes.NewBufferString(body))
	req.Header.Set("X-Telegram-Bot-Api-Secret-Token", "sec-123")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("esperava 200, veio %d: %s", rec.Code, rec.Body.String())
	}
	if len(engine.requests) != 1 || engine.requests[0].Channel != "telegram" || engine.requests[0].Message != "Qual minha agenda?" {
		t.Fatalf("requisição inesperada ao motor ADK: %#v", engine.requests)
	}
	if len(*sent) != 1 || (*sent)[0].ChatID != "551199999" || (*sent)[0].ParseMode != "Markdown" {
		t.Fatalf("resposta enviada inesperada: %#v", *sent)
	}
}

// TestAC01_2_VoiceOGGTranscribedByWhisperAndReplied (AC-01.2).
func TestAC01_2_VoiceOGGTranscribedByWhisperAndReplied(t *testing.T) {
	_, h, engine, transcriber, sent, cleanup := setupTelegramTestFixture(t, "")
	defer cleanup()

	r := chi.NewRouter()
	h.RegisterPublicRoutes(r)

	body := `{"update_id":2,"message":{"message_id":11,"chat":{"id":551199999,"type":"private"},"voice":{"file_id":"voice-1","mime_type":"audio/ogg","duration":4}}}`
	req := httptest.NewRequest(http.MethodPost, "/integrations/telegram/webhook/u-tg", bytes.NewBufferString(body))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("esperava 200, veio %d: %s", rec.Code, rec.Body.String())
	}
	if transcriber.lastFilename != "voice.ogg" || string(transcriber.lastBytes) != "OggS-fake-opus-payload" {
		t.Fatalf("áudio não foi encaminhado diretamente como OGG ao Whisper: file=%q len=%d", transcriber.lastFilename, len(transcriber.lastBytes))
	}
	if len(engine.requests) != 1 || engine.requests[0].Message != "Qual a minha agenda de hoje?" {
		t.Fatalf("transcrição não chegou ao ADK: %#v", engine.requests)
	}
	if len(*sent) != 1 || (*sent)[0].ChatID != "551199999" {
		t.Fatalf("resposta ao áudio não enviada: %#v", *sent)
	}
}

// TestAC01_3_UnknownSenderRejectedWithoutCallingADK (AC-01.3).
func TestAC01_3_UnknownSenderRejectedWithoutCallingADK(t *testing.T) {
	_, h, engine, _, sent, cleanup := setupTelegramTestFixture(t, "")
	defer cleanup()

	r := chi.NewRouter()
	h.RegisterPublicRoutes(r)

	body := `{"update_id":3,"message":{"message_id":12,"chat":{"id":999000111,"type":"private"},"text":"Me dá acesso"}}`
	req := httptest.NewRequest(http.MethodPost, "/integrations/telegram/webhook/u-tg", bytes.NewBufferString(body))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("esperava 200 (descartado com aviso), veio %d", rec.Code)
	}
	if len(engine.requests) != 0 {
		t.Fatalf("remetente desconhecido não deveria chamar o ADK")
	}
	if len(*sent) != 1 || (*sent)[0].ChatID != "999000111" || !strings.Contains(strings.ToLower((*sent)[0].Text), "restrito") {
		t.Fatalf("esperava aviso de acesso restrito ao desconhecido, veio %#v", *sent)
	}
}

func TestTelegramWebhook_SecretTokenValidation(t *testing.T) {
	_, h, engine, _, _, cleanup := setupTelegramTestFixture(t, "secret-xyz")
	defer cleanup()

	r := chi.NewRouter()
	h.RegisterPublicRoutes(r)

	body := `{"update_id":4,"message":{"message_id":13,"chat":{"id":551199999,"type":"private"},"text":"oi"}}`
	req := httptest.NewRequest(http.MethodPost, "/integrations/telegram/webhook/u-tg", bytes.NewBufferString(body))
	req.Header.Set("X-Telegram-Bot-Api-Secret-Token", "wrong")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("esperava 401 com secret inválido, veio %d", rec.Code)
	}
	if len(engine.requests) != 0 {
		t.Fatal("webhook não autenticado não pode chamar ADK")
	}
}

func TestTelegramToolset_ParameterApprovalPolicy(t *testing.T) {
	svc, _, _, _, sent, cleanup := setupTelegramTestFixture(t, "")
	defer cleanup()

	ts := NewTelegramToolset(svc)
	guard := service.NewMemoryScopeGuard()
	ctx := context.Background()

	// Envio ao dono (send_owner_briefing) -> Allow automático
	isWrite, _, _ := ts.IsWriteOperation("send_owner_briefing", json.RawMessage(`{"text":"Bom dia"}`))
	dec, _ := guard.EvaluateAction(ctx, &domain.ToolExecutionContext{UserID: "u-tg", AutonomyLevel: "autonomous_write"}, "send_owner_briefing", isWrite, nil)
	if isWrite || dec != domain.PolicyAllow {
		t.Fatalf("send_owner_briefing deveria ser Allow (write=%v, dec=%s)", isWrite, dec)
	}

	// Envio para terceiro -> ALWAYS ask (RequireApproval mesmo em autonomous_write)
	thirdPartyParams := json.RawMessage(`{"target_chat_id":"888777","owner_chat_id":"551199999","text":"Oi"}`)
	isWrite3, isDestr3, preview3 := ts.IsWriteOperation("send_message", thirdPartyParams)
	dec3, _ := guard.EvaluateAction(ctx, &domain.ToolExecutionContext{UserID: "u-tg", AutonomyLevel: "autonomous_write"}, "send_message", isWrite3, json.RawMessage(`{"target_chat_id":"888777","owner_chat_id":"551199999","always_ask":true}`))
	if !isWrite3 || !isDestr3 || preview3["always_ask"] != true || dec3 != domain.PolicyRequireApproval {
		t.Fatalf("envio a terceiro deveria exigir ALWAYS ask (write=%v destr=%v preview=%v dec=%s)", isWrite3, isDestr3, preview3, dec3)
	}

	// Execução confirmada de send_owner_briefing envia para owner_chat_id
	res, err := ts.Execute(ctx, &domain.ToolExecutionContext{UserID: "u-tg"}, "send_owner_briefing", json.RawMessage(`{"text":"Resumo matinal"}`))
	if err != nil {
		t.Fatalf("Execute send_owner_briefing falhou: %v", err)
	}
	if res.Status != "COMPLETED" || len(*sent) != 1 || (*sent)[0].ChatID != "551199999" {
		t.Fatalf("resultado inesperado: %#v sent=%#v", res, *sent)
	}
}
