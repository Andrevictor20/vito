package whatsapp

import (
	"bytes"
	"context"
	"encoding/json"
	"log"
	"sort"
	"strings"
	"time"
)

// TestInboundMessage exporta campos essenciais para testes de normalização de fixtures.
type TestInboundMessage struct {
	Text        string
	Participant string
	RemoteJID   string
	FromMe      bool
}

// ParseInboundMessageForTest normaliza uma mensagem JSON de fixture para validação em testes de regressão.
func ParseInboundMessageForTest(data json.RawMessage) (*TestInboundMessage, error) {
	msg, err := parseInboundMessage(data)
	if err != nil {
		return nil, err
	}
	return &TestInboundMessage{
		Text:        msg.Text,
		Participant: msg.Participant,
		RemoteJID:   msg.RemoteJID,
		FromMe:      msg.FromMe,
	}, nil
}

// HandleWebhook adapta fixtures JSON históricas de eventos WhatsApp nos testes de regressão.
func (s *WhatsAppService) HandleWebhook(ctx context.Context, eventType string, payload []byte) error {
	var base struct {
		Event    string          `json:"event"`
		Instance string          `json:"instance"`
		Sender   string          `json:"sender"`
		Data     json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(payload, &base); err != nil {
		return err
	}
	if s.ownerCache != nil && base.Instance != "" {
		sender := strings.TrimSpace(base.Sender)
		if strings.Contains(sender, "@s.whatsapp.net") {
			s.ownerCache.Set(base.Instance, sender)
		} else if strings.HasSuffix(sender, "@lid") {
			s.ownerCache.SetLID(base.Instance, sender)
		}
	}
	event := strings.ToLower(base.Event)
	if event == "" {
		event = strings.ToLower(eventType)
	}
	if strings.Contains(event, "connection") {
		var connData struct {
			State string `json:"state"`
		}
		_ = json.Unmarshal(base.Data, &connData)
		return s.HandleConnectionState(ctx, base.Instance, connData.State, "")
	}
	if strings.Contains(event, "reaction") || !isSupportedMessagesWebhookEvent(event) {
		return nil
	}
	for _, item := range extractInboundItems(base.Data) {
		it := item
		s.runAsync(func() {
			msg, err := parseInboundMessage(it.raw)
			if err != nil {
				log.Printf("❌ [WhatsAppInboundTest] parseInboundMessage falhou: %v", err)
				return
			}
			_ = s.processNormalizedInbound(context.WithoutCancel(ctx), base.Instance, it.upsertType, msg)
		})
	}
	return nil
}

type inboundRawItem struct {
	upsertType string
	raw        json.RawMessage
}

func extractInboundItems(data json.RawMessage) []inboundRawItem {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 {
		return nil
	}
	if trimmed[0] == '[' {
		var arr []json.RawMessage
		if err := json.Unmarshal(trimmed, &arr); err == nil && len(arr) > 0 {
			out := make([]inboundRawItem, 0, len(arr))
			for _, item := range arr {
				out = append(out, inboundRawItem{upsertType: extractUpsertType(item), raw: item})
			}
			return out
		}
		return nil
	}
	if trimmed[0] == '{' {
		var wrapper struct {
			Type     string            `json:"type"`
			Messages []json.RawMessage `json:"messages"`
		}
		if err := json.Unmarshal(trimmed, &wrapper); err == nil && len(wrapper.Messages) > 0 {
			out := make([]inboundRawItem, 0, len(wrapper.Messages))
			for _, item := range wrapper.Messages {
				ut := strings.TrimSpace(wrapper.Type)
				if ut == "" {
					ut = extractUpsertType(item)
				}
				out = append(out, inboundRawItem{upsertType: ut, raw: item})
			}
			return out
		}
		return []inboundRawItem{{upsertType: extractUpsertType(trimmed), raw: trimmed}}
	}
	return nil
}

func extractUpsertType(raw json.RawMessage) string {
	var meta struct {
		Type string `json:"type"`
	}
	if err := json.Unmarshal(raw, &meta); err != nil {
		return ""
	}
	return strings.TrimSpace(meta.Type)
}

func isSupportedMessagesWebhookEvent(event string) bool {
	ev := strings.ToLower(strings.TrimSpace(event))
	if ev == "" || strings.Contains(ev, "messages.update") || strings.Contains(ev, "messages_update") ||
		strings.Contains(ev, "messages.delete") || strings.Contains(ev, "messages_delete") ||
		strings.Contains(ev, "messages.set") || strings.Contains(ev, "messages_set") {
		return false
	}
	return ev == "messages" || strings.Contains(ev, "messages.upsert") || strings.Contains(ev, "messages_upsert") ||
		strings.Contains(ev, "send.message") || strings.Contains(ev, "send_message")
}

func unwrapMessageSubtypes(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return raw
	}
	var wrapper struct {
		EphemeralMessage           struct{ Message json.RawMessage `json:"message"` } `json:"ephemeralMessage"`
		ViewOnceMessage            struct{ Message json.RawMessage `json:"message"` } `json:"viewOnceMessage"`
		ViewOnceMessageV2          struct{ Message json.RawMessage `json:"message"` } `json:"viewOnceMessageV2"`
		DocumentWithCaptionMessage struct{ Message json.RawMessage `json:"message"` } `json:"documentWithCaptionMessage"`
	}
	if err := json.Unmarshal(raw, &wrapper); err == nil {
		for _, inner := range []json.RawMessage{
			wrapper.EphemeralMessage.Message,
			wrapper.ViewOnceMessage.Message,
			wrapper.ViewOnceMessageV2.Message,
			wrapper.DocumentWithCaptionMessage.Message,
		} {
			if len(inner) > 0 {
				return unwrapMessageSubtypes(inner)
			}
		}
	}
	return raw
}

