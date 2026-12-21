package domain

import (
	"context"
	"strings"
	"time"
)

// WhatsAppContact representa um contato exposto pelo transporte WhatsApp.
type WhatsAppContact struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	PushName      string `json:"pushName"`
	Number        string `json:"number"`
	ProfilePicURL string `json:"profilePicUrl,omitempty"`
}

// QuotedMessageRef carrega os metadados de citação para responder uma mensagem específica.
type QuotedMessageRef struct {
	ID        string
	RemoteJID string
	FromMe    bool
	Text      string
}

// WhatsAppChatMessage representa uma mensagem histórica obtida do transporte WhatsApp.
type WhatsAppChatMessage struct {
	ID               string
	RemoteJID        string
	FromMe           bool
	Participant      string
	PushName         string
	MessageType      string
	Text             string
	QuotedText       string
	MessageTimestamp time.Time
	QuotedID         string
	MediaKind        string
	MediaMime        string
	MediaPayload     string
}

// WhatsAppGroup representa um grupo retornado pelo transporte WhatsApp.
type WhatsAppGroup struct {
	ID      string
	Subject string
	Size    int
}

// WhatsAppFindMessagesInput parametriza a busca histórica de mensagens.
type WhatsAppFindMessagesInput struct {
	InstanceName string
	RemoteJID    string
	From         time.Time
	To           time.Time
	Page         int
	Offset       int
}

// WhatsAppTransport abstrai o cliente nativo WhatsApp (whatsmeow) para envio, mídia, contatos e grupos.
type WhatsAppTransport interface {
	CreateInstance(ctx context.Context, instanceName, phone string) error
	GetPairingCode(ctx context.Context, instanceName, phone string) (string, error)
	GetConnectionState(ctx context.Context, instanceName string) (string, error)
	DeleteInstance(ctx context.Context, instanceName string) error
	Logout(ctx context.Context, instanceName string) error
	SendText(ctx context.Context, instanceName, to, text string) error
	SendTextWithQuoted(ctx context.Context, instanceName, to, text, quotedID string) error
	GetMediaBase64(ctx context.Context, instanceName string, messagePayload interface{}) (string, error)
	FindContacts(ctx context.Context, instanceName string) ([]WhatsAppContact, error)
	SendReaction(ctx context.Context, instanceName, remoteJID, messageID, reaction string, fromMe bool) error
	FindMessages(ctx context.Context, in WhatsAppFindMessagesInput) ([]WhatsAppChatMessage, error)
	FindGroups(ctx context.Context, instanceName string) ([]WhatsAppGroup, error)
	FindParticipants(ctx context.Context, instanceName, groupJID string) ([]string, error)
	FindOwnerJID(ctx context.Context, instanceName string) (string, error)
}

// QuotedRefWhatsAppTransport estende WhatsAppTransport com suporte a citação completa.
type QuotedRefWhatsAppTransport interface {
	SendTextWithQuotedRef(ctx context.Context, instanceName, to, text string, quoted QuotedMessageRef) error
}

// SenderAwareReactionTransport estende WhatsAppTransport permitindo informar o remetente em grupos.
type SenderAwareReactionTransport interface {
	SendReactionWithSender(ctx context.Context, instanceName, remoteJID, senderJID, messageID, reaction string, fromMe bool) error
}

// ProfilePictureWhatsAppTransport estende WhatsAppTransport com consulta de foto de perfil (miniatura/preview).
type ProfilePictureWhatsAppTransport interface {
	GetProfilePictureURL(ctx context.Context, instanceName, jid string) (string, error)
}

// NormalizeWhatsAppJID remove sufixos de dispositivo multi-device (:33, :1) de JIDs 1-on-1.
func NormalizeWhatsAppJID(jid string) string {
	trimmed := strings.TrimSpace(jid)
	if trimmed == "" {
		return ""
	}
	if strings.HasSuffix(trimmed, "@s.whatsapp.net") {
		parts := strings.Split(trimmed, "@")
		userPart := strings.Split(parts[0], ":")[0]
		return userPart + "@s.whatsapp.net"
	}
	if !strings.Contains(trimmed, "@") && strings.Contains(trimmed, ":") {
		return strings.Split(trimmed, ":")[0]
	}
	return trimmed
}
