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

// TelegramAccountConfig agrupa as credenciais resolvidas do cofre para o bot de um usuário.
type TelegramAccountConfig struct {
	UserID        string
	BotToken      string
	OwnerChatID   string
	WebhookSecret string
}
