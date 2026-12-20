package telegram

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/go-chi/chi/v5"
)

type mockTelegramServerState struct {
	mu               sync.Mutex
	getMeStatus      int
	setWebhookStatus int
	setWebhookURL    string
	setWebhookSecret string
	webhookInfoURL   string
	webhookInfoErr   string
	deleteCalled     int
	sent             []recordedSentMsg
}

func setupConnectTestEnv(t *testing.T) (*TelegramBotService, *vault.VaultService, *TelegramWebhookHandler, *spyAssistantEngine, *mockTelegramServerState, func()) {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), "tg_connect.db"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-pair', 'Pair User', 'pair@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`); err != nil {
		t.Fatal(err)
	}

	state := &mockTelegramServerState{
		getMeStatus:      http.StatusOK,
		setWebhookStatus: http.StatusOK,
	}

	apiSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case strings.HasSuffix(r.URL.Path, "/getMe"):
			if state.getMeStatus >= 400 {
				w.WriteHeader(state.getMeStatus)
				_, _ = w.Write([]byte(`{"ok":false,"description":"Unauthorized"}`))
				return
			}
			_, _ = w.Write([]byte(`{"ok":true,"result":{"id":999111,"username":"VitoTestBot","first_name":"Vito"}}`))
		case strings.HasSuffix(r.URL.Path, "/setWebhook"):
			if state.setWebhookStatus >= 400 {
				w.WriteHeader(state.setWebhookStatus)
				_, _ = w.Write([]byte(`{"ok":false,"description":"Bad webhook URL"}`))
				return
			}
			var body struct {
				URL         string `json:"url"`
				SecretToken string `json:"secret_token"`
			}
			_ = json.NewDecoder(r.Body).Decode(&body)
			state.mu.Lock()
			state.setWebhookURL = body.URL
			state.setWebhookSecret = body.SecretToken
			state.webhookInfoURL = body.URL
			state.mu.Unlock()
			_, _ = w.Write([]byte(`{"ok":true,"result":true}`))
		case strings.HasSuffix(r.URL.Path, "/getWebhookInfo"):
			state.mu.Lock()
			urlVal := state.webhookInfoURL
			errVal := state.webhookInfoErr
			state.mu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]any{
				"ok": true,
				"result": map[string]any{
					"url":                urlVal,
					"last_error_message": errVal,
				},
			})
		case strings.HasSuffix(r.URL.Path, "/deleteWebhook"):
			state.mu.Lock()
			state.deleteCalled++
			state.webhookInfoURL = ""
			state.mu.Unlock()
			_, _ = w.Write([]byte(`{"ok":true,"result":true}`))
		case strings.HasSuffix(r.URL.Path, "/sendMessage"):
			var msg recordedSentMsg
			_ = json.NewDecoder(r.Body).Decode(&msg)
			state.mu.Lock()
			state.sent = append(state.sent, msg)
			state.mu.Unlock()
			_, _ = w.Write([]byte(`{"ok":true,"result":{"message_id":1}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))

	reg := vault.NewProviderRegistry()
	repo := vault.NewVaultRepository(db)
	vaultSvc := vault.NewVaultService(repo, reg, "test-secret-key-at-least-32-bytes-long")
	client := NewBotAPIClient(apiSrv.URL, apiSrv.Client())
	svc := NewTelegramBotService(vaultSvc, client)
	svc.SetPublicBaseURL("https://vito.rasppi.cloud")
	vaultSvc.SetProviderHealthChecker("telegram", svc.ValidateCredentialsHealth)
	vaultSvc.SetBeforeDeleteHook("telegram", svc.CleanupBeforeDisconnect)

	engine := &spyAssistantEngine{reply: "Tudo certo por aqui!"}
	svc.SetAssistantEngine(engine)
	h := NewTelegramWebhookHandler(svc)

	return svc, vaultSvc, h, engine, state, func() {
		apiSrv.Close()
		_ = db.Close()
	}
}

