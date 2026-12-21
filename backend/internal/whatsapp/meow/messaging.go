package meow

import (
	"context"
	"fmt"
	"log"
	"strings"

	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// Compile-time check: *Manager implementa os contratos de transporte do domínio.
var (
	_ domain.WhatsAppTransport               = (*Manager)(nil)
	_ domain.QuotedRefWhatsAppTransport      = (*Manager)(nil)
	_ domain.SenderAwareReactionTransport    = (*Manager)(nil)
	_ domain.ProfilePictureWhatsAppTransport = (*Manager)(nil)
)

// SendText envia uma mensagem de texto simples via whatsmeow.
func (m *Manager) SendText(ctx context.Context, instanceName, to, text string) error {
	return m.SendTextWithQuotedRef(ctx, instanceName, to, text, domain.QuotedMessageRef{})
}

// SendTextWithQuoted envia uma mensagem citando apenas o ID da mensagem alvo.
func (m *Manager) SendTextWithQuoted(ctx context.Context, instanceName, to, text, quotedID string) error {
	return m.SendTextWithQuotedRef(ctx, instanceName, to, text, domain.QuotedMessageRef{
		ID:        quotedID,
		RemoteJID: to,
	})
}

// SendTextWithQuotedRef envia texto via whatsmeow com citação opcional, resolução @lid -> PN
// via Store.LIDs e fallback de 9º dígito BR validado via IsOnWhatsApp.
func (m *Manager) SendTextWithQuotedRef(
	ctx context.Context,
	instanceName, to, text string,
	quoted domain.QuotedMessageRef,
) error {
	cli, err := m.requireClient(instanceName)
	if err != nil {
		return err
	}

	targetJID, err := m.resolveTargetJID(ctx, cli, to)
	if err != nil {
		return err
	}

	waMsg := buildWhatsAppTextMessage(cli, targetJID, text, quoted)
	resp, sendErr := cli.SendMessage(ctx, targetJID, waMsg)
	if sendErr == nil {
		log.Printf("📤 [Whatsmeow] sendText to=%s id=%s", targetJID.String(), resp.ID)
		return nil
	}

	// Fallback BR 12<->13 dígitos usando verificação ativa no WhatsApp (IsOnWhatsApp).
	if targetJID.Server == types.DefaultUserServer {
		if altDigits, ok := toggleBrazil9thDigitDigits(targetJID.User); ok {
			if resolvedAlt, found := m.checkOnWhatsApp(ctx, cli, altDigits); found {
				altMsg := buildWhatsAppTextMessage(cli, resolvedAlt, text, quoted)
				if retryResp, retryErr := cli.SendMessage(ctx, resolvedAlt, altMsg); retryErr == nil {
					log.Printf("📤 [Whatsmeow] sendText (retry 9º dígito) to=%s id=%s", resolvedAlt.String(), retryResp.ID)
					return nil
				} else {
					sendErr = retryErr
				}
			}
		}
	}

	return fmt.Errorf("whatsmeow sendText falhou para %s: %w", targetJID.String(), sendErr)
}

// SendReaction envia uma reação emoji a uma mensagem usando fromMe correto.
func (m *Manager) SendReaction(ctx context.Context, instanceName, remoteJID, messageID, reaction string, fromMe bool) error {
	return m.SendReactionWithSender(ctx, instanceName, remoteJID, "", messageID, reaction, fromMe)
}

// SendReactionWithSender envia uma reação informando explicitamente o remetente em grupos quando !fromMe.
func (m *Manager) SendReactionWithSender(
	ctx context.Context,
	instanceName, remoteJID, senderJID, messageID, reaction string,
	fromMe bool,
) error {
	if instanceName == "" || remoteJID == "" || messageID == "" || reaction == "" {
		return nil
	}
	cli, err := m.requireClient(instanceName)
	if err != nil {
		return err
	}
	chatJID, err := m.resolveTargetJID(ctx, cli, remoteJID)
	if err != nil {
		return err
	}

	var sender types.JID
	if !fromMe {
		if strings.TrimSpace(senderJID) != "" {
			if parsed, parseErr := m.resolveTargetJID(ctx, cli, senderJID); parseErr == nil {
				sender = parsed
			}
		}
		if sender.IsEmpty() {
			// Para BuildMessageKey marcar FromMe=false em chats/grupos sem sender explícito,
			// usamos o próprio chatJID quando não for o próprio usuário.
			sender = chatJID
		}
	}

	msg := cli.BuildReaction(chatJID, sender, types.MessageID(messageID), reaction)
	if _, err := cli.SendMessage(ctx, chatJID, msg); err != nil {
		return fmt.Errorf("whatsmeow sendReaction falhou para %s: %w", chatJID.String(), err)
	}
	return nil
}

func (m *Manager) requireClient(instanceName string) (WAClient, error) {
	if m == nil {
		return nil, fmt.Errorf("manager whatsmeow não inicializado")
	}
	m.mu.RLock()
	entry := m.sessions[strings.TrimSpace(instanceName)]
	m.mu.RUnlock()
	if entry == nil || entry.client == nil {
		return nil, fmt.Errorf("sessão whatsmeow %q não encontrada", instanceName)
	}
	return entry.client, nil
}

func (m *Manager) resolveTargetJID(ctx context.Context, cli WAClient, raw string) (types.JID, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return types.JID{}, fmt.Errorf("destino vazio para envio whatsmeow")
	}

	if strings.Contains(trimmed, "@") {
		jid, err := types.ParseJID(trimmed)
		if err != nil {
			return types.JID{}, fmt.Errorf("JID inválido %q: %w", trimmed, err)
		}
		if jid.Server == types.HiddenUserServer {
			dev := cli.Device()
			if dev != nil && dev.LIDs != nil {
				if pn, lidErr := dev.LIDs.GetPNForLID(ctx, jid); lidErr == nil && !pn.IsEmpty() {
					return pn.ToNonAD(), nil
				}
			}
			return types.JID{}, fmt.Errorf("destino @lid não resolvido para número E.164: %s", trimmed)
		}
		if jid.Server == types.DefaultUserServer {
			return jid.ToNonAD(), nil
		}
		return jid, nil
	}

	digits := digitsOnly(trimmed)
	if digits == "" {
		return types.JID{}, fmt.Errorf("destino inválido sem dígitos E.164: %s", trimmed)
	}
	return types.NewJID(digits, types.DefaultUserServer), nil
}

