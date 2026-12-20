package telegram

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/integrations/vault"
)

const pairingTTL = 15 * time.Minute

// SetPublicBaseURL define a URL pública base do servidor usada para registrar webhooks automaticamente.
func (s *TelegramBotService) SetPublicBaseURL(baseURL string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.publicBaseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
}

// BuildWebhookURL monta a URL completa do webhook para o usuário usando PUBLIC_BASE_URL.
func (s *TelegramBotService) BuildWebhookURL(userID string) (string, error) {
	s.mu.RLock()
	base := s.publicBaseURL
	s.mu.RUnlock()
	if base == "" {
		return "", fmt.Errorf("PUBLIC_BASE_URL não configurado no servidor")
	}
	if !strings.HasPrefix(base, "https://") && !strings.HasPrefix(base, "http://127.0.0.1") && !strings.HasPrefix(base, "http://localhost") {
		return "", fmt.Errorf("PUBLIC_BASE_URL precisa usar HTTPS para o webhook do Telegram (%s)", base)
	}
	uid := strings.TrimSpace(userID)
	if uid == "" {
		return "", fmt.Errorf("user_id obrigatório para gerar webhook do Telegram")
	}
	return fmt.Sprintf("%s/api/v1/integrations/telegram/webhook/%s", base, uid), nil
}

// GetStoredAccountConfig lê as credenciais salvas no Vault mesmo antes do pareamento de owner_chat_id.
func (s *TelegramBotService) GetStoredAccountConfig(ctx context.Context, userID string) (*TelegramAccountConfig, error) {
	if s.vaultSvc == nil || strings.TrimSpace(userID) == "" {
		return nil, ErrTelegramNotConfigured
	}
	creds, err := s.vaultSvc.GetDecryptedCredentials(ctx, userID, "telegram")
	if err != nil {
		return nil, ErrTelegramNotConfigured
	}
	token := strings.TrimSpace(creds["bot_token"])
	if token == "" {
		return nil, ErrTelegramNotConfigured
	}
	return &TelegramAccountConfig{
		UserID:           userID,
		BotToken:         token,
		OwnerChatID:      strings.TrimSpace(creds["owner_chat_id"]),
		WebhookSecret:    strings.TrimSpace(creds["webhook_secret"]),
		BotUsername:      strings.TrimSpace(creds["bot_username"]),
		BotName:          strings.TrimSpace(creds["bot_name"]),
		PairingCode:      strings.TrimSpace(creds["pairing_code"]),
		PairingExpiresAt: strings.TrimSpace(creds["pairing_expires_at"]),
	}, nil
}

// ConnectBot valida o token no Telegram, gera secret aleatório, registra o webhook e prepara o deep link de pareamento.
func (s *TelegramBotService) ConnectBot(ctx context.Context, userID, botToken, optionalOwnerChatID string) (*TelegramConnectResult, error) {
	uid := strings.TrimSpace(userID)
	token := strings.TrimSpace(botToken)
	ownerID := strings.TrimSpace(optionalOwnerChatID)
	if uid == "" || token == "" {
		return nil, fmt.Errorf("user_id e bot_token são obrigatórios")
	}
	if s.vaultSvc == nil {
		return nil, fmt.Errorf("cofre de integrações não inicializado")
	}

	botInfo, err := s.client.GetMe(ctx, token)
	if err != nil {
		return nil, fmt.Errorf("token do bot inválido ou recusado pelo Telegram: %w", err)
	}

	webhookSecret, err := randomHex(32)
	if err != nil {
		return nil, fmt.Errorf("falha ao gerar segredo do webhook: %w", err)
	}
	webhookURL, err := s.BuildWebhookURL(uid)
	if err != nil {
		return nil, err
	}
	if err := s.client.SetWebhook(ctx, token, webhookURL, webhookSecret); err != nil {
		return nil, fmt.Errorf("não foi possível registrar o webhook no Telegram: %w", err)
	}

	secrets := map[string]string{
		"bot_token":      token,
		"webhook_secret": webhookSecret,
		"bot_username":   botInfo.Username,
		"bot_name":       botInfo.FirstName,
	}
	paired := ownerID != ""
	var pairingCode, pairingExpiresAt, deepLink string
	if paired {
		secrets["owner_chat_id"] = ownerID
	} else {
		pairingCode, err = randomBase64URL(12)
		if err != nil {
			return nil, fmt.Errorf("falha ao gerar código de pareamento: %w", err)
		}
		pairingExpiresAt = time.Now().UTC().Add(pairingTTL).Format(time.RFC3339)
		secrets["pairing_code"] = pairingCode
		secrets["pairing_expires_at"] = pairingExpiresAt
		deepLink = buildDeepLink(botInfo.Username, pairingCode)
	}

	rec, err := s.vaultSvc.SaveSecretAccount(ctx, uid, vault.SaveSecretAccountInput{
		ProviderKey: "telegram",
		Label:       "Padrão",
		Secrets:     secrets,
		Metadata: map[string]any{
			"bot_username": botInfo.Username,
			"bot_name":     botInfo.FirstName,
			"webhook_url":  webhookURL,
			"paired":       paired,
		},
	})
	if err != nil {
		return nil, err
	}

	return &TelegramConnectResult{
		AccountID:   rec.ID,
		BotUsername: botInfo.Username,
		BotName:     botInfo.FirstName,
		WebhookURL:  webhookURL,
		Paired:      paired,
		OwnerChatID: ownerID,
		PairingCode: pairingCode,
		DeepLink:    deepLink,
	}, nil
}