func TestConnectBot_AutoWebhookAndPairingFlow(t *testing.T) {
	svc, vaultSvc, h, engine, state, cleanup := setupConnectTestEnv(t)
	defer cleanup()

	ctx := context.Background()
	res, err := svc.ConnectBot(ctx, "u-pair", "922025:VALID_TOKEN", "")
	if err != nil {
		t.Fatalf("ConnectBot falhou: %v", err)
	}
	if res.BotUsername != "VitoTestBot" || res.Paired || res.PairingCode == "" {
		t.Fatalf("resultado inesperado: %#v", res)
	}
	expectedWH := "https://vito.rasppi.cloud/api/v1/integrations/telegram/webhook/u-pair"
	if res.WebhookURL != expectedWH || state.setWebhookURL != expectedWH || len(state.setWebhookSecret) < 32 {
		t.Fatalf("webhook não configurado corretamente: res=%q got=%q secretLen=%d", res.WebhookURL, state.setWebhookURL, len(state.setWebhookSecret))
	}
	if !strings.HasPrefix(res.DeepLink, "https://t.me/VitoTestBot?start="+res.PairingCode) {
		t.Fatalf("deep_link inválido: %q", res.DeepLink)
	}

	// Antes do pareamento, health check deve acusar pendência de /start
	if status, hErr := vaultSvc.TestAccountHealth(ctx, res.AccountID, "u-pair"); hErr == nil || status != "error" {
		t.Fatalf("esperava health check pendente antes do /start, veio status=%q err=%v", status, hErr)
	}

	r := chi.NewRouter()
	h.RegisterPublicRoutes(r)

	// Pareamento inválido é recusado
	badBody := `{"update_id":10,"message":{"message_id":1,"chat":{"id":7536560942,"type":"private"},"text":"/start WRONGCODE"}}`
	badReq := httptest.NewRequest(http.MethodPost, "/integrations/telegram/webhook/u-pair", bytes.NewBufferString(badBody))
	badReq.Header.Set("X-Telegram-Bot-Api-Secret-Token", state.setWebhookSecret)
	badRec := httptest.NewRecorder()
	r.ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusOK {
		t.Fatalf("esperava 200 com aviso de código inválido, veio %d", badRec.Code)
	}
	cfgAfterBad, _ := svc.GetStoredAccountConfig(ctx, "u-pair")
	if cfgAfterBad.OwnerChatID != "" {
		t.Fatalf("código inválido não deveria parear: %#v", cfgAfterBad)
	}

	// Pareamento válido via /start <pairingCode>
	pairBody := `{"update_id":11,"message":{"message_id":2,"chat":{"id":7536560942,"type":"private"},"text":"/start ` + res.PairingCode + `"}}`
	pairReq := httptest.NewRequest(http.MethodPost, "/integrations/telegram/webhook/u-pair", bytes.NewBufferString(pairBody))
	pairReq.Header.Set("X-Telegram-Bot-Api-Secret-Token", state.setWebhookSecret)
	pairRec := httptest.NewRecorder()
	r.ServeHTTP(pairRec, pairReq)
	if pairRec.Code != http.StatusOK {
		t.Fatalf("esperava 200 no pareamento, veio %d: %s", pairRec.Code, pairRec.Body.String())
	}

	cfgPaired, err := svc.GetAccountConfig(ctx, "u-pair")
	if err != nil || cfgPaired.OwnerChatID != "7536560942" {
		t.Fatalf("pareamento não gravou owner_chat_id: err=%v cfg=%#v", err, cfgPaired)
	}

	// CheckStatus e TestAccountHealth agora devem estar 100% verdes
	st, err := svc.CheckStatus(ctx, "u-pair")
	if err != nil || !st.Connected || !st.Paired || !st.WebhookOK {
		t.Fatalf("status inesperado após pareamento: err=%v st=%#v", err, st)
	}
	if status, hErr := vaultSvc.TestAccountHealth(ctx, res.AccountID, "u-pair"); hErr != nil || status != "active" {
		t.Fatalf("health check deveria estar active após pareamento: status=%q err=%v", status, hErr)
	}

	// /start repetido do dono responde direto sem chamar ADK
	repeatBody := `{"update_id":12,"message":{"message_id":3,"chat":{"id":7536560942,"type":"private"},"text":"/start"}}`
	repeatReq := httptest.NewRequest(http.MethodPost, "/integrations/telegram/webhook/u-pair", bytes.NewBufferString(repeatBody))
	repeatReq.Header.Set("X-Telegram-Bot-Api-Secret-Token", state.setWebhookSecret)
	repeatRec := httptest.NewRecorder()
	r.ServeHTTP(repeatRec, repeatReq)
	if len(engine.requests) != 0 {
		t.Fatalf("/start já pareado não deveria chamar ADK, chamadas=%d", len(engine.requests))
	}

	// Mensagem normal do dono chega ao ADK; terceiro continua bloqueado
	msgBody := `{"update_id":13,"message":{"message_id":4,"chat":{"id":7536560942,"type":"private"},"text":"Bom dia"}}`
	msgReq := httptest.NewRequest(http.MethodPost, "/integrations/telegram/webhook/u-pair", bytes.NewBufferString(msgBody))
	msgReq.Header.Set("X-Telegram-Bot-Api-Secret-Token", state.setWebhookSecret)
	msgRec := httptest.NewRecorder()
	r.ServeHTTP(msgRec, msgReq)
	if len(engine.requests) != 1 || engine.requests[0].Message != "Bom dia" {
		t.Fatalf("mensagem do dono não chegou ao ADK: %#v", engine.requests)
	}

	strangerBody := `{"update_id":14,"message":{"message_id":5,"chat":{"id":111222333,"type":"private"},"text":"Oi"}}`
	strangerReq := httptest.NewRequest(http.MethodPost, "/integrations/telegram/webhook/u-pair", bytes.NewBufferString(strangerBody))
	strangerReq.Header.Set("X-Telegram-Bot-Api-Secret-Token", state.setWebhookSecret)
	strangerRec := httptest.NewRecorder()
	r.ServeHTTP(strangerRec, strangerReq)
	if len(engine.requests) != 1 {
		t.Fatalf("terceiro não deveria chamar ADK, chamadas=%d", len(engine.requests))
	}

	// Erro de webhook deve ser detectado no CheckStatus e TestAccountHealth
	state.mu.Lock()
	state.webhookInfoErr = "Wrong response from the webhook: 502 Bad Gateway"
	state.mu.Unlock()
	stErr, _ := svc.CheckStatus(ctx, "u-pair")
	if stErr.WebhookOK || !strings.Contains(stErr.WebhookError, "502") {
		t.Fatalf("CheckStatus deveria reportar erro de webhook: %#v", stErr)
	}
	if _, hErr := vaultSvc.TestAccountHealth(ctx, res.AccountID, "u-pair"); hErr == nil {
		t.Fatal("TestAccountHealth deveria falhar quando last_error_message está preenchido")
	}

	// DeleteAccount aciona deleteWebhook automaticamente
	if err := vaultSvc.DeleteAccount(ctx, res.AccountID, "u-pair"); err != nil {
		t.Fatalf("DeleteAccount falhou: %v", err)
	}
	if state.deleteCalled != 1 {
		t.Fatalf("esperava 1 chamada a deleteWebhook, veio %d", state.deleteCalled)
	}
}

