package whatsapp

import (
	"context"
	"time"

	"github.com/andrevmp/vito/backend/internal/whatsapp/meow"
)

// DirectInboundMessage carrega uma mensagem recebida diretamente em memória (via whatsmeow)
// no mesmo formato normalizado consumido pelo pipeline de entrada do WhatsAppService.
type DirectInboundMessage struct {
	MessageID      string
	RemoteJID      string
	RawRemoteJID   string
	RemoteJIDAlt   string
	FromMe         bool
	Participant    string
	RawParticipant string
	ParticipantAlt string
	PushName       string
	MessageType    string
	Text           string
	QuotedText     string
	QuotedAuthor   string
	Timestamp      time.Time
	IsAudio        bool
	IsImage        bool
	IsReaction     bool
	ImageMime      string
	QuotedID       string
	MediaPayload   string
	UpsertType     string
}

// HandleDirectMessage despacha uma mensagem recebida in-process pelo whatsmeow
// para o mesmo pipeline assíncrono, seguro e deduplicado de WhatsAppService.
func (s *WhatsAppService) HandleDirectMessage(ctx context.Context, instanceName string, in DirectInboundMessage) {
	if s == nil {
		return
	}
	upsertType := in.UpsertType
	if upsertType == "" {
		upsertType = "notify"
	}
	msg := &inboundMessage{
		MessageID:      in.MessageID,
		RemoteJID:      in.RemoteJID,
		RawRemoteJID:   in.RawRemoteJID,
		RemoteJIDAlt:   in.RemoteJIDAlt,
		FromMe:         in.FromMe,
		Participant:    in.Participant,
		RawParticipant: in.RawParticipant,
		ParticipantAlt: in.ParticipantAlt,
		PushName:       in.PushName,
		MessageType:    in.MessageType,
		Text:           in.Text,
		QuotedText:     in.QuotedText,
		QuotedAuthor:   in.QuotedAuthor,
		Timestamp:      in.Timestamp,
		IsAudio:        in.IsAudio,
		IsImage:        in.IsImage,
		IsReaction:     in.IsReaction,
		ImageMime:      in.ImageMime,
		QuotedID:       in.QuotedID,
		MediaPayload:   in.MediaPayload,
	}
	s.runAsync(func() {
		_ = s.processNormalizedInbound(context.WithoutCancel(ctx), instanceName, upsertType, msg)
	})
}

// BindMeowManager conecta os callbacks in-process do meow.Manager (eventos de mensagem
// e transições de conexão) diretamente ao WhatsAppService, dispensando webhooks HTTP.
func BindMeowManager(waSvc *WhatsAppService, mgr *meow.Manager) *meow.EventBridge {
	if waSvc == nil || mgr == nil {
		return nil
	}
	mgr.SetConnectionStateCallback(func(instanceName, state, ownerJID string) {
		_ = waSvc.HandleConnectionState(context.Background(), instanceName, state, ownerJID)
	})
	bridge := meow.NewEventBridge(mgr, func(ctx context.Context, instanceName string, m meow.InboundEventMessage) {
		if m.FromMe && outboundEventHook != nil {
			outboundEventHook(ctx, instanceName, m.RemoteJID, m.MessageID, m.Text)
		}
		waSvc.HandleDirectMessage(ctx, instanceName, DirectInboundMessage{
			MessageID:      m.MessageID,
			RemoteJID:      m.RemoteJID,
			RawRemoteJID:   m.RawRemoteJID,
			RemoteJIDAlt:   m.RemoteJIDAlt,
			FromMe:         m.FromMe,
			Participant:    m.Participant,
			RawParticipant: m.RawParticipant,
			ParticipantAlt: m.ParticipantAlt,
			PushName:       m.PushName,
			MessageType:    m.MessageType,
			Text:           m.Text,
			QuotedText:     m.QuotedText,
			QuotedAuthor:   m.QuotedAuthor,
			Timestamp:      m.Timestamp,
			IsAudio:        m.IsAudio,
			IsImage:        m.IsImage,
			IsReaction:     m.IsReaction,
			ImageMime:      m.ImageMime,
			QuotedID:       m.QuotedID,
			MediaPayload:   m.MediaPayload,
			UpsertType:     m.UpsertType,
		})
	})
	mgr.SetEventCallback(bridge.HandleEvent)
	return bridge
}

// OutboundEventHook é acionado em ~1ms (0 tokens) quando o usuário envia mensagem direta no WhatsApp (IsFromMe == true).
type OutboundEventHook func(ctx context.Context, instanceName, remoteJID, messageID, text string)

var outboundEventHook OutboundEventHook

// SetOutboundEventHook registra o hook para alimentar o LoopCloser do Vito 2.0.
func SetOutboundEventHook(fn OutboundEventHook) {
	outboundEventHook = fn
}