// CheckStatus consulta a Bot API real para reportar saúde do bot, webhook e pareamento.
func (s *TelegramBotService) CheckStatus(ctx context.Context, userID string) (*TelegramStatusResult, error) {
	cfg, err := s.GetStoredAccountConfig(ctx, userID)
	if err != nil {
		return &TelegramStatusResult{Connected: false}, nil
	}

	res := &TelegramStatusResult{
		Connected:   true,
		Paired:      cfg.OwnerChatID != "",
		BotUsername: cfg.BotUsername,
		BotName:     cfg.BotName,
		OwnerChatID: cfg.OwnerChatID,
	}

	if s.vaultSvc != nil {
		if accs, listErr := s.vaultSvc.ListAccounts(ctx, userID); listErr == nil {
			for _, a := range accs {
				if a.ProviderKey == "telegram" {
					res.AccountID = a.ID
					break
				}
			}
		}
	}

	if botInfo, meErr := s.client.GetMe(ctx, cfg.BotToken); meErr == nil && botInfo != nil {
		if botInfo.Username != "" {
			res.BotUsername = botInfo.Username
		}
		if botInfo.FirstName != "" {
			res.BotName = botInfo.FirstName
		}
	} else if meErr != nil {
		res.WebhookError = fmt.Sprintf("token inválido ou recusado: %v", meErr)
		return res, nil
	}

	if !res.Paired && isPairingValid(cfg.PairingCode, cfg.PairingExpiresAt) {
		res.DeepLink = buildDeepLink(res.BotUsername, cfg.PairingCode)
	}

	expectedURL, _ := s.BuildWebhookURL(userID)
	whInfo, whErr := s.client.GetWebhookInfo(ctx, cfg.BotToken)
	if whErr != nil {
		res.WebhookError = fmt.Sprintf("falha ao consultar webhook: %v", whErr)
		return res, nil
	}
	res.WebhookURL = whInfo.URL
	if whInfo.URL == "" {
		res.WebhookError = "webhook não registrado no Telegram"
		return res, nil
	}
	if expectedURL != "" && whInfo.URL != expectedURL {
		res.WebhookError = fmt.Sprintf("webhook aponta para %s (esperado %s)", whInfo.URL, expectedURL)
		return res, nil
	}
	if strings.TrimSpace(whInfo.LastErrorMessage) != "" {
		res.WebhookError = whInfo.LastErrorMessage
		return res, nil
	}
	res.WebhookOK = true
	return res, nil
}