func TestConnectBot_InvalidTokenAndWebhookFailure(t *testing.T) {
	svc, vaultSvc, _, _, state, cleanup := setupConnectTestEnv(t)
	defer cleanup()
	ctx := context.Background()

	state.getMeStatus = http.StatusUnauthorized
	if _, err := svc.ConnectBot(ctx, "u-pair", "bad-token", ""); err == nil || !strings.Contains(err.Error(), "inválido") {
		t.Fatalf("esperava erro de token inválido, veio: %v", err)
	}

	state.getMeStatus = http.StatusOK
	state.setWebhookStatus = http.StatusBadRequest
	if _, err := svc.ConnectBot(ctx, "u-pair", "good-token", ""); err == nil || !strings.Contains(err.Error(), "webhook") {
		t.Fatalf("esperava erro de webhook, veio: %v", err)
	}

	accs, err := vaultSvc.ListAccounts(ctx, "u-pair")
	if err != nil || len(accs) != 0 {
		t.Fatalf("não deveria salvar conta no vault após falha de conexão: err=%v len=%d", err, len(accs))
	}
}

func TestConnectBot_ExpiredPairingCodeRejected(t *testing.T) {
	svc, vaultSvc, _, _, state, cleanup := setupConnectTestEnv(t)
	defer cleanup()
	ctx := context.Background()

	if _, err := vaultSvc.SaveSecretAccount(ctx, "u-pair", vault.SaveSecretAccountInput{
		ProviderKey: "telegram",
		Label:       "Padrão",
		Secrets: map[string]string{
			"bot_token":          "tok-exp",
			"webhook_secret":     "sec-exp",
			"pairing_code":       "EXPCODE123",
			"pairing_expires_at": time.Now().UTC().Add(-1 * time.Minute).Format(time.RFC3339),
		},
	}); err != nil {
		t.Fatal(err)
	}

	err := svc.HandleWebhookUpdate(ctx, "u-pair", "sec-exp", TelegramUpdate{
		UpdateID: 99,
		Message: &TelegramMessage{
			MessageID: 1,
			Chat:      TelegramChat{ID: 7536560942, Type: "private"},
			Text:      "/start EXPCODE123",
		},
	})
	if err != nil {
		t.Fatalf("HandleWebhookUpdate falhou: %v", err)
	}
	cfg, _ := svc.GetStoredAccountConfig(ctx, "u-pair")
	if cfg.OwnerChatID != "" {
		t.Fatalf("código expirado não deveria parear: %#v", cfg)
	}
	if len(state.sent) == 0 || !strings.Contains(strings.ToLower(state.sent[0].Text), "expirado") {
		t.Fatalf("esperava aviso de código expirado, veio %#v", state.sent)
	}
}