func (m *Manager) checkOnWhatsApp(ctx context.Context, cli WAClient, digits string) (types.JID, bool) {
	if cli == nil || digits == "" {
		return types.JID{}, false
	}
	res, err := cli.IsOnWhatsApp(ctx, []string{"+" + digits})
	if err != nil || len(res) == 0 {
		return types.JID{}, false
	}
	for _, item := range res {
		if item.IsIn {
			if !item.JID.IsEmpty() {
				return item.JID.ToNonAD(), true
			}
			return types.NewJID(digits, types.DefaultUserServer), true
		}
	}
	return types.JID{}, false
}

func buildWhatsAppTextMessage(cli WAClient, targetJID types.JID, text string, quoted domain.QuotedMessageRef) *waE2E.Message {
	if strings.TrimSpace(quoted.ID) == "" {
		return &waE2E.Message{
			Conversation: proto.String(text),
		}
	}

	remote := strings.TrimSpace(quoted.RemoteJID)
	if remote == "" {
		remote = targetJID.String()
	}

	var participantPtr *string
	if quoted.FromMe && cli != nil {
		if dev := cli.Device(); dev != nil && dev.ID != nil && !dev.ID.IsEmpty() {
			own := dev.ID.ToNonAD().String()
			participantPtr = proto.String(own)
		}
	} else if strings.HasSuffix(remote, "@s.whatsapp.net") {
		participantPtr = proto.String(remote)
	}

	return &waE2E.Message{
		ExtendedTextMessage: &waE2E.ExtendedTextMessage{
			Text: proto.String(text),
			ContextInfo: &waE2E.ContextInfo{
				StanzaID:      proto.String(quoted.ID),
				Participant:   participantPtr,
				RemoteJID:     proto.String(targetJID.String()),
				QuotedMessage: &waE2E.Message{Conversation: proto.String(quoted.Text)},
			},
		},
	}
}

func toggleBrazil9thDigitDigits(digits string) (string, bool) {
	if !strings.HasPrefix(digits, "55") {
		return "", false
	}
	switch len(digits) {
	case 13:
		if digits[4] == '9' {
			return digits[:4] + digits[5:], true
		}
	case 12:
		return digits[:4] + "9" + digits[4:], true
	}
	return "", false
}
