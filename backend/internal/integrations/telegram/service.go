package telegram

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"log"
	"strconv"
	"strings"
	"sync"
	"time"

	aivoice "github.com/andrevmp/vito/backend/internal/ai/voice"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/textformat"
)

var (
	ErrTelegramNotConfigured = errors.New("conta Telegram não conectada no cofre")
	ErrInvalidWebhookSecret  = errors.New("secret token do webhook Telegram inválido")
)

// TelegramBotService orquestra mensagens inbound (texto e voz OGG), segurança owner_chat_id e envios outbound.
type TelegramBotService struct {
	mu            sync.RWMutex
	vaultSvc      *vault.VaultService
	client        *BotAPIClient
	engine        service.AssistantEngine
	transcriber   aivoice.AudioTranscriber
	publicBaseURL string
}

// NewTelegramBotService cria o serviço do Telegram conectado ao Vault.
func NewTelegramBotService(vaultSvc *vault.VaultService, client *BotAPIClient) *TelegramBotService {
	if client == nil {
		client = NewBotAPIClient("", nil)
	}
	return &TelegramBotService{
		vaultSvc: vaultSvc,
		client:   client,
	}
}

// SetAssistantEngine injeta o motor ADK v2 responsável pelo processamento conversacional.
func (s *TelegramBotService) SetAssistantEngine(engine service.AssistantEngine) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.engine = engine
}

// SetTranscriber injeta o transcritor Whisper para notas de voz OGG/Opus.
func (s *TelegramBotService) SetTranscriber(t aivoice.AudioTranscriber) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.transcriber = t
}

// GetAccountConfig lê e decifra as credenciais Telegram do usuário a partir do Vault.
func (s *TelegramBotService) GetAccountConfig(ctx context.Context, userID string) (*TelegramAccountConfig, error) {
	if s.vaultSvc == nil || strings.TrimSpace(userID) == "" {
		return nil, ErrTelegramNotConfigured
	}
	creds, err := s.vaultSvc.GetDecryptedCredentials(ctx, userID, "telegram")
	if err != nil {
		return nil, ErrTelegramNotConfigured
	}
	token := strings.TrimSpace(creds["bot_token"])
	ownerID := strings.TrimSpace(creds["owner_chat_id"])
	if token == "" || ownerID == "" {
		return nil, ErrTelegramNotConfigured
	}
	return &TelegramAccountConfig{
		UserID:        userID,
		BotToken:      token,
		OwnerChatID:   ownerID,
		WebhookSecret: strings.TrimSpace(creds["webhook_secret"]),
	}, nil
}

// HandleWebhookUpdate processa um update recebido via Webhook HTTPS ou Long Polling.
func (s *TelegramBotService) HandleWebhookUpdate(ctx context.Context, userID, secretHeader string, update TelegramUpdate) error {
	if update.Message == nil {
		return nil
	}
	cfg, err := s.resolveStoredAccountForUpdate(ctx, userID, secretHeader, update.Message.Chat.ID)
	if err != nil {
		return err
	}

	if cfg.WebhookSecret != "" {
		if subtle.ConstantTimeCompare([]byte(secretHeader), []byte(cfg.WebhookSecret)) != 1 {
			return ErrInvalidWebhookSecret
		}
	}

	incomingChatID := strconv.FormatInt(update.Message.Chat.ID, 10)
	text := strings.TrimSpace(update.Message.Text)
	if text == "" && update.Message.Caption != "" {
		text = strings.TrimSpace(update.Message.Caption)
	}

	if strings.HasPrefix(text, "/start") {
		fields := strings.Fields(text)
		cmd := fields[0]
		if cmd == "/start" || strings.HasPrefix(cmd, "/start@") {
			return s.handleStartPairing(ctx, cfg, incomingChatID, text)
		}
	}

	if cfg.OwnerChatID == "" {
		_ = s.client.SendMessage(
			ctx,
			cfg.BotToken,
			incomingChatID,
			"Bot aguardando pareamento. Abra o app Vito e toque em \"Abrir bot no Telegram\".",
			"",
		)
		return nil
	}

	if incomingChatID != cfg.OwnerChatID {
		_ = s.client.SendMessage(
			ctx,
			cfg.BotToken,
			incomingChatID,
			"Acesso restrito: este bot do Vito responde apenas ao proprietário autorizado.",
			"",
		)
		return nil
	}

	if update.Message.Voice != nil && update.Message.Voice.FileID != "" {
		transcript, vErr := s.transcribeVoiceOGG(ctx, cfg.BotToken, update.Message.Voice.FileID)
		if vErr != nil {
			_ = s.client.SendMessage(ctx, cfg.BotToken, incomingChatID, "Não consegui transcrever seu áudio agora. Tente novamente em instantes.", "")
			return vErr
		}
		text = strings.TrimSpace(transcript)
	}
	if text == "" {
		return nil
	}

	s.mu.RLock()
	eng := s.engine
	s.mu.RUnlock()
	if eng == nil {
		return fmt.Errorf("motor conversacional ADK não configurado para o Telegram")
	}

	resp, err := eng.Run(ctx, domain.UnifiedAssistantRequest{
		UserID:   cfg.UserID,
		Channel:  "telegram",
		ThreadID: "telegram:" + cfg.OwnerChatID,
		Message:  text,
	})
	if err != nil {
		_ = s.client.SendMessage(ctx, cfg.BotToken, incomingChatID, "Ocorreu um erro ao processar sua solicitação.", "")
		return err
	}

	replyText := strings.TrimSpace(resp.Text)
	if replyText == "" {
		replyText = strings.TrimSpace(resp.Reply)
	}
	if replyText == "" {
		replyText = strings.TrimSpace(resp.Message)
	}
	if replyText == "" {
		replyText = "Pronto."
	}

	formattedReply := textformat.FormatTelegram(replyText)
	if err := s.client.SendMessage(ctx, cfg.BotToken, incomingChatID, formattedReply, "Markdown"); err != nil {
		// Fallback sem formatação caso algum caractere Markdown gere erro 400 na Bot API
		return s.client.SendMessage(ctx, cfg.BotToken, incomingChatID, formattedReply, "")
	}
	return nil
}

