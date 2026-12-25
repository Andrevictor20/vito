package whatsapp

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
)

// minTier0Window é o piso da janela quando a mensagem é autocontida.
// 6 (e não 3) porque uma janela de 3 raramente carrega a conversa que o
// usuário está retomando — o Vito voltava a dizer "não sei".
const minTier0Window = 6

// messageKindVito marca as mensagens geradas pelo próprio Vito.
const messageKindVito = "vito"

// referentialPattern detecta marcadores anafóricos de referência/continuidade.
var referentialPattern = regexp.MustCompile(`(?i)\b(isso|aquilo|essa|esse|essas|esses|ele|ela|eles|elas|aqui|disso|dessa|desse|nisso|sobre isso|sobre aquilo|sobre essa|sobre esse|sobre ele|sobre ela|daquele|daquela|lembra|lembre|falei|falamos|conversa|conversamos|aconteceu|ontem|anteontem|sobre o que|que eu te contei|que eu falei)\b`)

// NeedsFullWindow decide se a mensagem do usuário exige a janela completa de contexto.
func NeedsFullWindow(text string) bool {
	trimmed := strings.TrimSpace(text)
	if trimmed == "" {
		return true
	}
	if referentialPattern.MatchString(trimmed) {
		return true
	}
	return len([]rune(trimmed)) <= 24
}

// TruncateContextText corta o texto no limite de caracteres, preferindo fronteira de palavra.
func TruncateContextText(text string, maxChars int) string {
	trimmed := strings.TrimSpace(text)
	if maxChars <= 0 {
		return trimmed
	}
	runes := []rune(trimmed)
	if len(runes) <= maxChars {
		return trimmed
	}
	cut := string(runes[:maxChars])
	if idx := strings.LastIndex(cut, " "); idx > maxChars/2 {
		cut = cut[:idx]
	}
	return cut + "…"
}

// windowSender define quem escreveu a mensagem na janela de contexto.
func windowSender(m domain.WhatsAppConversationMessage) string {
	if m.Kind == messageKindVito || IsVitoMessage(m.Text) {
		return "Vito"
	}
	if m.FromMe {
		return "Você"
	}
	if name := strings.TrimSpace(m.SenderName); name != "" {
		return name
	}
	return "Contato"
}

// windowChatLabel define o rótulo do chat de origem na janela de contexto.
func windowChatLabel(m domain.WhatsAppConversationMessage) string {
	if label := strings.TrimSpace(m.ChatLabel); label != "" {
		return label
	}
	switch m.ChatKind {
	case domain.WhatsAppChatKindSelf:
		return "Você"
	case domain.WhatsAppChatKindDirect:
		return "Contato"
	default:
		return "Grupo"
	}
}

// describeWindowContent resume o conteúdo da janela para o log de diagnóstico.
func describeWindowContent(window []ai.ChatMessageContext) string {
	if len(window) == 0 {
		return "(vazia)"
	}
	parts := make([]string, 0, len(window))
	for i, m := range window {
		if i >= 6 {
			parts = append(parts, fmt.Sprintf("(+%d mais)", len(window)-i))
			break
		}
		sender := strings.TrimSpace(m.Sender)
		if sender == "" {
			sender = "?"
		}
		chat := strings.TrimSpace(m.Chat)
		if chat == "" {
			chat = "?"
		}
		parts = append(parts, fmt.Sprintf("[%s/%s] %s", chat, sender, TruncateContextText(m.Text, 90)))
	}
	return strings.Join(parts, " | ")
}

// describeWindowChats lista os chats presentes na janela (para o log de diagnóstico).
func describeWindowChats(window []ai.ChatMessageContext) string {
	if len(window) == 0 {
		return "-"
	}
	seen := make(map[string]bool, 4)
	labels := make([]string, 0, 4)
	for _, m := range window {
		label := strings.TrimSpace(m.Chat)
		if label == "" || seen[label] {
			continue
		}
		seen[label] = true
		labels = append(labels, label)
	}
	return strings.Join(labels, ",")
}

// DistinctVitoCallers conta quantos autores distintos (usuários, não o Vito)
// já chamaram o Vito neste chat (mensagens com menção @vito / !vito / /vito).
func (s *WhatsAppContextService) DistinctVitoCallers(ctx context.Context, userID, chatJID string) (int, error) {
	if s.repo == nil || userID == "" || chatJID == "" {
		return 0, nil
	}
	since := time.Now().UTC().Add(-s.cfg.MaxAge)
	mensagens, err := s.repo.RecentMessages(ctx, userID, chatJID, 100, since)
	if err != nil {
		return 0, err
	}
	chamadores := make(map[string]bool)
	for _, m := range mensagens {
		if m.Kind == messageKindVito {
			continue
		}
		if !reVitoTrigger.MatchString(m.Text) {
			continue
		}
		id := strings.TrimSpace(m.SenderJID)
		if id == "" {
			id = strings.TrimSpace(m.SenderName)
		}
		if id == "" {
			continue
		}
		chamadores[id] = true
	}
	return len(chamadores), nil
}