func parseInboundMessage(data json.RawMessage) (*inboundMessage, error) {
	var raw struct {
		Key struct {
			RemoteJID      string `json:"remoteJid"`
			RemoteJIDAlt   string `json:"remoteJidAlt"`
			FromMe         bool   `json:"fromMe"`
			ID             string `json:"id"`
			Participant    string `json:"participant"`
			ParticipantAlt string `json:"participantAlt"`
		} `json:"key"`
		PushName         string          `json:"pushName"`
		MessageType      string          `json:"messageType"`
		Message          json.RawMessage `json:"message"`
		MessageTimestamp int64           `json:"messageTimestamp"`
		ContextInfo      *struct {
			StanzaID      string          `json:"stanzaId"`
			QuotedMessage json.RawMessage `json:"quotedMessage"`
		} `json:"contextInfo"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, err
	}

	rawMessage := unwrapMessageSubtypes(raw.Message)
	rawRemoteJID := strings.TrimSpace(raw.Key.RemoteJID)
	remoteJID := rawRemoteJID
	if strings.HasSuffix(remoteJID, "@lid") && strings.HasSuffix(strings.TrimSpace(raw.Key.RemoteJIDAlt), "@s.whatsapp.net") {
		remoteJID = strings.TrimSpace(raw.Key.RemoteJIDAlt)
	}
	rawParticipant := strings.TrimSpace(raw.Key.Participant)
	participant := rawParticipant
	if strings.HasSuffix(participant, "@lid") && strings.HasSuffix(strings.TrimSpace(raw.Key.ParticipantAlt), "@s.whatsapp.net") {
		participant = strings.TrimSpace(raw.Key.ParticipantAlt)
	}

	msg := &inboundMessage{
		MessageID:      raw.Key.ID,
		RemoteJID:      remoteJID,
		RawRemoteJID:   rawRemoteJID,
		RemoteJIDAlt:   strings.TrimSpace(raw.Key.RemoteJIDAlt),
		FromMe:         raw.Key.FromMe,
		Participant:    participant,
		RawParticipant: rawParticipant,
		ParticipantAlt: strings.TrimSpace(raw.Key.ParticipantAlt),
		PushName:       strings.TrimSpace(raw.PushName),
		MessageType:    raw.MessageType,
		MediaPayload:   data,
	}
	if raw.MessageTimestamp > 0 {
		msg.Timestamp = time.Unix(raw.MessageTimestamp, 0).UTC()
	}

	subtypes := compatSubtypesOf(rawMessage)
	if len(rawMessage) > 0 {
		for _, name := range compatSubtypePriority(subtypes) {
			sub := subtypes[name]
			if text := compatExtractText(sub); text != "" && msg.Text == "" {
				msg.Text = text
			}
			quoted, author := extractQuotedContext(sub)
			if quoted != "" && msg.QuotedText == "" {
				msg.QuotedText = quoted
				msg.QuotedAuthor = author
			}
			if msg.QuotedID == "" {
				msg.QuotedID = extractQuotedID(sub)
			}
		}
		if msg.QuotedID == "" {
			msg.QuotedID = extractQuotedID(rawMessage)
		}
		if msg.QuotedText == "" {
			if quoted, author := extractQuotedContext(rawMessage); quoted != "" {
				msg.QuotedText = quoted
				msg.QuotedAuthor = author
			}
		}
		if msg.MessageType == "" {
			for _, name := range []string{"audioMessage", "imageMessage", "videoMessage", "extendedTextMessage", "conversation"} {
				if _, ok := subtypes[name]; ok {
					msg.MessageType = name
					break
				}
			}
		}
	}

	_, hasAudio := subtypes["audioMessage"]
	msg.IsAudio = hasAudio || strings.EqualFold(raw.MessageType, "audioMessage")
	_, hasReaction := subtypes["reactionMessage"]
	msg.IsReaction = hasReaction || strings.EqualFold(raw.MessageType, "reactionMessage")
	if msg.IsReaction {
		msg.Text = ""
	}
	msg.IsImage, msg.ImageMime = detectInboundImage(subtypes, raw.MessageType)
	if raw.ContextInfo != nil {
		if msg.QuotedID == "" {
			msg.QuotedID = strings.TrimSpace(raw.ContextInfo.StanzaID)
		}
		if msg.QuotedText == "" && len(raw.ContextInfo.QuotedMessage) > 0 {
			msg.QuotedText = compatExtractText(raw.ContextInfo.QuotedMessage)
		}
	}
	return msg, nil
}

func detectInboundImage(subtypes map[string]json.RawMessage, messageType string) (bool, string) {
	if raw, ok := subtypes["imageMessage"]; ok {
		return true, compatMediaMimeOf(raw)
	}
	if raw, ok := subtypes["viewOnceMessage"]; ok {
		var wrapper struct {
			Message map[string]json.RawMessage `json:"message"`
		}
		if err := json.Unmarshal(raw, &wrapper); err == nil {
			if inner, ok := wrapper.Message["imageMessage"]; ok {
				return true, compatMediaMimeOf(inner)
			}
		}
	}
	if raw, ok := subtypes["documentMessage"]; ok {
		mime := compatMediaMimeOf(raw)
		if strings.HasPrefix(strings.ToLower(mime), "image/") {
			return true, mime
		}
	}
	if strings.Contains(strings.ToLower(messageType), "image") {
		return true, ""
	}
	return false, ""
}

func extractQuotedContext(raw json.RawMessage) (string, string) {
	var payload struct {
		ContextInfo *struct {
			Participant   string          `json:"participant"`
			QuotedMessage json.RawMessage `json:"quotedMessage"`
		} `json:"contextInfo"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil || payload.ContextInfo == nil || len(payload.ContextInfo.QuotedMessage) == 0 {
		return "", ""
	}
	return compatExtractText(payload.ContextInfo.QuotedMessage), strings.TrimSpace(payload.ContextInfo.Participant)
}

func extractQuotedID(raw json.RawMessage) string {
	var payload struct {
		ContextInfo *struct {
			StanzaID string `json:"stanzaId"`
		} `json:"contextInfo"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil || payload.ContextInfo == nil {
		return ""
	}
	return strings.TrimSpace(payload.ContextInfo.StanzaID)
}

func compatSubtypesOf(raw json.RawMessage) map[string]json.RawMessage {
	out := map[string]json.RawMessage{}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &out)
	}
	return out
}

func compatSubtypePriority(subtypes map[string]json.RawMessage) []string {
	priority := []string{"conversation", "extendedTextMessage", "imageMessage", "videoMessage", "audioMessage", "documentMessage", "buttonsMessage", "listMessage"}
	ordered := make([]string, 0, len(subtypes))
	seen := make(map[string]bool, len(subtypes))
	for _, name := range priority {
		if _, ok := subtypes[name]; ok {
			ordered = append(ordered, name)
			seen[name] = true
		}
	}
	rest := make([]string, 0)
	for name := range subtypes {
		if !seen[name] && name != "reactionMessage" {
			rest = append(rest, name)
		}
	}
	sort.Strings(rest)
	return append(ordered, rest...)
}

func compatExtractText(raw json.RawMessage) string {
	if len(raw) == 0 {
		return ""
	}
	var plain string
	if err := json.Unmarshal(raw, &plain); err == nil {
		return strings.TrimSpace(plain)
	}
	var full struct {
		Conversation        string `json:"conversation"`
		ExtendedTextMessage struct{ Text string `json:"text"` } `json:"extendedTextMessage"`
		ImageMessage        struct{ Caption string `json:"caption"` } `json:"imageMessage"`
		VideoMessage        struct{ Caption string `json:"caption"` } `json:"videoMessage"`
		DocumentMessage     struct{ Caption string `json:"caption"` } `json:"documentMessage"`
	}
	if err := json.Unmarshal(raw, &full); err == nil {
		for _, c := range []string{full.Conversation, full.ExtendedTextMessage.Text, full.ImageMessage.Caption, full.VideoMessage.Caption, full.DocumentMessage.Caption} {
			if t := strings.TrimSpace(c); t != "" {
				return t
			}
		}
	}
	var sub struct {
		Text    string `json:"text"`
		Caption string `json:"caption"`
	}
	if err := json.Unmarshal(raw, &sub); err == nil {
		for _, c := range []string{sub.Text, sub.Caption} {
			if t := strings.TrimSpace(c); t != "" {
				return t
			}
		}
	}
	return ""
}

func compatMediaMimeOf(raw json.RawMessage) string {
	var p struct {
		MimeType string `json:"mimetype"`
	}
	_ = json.Unmarshal(raw, &p)
	return strings.TrimSpace(p.MimeType)
}
