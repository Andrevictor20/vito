package telegram

// TelegramUpdate representa o payload de atualização da Bot API do Telegram.
type TelegramUpdate struct {
	UpdateID int64            `json:"update_id"`
	Message  *TelegramMessage `json:"message,omitempty"`
}

// TelegramMessage representa uma mensagem recebida (texto ou áudio de voz OGG/Opus).
type TelegramMessage struct {
	MessageID int64          `json:"message_id"`
	From      *TelegramUser  `json:"from,omitempty"`
	Chat      TelegramChat   `json:"chat"`
	Text      string         `json:"text,omitempty"`
	Caption   string         `json:"caption,omitempty"`
	Voice     *TelegramVoice `json:"voice,omitempty"`
}

// TelegramChat identifica o chat de origem.
type TelegramChat struct {
	ID   int64  `json:"id"`
	Type string `json:"type"`
}

// TelegramUser identifica o remetente.
type TelegramUser struct {
	ID        int64  `json:"id"`
	Username  string `json:"username,omitempty"`
	FirstName string `json:"first_name,omitempty"`
}

// TelegramVoice representa uma nota de voz em formato OGG/Opus.
type TelegramVoice struct {
	FileID   string `json:"file_id"`
	Duration int    `json:"duration"`
	MimeType string `json:"mime_type,omitempty"`
	FileSize int64  `json:"file_size,omitempty"`
}

// TelegramFile representa metadados retornados por getFile.
type TelegramFile struct {
	FileID   string `json:"file_id"`
	FilePath string `json:"file_path"`
	FileSize int64  `json:"file_size,omitempty"`
}

// TelegramBotInfo representa os dados básicos retornados por getMe.
type TelegramBotInfo struct {
	ID        int64  `json:"id"`
	Username  string `json:"username"`
	FirstName string `json:"first_name"`
}

// TelegramWebhookInfo representa o estado atual retornado por getWebhookInfo.
type TelegramWebhookInfo struct {
	URL                string `json:"url"`
	PendingUpdateCount int    `json:"pending_update_count"`
	LastErrorDate      int64  `json:"last_error_date,omitempty"`
	LastErrorMessage   string `json:"last_error_message,omitempty"`
}

// TelegramConnectResult resume o resultado da conexão automática do bot Telegram.
type TelegramConnectResult struct {
	AccountID   string `json:"account_id"`
	BotUsername string `json:"bot_username"`
	BotName     string `json:"bot_name"`
	WebhookURL  string `json:"webhook_url"`
	Paired      bool   `json:"paired"`
	OwnerChatID string `json:"owner_chat_id,omitempty"`
	PairingCode string `json:"pairing_code,omitempty"`
	DeepLink    string `json:"deep_link,omitempty"`
}

// TelegramStatusResult descreve o status real verificado junto à Telegram Bot API.
type TelegramStatusResult struct {
	Connected    bool   `json:"connected"`
	Paired       bool   `json:"paired"`
	BotUsername  string `json:"bot_username,omitempty"`
	BotName      string `json:"bot_name,omitempty"`
	OwnerChatID  string `json:"owner_chat_id,omitempty"`
	WebhookURL   string `json:"webhook_url,omitempty"`
	WebhookOK    bool   `json:"webhook_ok"`
	WebhookError string `json:"webhook_error,omitempty"`
	DeepLink     string `json:"deep_link,omitempty"`
	AccountID    string `json:"account_id,omitempty"`
}

// TelegramAccountConfig agrupa as credenciais resolvidas do cofre para o bot de um usuário.
type TelegramAccountConfig struct {
	UserID           string
	AccountID        string
	BotToken         string
	OwnerChatID      string
	WebhookSecret    string
	BotUsername      string
	BotName          string
	PairingCode      string
	PairingExpiresAt string
}