// ValidateCredentialsHealth valida token, webhook e pareamento junto à Telegram Bot API para o botão Testar do Vault.
func (s *TelegramBotService) ValidateCredentialsHealth(ctx context.Context, userID string, creds map[string]string) error {
	token := strings.TrimSpace(creds["bot_token"])
	if token == "" {
		return fmt.Errorf("bot_token ausente no cofre")
	}
	if _, err := s.client.GetMe(ctx, token); err != nil {
		return fmt.Errorf("token do Telegram inválido: %w", err)
	}
	whInfo, err := s.client.GetWebhookInfo(ctx, token)
	if err != nil {
		return fmt.Errorf("falha ao verificar webhook do Telegram: %w", err)
	}
	if strings.TrimSpace(whInfo.URL) == "" {
		return fmt.Errorf("webhook do Telegram não está registrado")
	}
	if strings.TrimSpace(whInfo.LastErrorMessage) != "" {
		return fmt.Errorf("erro reportado pelo webhook do Telegram: %s", whInfo.LastErrorMessage)
	}
	if strings.TrimSpace(creds["owner_chat_id"]) == "" {
		return fmt.Errorf("bot conectado, mas aguardando /start no Telegram para concluir o pareamento")
	}
	return nil
}

// CleanupBeforeDisconnect remove o webhook no Telegram (best-effort) antes de excluir a conta do cofre.
func (s *TelegramBotService) CleanupBeforeDisconnect(ctx context.Context, userID string, creds map[string]string) {
	token := strings.TrimSpace(creds["bot_token"])
	if token == "" {
		return
	}
	if err := s.client.DeleteWebhook(ctx, token); err != nil {
		log.Printf("⚠️ [Telegram] falha ao remover webhook para user=%s: %v", userID, err)
	}
}

func (s *TelegramBotService) handleStartPairing(ctx context.Context, cfg *TelegramAccountConfig, incomingChatID, text string) error {
	fields := strings.Fields(text)
	if cfg.OwnerChatID != "" {
		if incomingChatID == cfg.OwnerChatID {
			return s.client.SendMessage(ctx, cfg.BotToken, incomingChatID, "✅ Seu Telegram já está conectado ao Vito! Pode enviar texto ou áudio por aqui.", "")
		}
		return s.client.SendMessage(ctx, cfg.BotToken, incomingChatID, "Acesso restrito: este bot do Vito responde apenas ao proprietário autorizado.", "")
	}

	if len(fields) < 2 {
		return s.client.SendMessage(ctx, cfg.BotToken, incomingChatID, "Para concluir o pareamento, abra o bot pelo botão \"Abrir bot no Telegram\" no app Vito.", "")
	}
	sentCode := strings.TrimSpace(fields[1])
	if !isPairingValid(cfg.PairingCode, cfg.PairingExpiresAt) ||
		subtle.ConstantTimeCompare([]byte(sentCode), []byte(cfg.PairingCode)) != 1 {
		return s.client.SendMessage(ctx, cfg.BotToken, incomingChatID, "Código de pareamento inválido ou expirado. Abra o app Vito e toque em Conectar novamente.", "")
	}

	webhookURL, _ := s.BuildWebhookURL(cfg.UserID)
	secrets := map[string]string{
		"bot_token":      cfg.BotToken,
		"owner_chat_id":  incomingChatID,
		"webhook_secret": cfg.WebhookSecret,
		"bot_username":   cfg.BotUsername,
		"bot_name":       cfg.BotName,
	}
	if _, err := s.vaultSvc.SaveSecretAccount(ctx, cfg.UserID, vault.SaveSecretAccountInput{
		ProviderKey: "telegram",
		Label:       "Padrão",
		Secrets:     secrets,
		Metadata: map[string]any{
			"bot_username": cfg.BotUsername,
			"bot_name":     cfg.BotName,
			"webhook_url":  webhookURL,
			"paired":       true,
		},
	}); err != nil {
		return err
	}
	return s.client.SendMessage(ctx, cfg.BotToken, incomingChatID, "✅ Vito conectado com sucesso! Agora você pode enviar texto ou áudio por aqui.", "")
}

func buildDeepLink(username, pairingCode string) string {
	u := strings.TrimPrefix(strings.TrimSpace(username), "@")
	if u == "" || strings.TrimSpace(pairingCode) == "" {
		return ""
	}
	return fmt.Sprintf("https://t.me/%s?start=%s", u, pairingCode)
}

func isPairingValid(code, expiresAt string) bool {
	if strings.TrimSpace(code) == "" || strings.TrimSpace(expiresAt) == "" {
		return false
	}
	t, err := time.Parse(time.RFC3339, expiresAt)
	if err != nil {
		return false
	}
	return time.Now().UTC().Before(t)
}

func randomHex(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func randomBase64URL(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}
