package meow

import (
	"context"
	"log"
	"strings"
	"time"

	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
)

// InboundEventMessage representa uma mensagem recebida via whatsmeow já normalizada
// para consumo in-process pelo WhatsAppService (sem passar por webhook HTTP).
type InboundEventMessage struct {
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

// InboundMessageHandler recebe mensagens in-process normalizadas pelo EventBridge.
type InboundMessageHandler func(ctx context.Context, instanceName string, msg InboundEventMessage)

// EventBridge traduz eventos crus do whatsmeow (*events.Message, *events.HistorySync, etc.)
// para callbacks in-process seguros no backend.
type EventBridge struct {
	mgr       *Manager
	bootTime  time.Time
	onMessage InboundMessageHandler
}

// NewEventBridge cria uma ponte de eventos in-process para um Manager.
func NewEventBridge(mgr *Manager, onMessage InboundMessageHandler) *EventBridge {
	return &EventBridge{
		mgr:       mgr,
		bootTime:  time.Now().UTC(),
		onMessage: onMessage,
	}
}

// SetBootTime ajusta o marco de boot (usado em testes determinísticos de HistorySync/replay).
func (b *EventBridge) SetBootTime(t time.Time) {
	if b != nil && !t.IsZero() {
		b.bootTime = t.UTC()
	}
}

// HandleEvent processa um evento emitido pelo whatsmeow para a instância informada.
func (b *EventBridge) HandleEvent(instanceName string, rawEvt interface{}) {
	if b == nil {
		return
	}
	switch evt := rawEvt.(type) {
	case *events.HistorySync:
		// Mitigação WM-03: HistorySync inicial nunca aciona IA nem envia reações/respostas.
		return
	case *events.OfflineSyncCompleted:
		log.Printf("🔄 [Whatsmeow] OfflineSyncCompleted (instance=%s, count=%d)", instanceName, evt.Count)
		return
	case *events.UndecryptableMessage:
		log.Printf("⚠️ [Whatsmeow] Mensagem não decriptável (instance=%s, chat=%s, id=%s, unavailable=%v, type=%s)",
			instanceName, evt.Info.Chat.String(), evt.Info.ID, evt.IsUnavailable, evt.UnavailableType)
		return
	case *events.Message:
		if evt == nil || b.onMessage == nil {
			return
		}
		chat := strings.ToLower(strings.TrimSpace(evt.Info.Chat.String()))
		if evt.Info.Chat.Server == types.NewsletterServer ||
			evt.Info.Chat.Server == types.BroadcastServer ||
			strings.HasSuffix(chat, "@newsletter") ||
			strings.HasSuffix(chat, "@broadcast") ||
			chat == "status@broadcast" {
			return
		}
		ctx := context.Background()
		normalized, ok := b.normalizeMessageEvent(ctx, instanceName, evt)
		if !ok {
			return
		}
		b.onMessage(ctx, instanceName, normalized)
	}
}

func (b *EventBridge) normalizeMessageEvent(ctx context.Context, instanceName string, evt *events.Message) (InboundEventMessage, bool) {
	if evt == nil || evt.Message == nil {
		return InboundEventMessage{}, false
	}

	unwrapped := unwrapWhatsmeowMessage(evt.Message)
	if unwrapped == nil {
		return InboundEventMessage{}, false
	}
	if unwrapped.GetProtocolMessage() != nil || unwrapped.GetSenderKeyDistributionMessage() != nil {
		return InboundEventMessage{}, false
	}

	rawRemoteJID := strings.TrimSpace(evt.Info.Chat.String())
	remoteJID := evt.Info.Chat.ToNonAD().String()
	remoteJIDAlt := ""

	var cli WAClient
	if b.mgr != nil {
		cli = b.mgr.SessionClient(instanceName)
	}

	if !evt.Info.IsGroup && evt.Info.Chat.Server == types.HiddenUserServer {
		alt := resolvePNFromCandidates(evt.Info.SenderAlt, evt.Info.RecipientAlt)
		if !alt.IsEmpty() {
			remoteJIDAlt = alt.ToNonAD().String()
			remoteJID = remoteJIDAlt
			persistLIDMapping(ctx, cli, evt.Info.Chat.ToNonAD(), alt.ToNonAD())
		} else if pn := lookupLIDPN(ctx, cli, evt.Info.Chat.ToNonAD()); !pn.IsEmpty() {
			remoteJIDAlt = pn.ToNonAD().String()
			remoteJID = remoteJIDAlt
		}
	}

	rawParticipant := ""
	participant := ""
	participantAlt := ""
	if evt.Info.IsGroup {
		rawParticipant = strings.TrimSpace(evt.Info.Sender.String())
		participant = evt.Info.Sender.ToNonAD().String()
		if evt.Info.Sender.Server == types.HiddenUserServer {
			if alt := resolvePNFromCandidates(evt.Info.SenderAlt); !alt.IsEmpty() {
				participantAlt = alt.ToNonAD().String()
				participant = participantAlt
				persistLIDMapping(ctx, cli, evt.Info.Sender.ToNonAD(), alt.ToNonAD())
			} else if pn := lookupLIDPN(ctx, cli, evt.Info.Sender.ToNonAD()); !pn.IsEmpty() {
				participantAlt = pn.ToNonAD().String()
				participant = participantAlt
			}
		}
	}

	text := extractWhatsmeowText(unwrapped)
	quotedID, quotedAuthor, quotedText := extractWhatsmeowQuoted(unwrapped)

	isReaction := unwrapped.GetReactionMessage() != nil
	if isReaction {
		text = ""
	}
	isAudio := unwrapped.GetAudioMessage() != nil
	isImage, imageMime := detectWhatsmeowImage(unwrapped)

	mediaPayload := ""
	if isAudio || isImage {
		mediaPayload = MarshalMediaPayload(unwrapped)
	}

	ts := evt.Info.Timestamp.UTC()
	upsertType := "notify"
	if !ts.IsZero() && ts.Before(b.bootTime.Add(-2*time.Minute)) {
		upsertType = "append"
	}

	msgType := detectWhatsmeowMessageType(unwrapped, isAudio, isImage, isReaction)
	if text == "" && !isAudio && !isImage && !isReaction {
		log.Printf("ℹ️ [Whatsmeow] Mensagem sem conteúdo extraível ignorada (instance=%s, chat=%s, fromMe=%v, id=%s)",
			instanceName, remoteJID, evt.Info.IsFromMe, evt.Info.ID)
		return InboundEventMessage{}, false
	}

	return InboundEventMessage{
		MessageID:      string(evt.Info.ID),
		RemoteJID:      remoteJID,
		RawRemoteJID:   rawRemoteJID,
		RemoteJIDAlt:   remoteJIDAlt,
		FromMe:         evt.Info.IsFromMe,
		Participant:    participant,
		RawParticipant: rawParticipant,
		ParticipantAlt: participantAlt,
		PushName:       strings.TrimSpace(evt.Info.PushName),
		MessageType:    msgType,
		Text:           text,
		QuotedText:     quotedText,
		QuotedAuthor:   quotedAuthor,
		Timestamp:      ts,
		IsAudio:        isAudio,
		IsImage:        isImage,
		IsReaction:     isReaction,
		ImageMime:      imageMime,
		QuotedID:       quotedID,
		MediaPayload:   mediaPayload,
		UpsertType:     upsertType,
	}, true
}

func resolvePNFromCandidates(candidates ...types.JID) types.JID {
	for _, c := range candidates {
		if !c.IsEmpty() && c.Server == types.DefaultUserServer {
			return c
		}
	}
	return types.JID{}
}

func persistLIDMapping(ctx context.Context, cli WAClient, lid, pn types.JID) {
	if cli == nil || lid.IsEmpty() || pn.IsEmpty() {
		return
	}
	if dev := cli.Device(); dev != nil && dev.LIDs != nil {
		_ = dev.LIDs.PutLIDMapping(ctx, lid, pn)
	}
}

func lookupLIDPN(ctx context.Context, cli WAClient, lid types.JID) types.JID {
	if cli == nil || lid.IsEmpty() {
		return types.JID{}
	}
	if dev := cli.Device(); dev != nil && dev.LIDs != nil {
		if pn, err := dev.LIDs.GetPNForLID(ctx, lid); err == nil && !pn.IsEmpty() {
			return pn
		}
	}
	return types.JID{}
}

func extractWhatsmeowText(msg *waE2E.Message) string {
	if msg == nil {
		return ""
	}
	for _, candidate := range []string{
		msg.GetConversation(),
		msg.GetExtendedTextMessage().GetText(),
		msg.GetImageMessage().GetCaption(),
		msg.GetVideoMessage().GetCaption(),
		msg.GetDocumentMessage().GetCaption(),
	} {
		if trimmed := strings.TrimSpace(candidate); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func extractWhatsmeowQuoted(msg *waE2E.Message) (stanzaID, author, text string) {
	if msg == nil {
		return "", "", ""
	}
	for _, ci := range []*waE2E.ContextInfo{
		msg.GetExtendedTextMessage().GetContextInfo(),
		msg.GetImageMessage().GetContextInfo(),
		msg.GetVideoMessage().GetContextInfo(),
		msg.GetAudioMessage().GetContextInfo(),
		msg.GetDocumentMessage().GetContextInfo(),
	} {
		if ci == nil {
			continue
		}
		if stanzaID == "" {
			stanzaID = strings.TrimSpace(ci.GetStanzaID())
		}
		if author == "" {
			author = strings.TrimSpace(ci.GetParticipant())
		}
		if text == "" && ci.GetQuotedMessage() != nil {
			text = extractWhatsmeowText(ci.GetQuotedMessage())
		}
	}
	return stanzaID, author, text
}

func detectWhatsmeowImage(msg *waE2E.Message) (bool, string) {
	if msg == nil {
		return false, ""
	}
	if img := msg.GetImageMessage(); img != nil {
		return true, strings.TrimSpace(img.GetMimetype())
	}
	if doc := msg.GetDocumentMessage(); doc != nil {
		mime := strings.TrimSpace(doc.GetMimetype())
		if strings.HasPrefix(strings.ToLower(mime), "image/") {
			return true, mime
		}
	}
	return false, ""
}

func detectWhatsmeowMessageType(msg *waE2E.Message, isAudio, isImage, isReaction bool) string {
	switch {
	case isReaction:
		return "reactionMessage"
	case isAudio:
		return "audioMessage"
	case isImage:
		return "imageMessage"
	case msg.GetExtendedTextMessage() != nil:
		return "extendedTextMessage"
	case msg.GetConversation() != "":
		return "conversation"
	default:
		return ""
	}
}

func unwrapWhatsmeowMessage(msg *waE2E.Message) *waE2E.Message {
	cur := msg
	for i := 0; i < 4 && cur != nil; i++ {
		next := events.UnwrapMessage(cur)
		if next == nil {
			next = cur
		}
		if pm := next.GetProtocolMessage(); pm != nil && pm.GetType() == waE2E.ProtocolMessage_MESSAGE_EDIT && pm.GetEditedMessage() != nil {
			cur = pm.GetEditedMessage()
			continue
		}
		if next == cur {
			return next
		}
		cur = next
	}
	return cur
}