// SendMessageForUser envia mensagem usando a conta Telegram do usuário no Vault.
func (s *TelegramBotService) SendMessageForUser(ctx context.Context, userID, targetChatID, text string) error {
	cfg, err := s.GetAccountConfig(ctx, userID)
	if err != nil {
		return err
	}
	dest := strings.TrimSpace(targetChatID)
	if dest == "" {
		dest = cfg.OwnerChatID
	}
	formatted := textformat.FormatTelegram(text)
	if err := s.client.SendMessage(ctx, cfg.BotToken, dest, formatted, "Markdown"); err != nil {
		return s.client.SendMessage(ctx, cfg.BotToken, dest, formatted, "")
	}
	return nil
}

// RegisterWebhook registra a URL de webhook oficial na Telegram Bot API para o usuário.
// Se webhookURL estiver vazia, usa automaticamente PUBLIC_BASE_URL do servidor.
func (s *TelegramBotService) RegisterWebhook(ctx context.Context, userID, webhookURL string) error {
	cfg, err := s.GetStoredAccountConfig(ctx, userID)
	if err != nil {
		return err
	}
	targetURL := strings.TrimSpace(webhookURL)
	if targetURL == "" {
		targetURL, err = s.BuildWebhookURL(userID)
		if err != nil {
			return err
		}
	}
	return s.client.SetWebhook(ctx, cfg.BotToken, targetURL, cfg.WebhookSecret)
}

// StartLongPolling inicia escuta em Long Polling (modo desenvolvimento local sem HTTPS público).
func (s *TelegramBotService) StartLongPolling(ctx context.Context, userID string) error {
	cfg, err := s.GetAccountConfig(ctx, userID)
	if err != nil {
		return err
	}
	var offset int64
	for {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		updates, err := s.client.GetUpdates(ctx, cfg.BotToken, offset, 25)
		if err != nil {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(3 * time.Second):
				continue
			}
		}
		for _, upd := range updates {
			if upd.UpdateID >= offset {
				offset = upd.UpdateID + 1
			}
			if hErr := s.HandleWebhookUpdate(ctx, userID, cfg.WebhookSecret, upd); hErr != nil {
				log.Printf("⚠️ [Telegram] falha ao processar update %d: %v", upd.UpdateID, hErr)
			}
		}
	}
}

func (s *TelegramBotService) transcribeVoiceOGG(ctx context.Context, botToken, fileID string) (string, error) {
	s.mu.RLock()
	transcriber := s.transcriber
	s.mu.RUnlock()
	if transcriber == nil {
		return "", fmt.Errorf("transcritor Whisper não configurado")
	}
	tgFile, err := s.client.GetFile(ctx, botToken, fileID)
	if err != nil {
		return "", err
	}
	body, err := s.client.DownloadFile(ctx, botToken, tgFile.FilePath)
	if err != nil {
		return "", err
	}
	defer body.Close()
	return transcriber.Transcribe(ctx, body, "voice.ogg")
}

func (s *TelegramBotService) resolveStoredAccountForUpdate(ctx context.Context, userID, secretHeader string, chatID int64) (*TelegramAccountConfig, error) {
	if strings.TrimSpace(userID) != "" {
		return s.GetStoredAccountConfig(ctx, userID)
	}
	if s.vaultSvc == nil {
		return nil, ErrTelegramNotConfigured
	}
	active, err := s.vaultSvc.ListActiveCredentialsByProvider(ctx, "telegram")
	if err != nil || len(active) == 0 {
		return nil, ErrTelegramNotConfigured
	}
	chatStr := strconv.FormatInt(chatID, 10)
	var fallback *TelegramAccountConfig
	for _, entry := range active {
		tok := strings.TrimSpace(entry.Secrets["bot_token"])
		if tok == "" {
			continue
		}
		cfg := &TelegramAccountConfig{
			UserID:           entry.UserID,
			BotToken:         tok,
			OwnerChatID:      strings.TrimSpace(entry.Secrets["owner_chat_id"]),
			WebhookSecret:    strings.TrimSpace(entry.Secrets["webhook_secret"]),
			BotUsername:      strings.TrimSpace(entry.Secrets["bot_username"]),
			BotName:          strings.TrimSpace(entry.Secrets["bot_name"]),
			PairingCode:      strings.TrimSpace(entry.Secrets["pairing_code"]),
			PairingExpiresAt: strings.TrimSpace(entry.Secrets["pairing_expires_at"]),
		}
		if cfg.WebhookSecret != "" && secretHeader != "" && subtle.ConstantTimeCompare([]byte(secretHeader), []byte(cfg.WebhookSecret)) == 1 {
			return cfg, nil
		}
		if cfg.OwnerChatID != "" && cfg.OwnerChatID == chatStr {
			return cfg, nil
		}
		if fallback == nil {
			fallback = cfg
		}
	}
	if fallback != nil {
		return fallback, nil
	}
	return nil, ErrTelegramNotConfigured
}
