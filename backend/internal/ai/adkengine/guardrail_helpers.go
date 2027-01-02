package adkengine

import (
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func previewString(preview map[string]any, keys ...string) string {
	for _, k := range keys {
		if v, ok := preview[k].(string); ok && strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func looksLikeUUID(s string) bool {
	s = strings.TrimSpace(s)
	if len(s) != 36 {
		return false
	}
	for i, r := range s {
		switch i {
		case 8, 13, 18, 23:
			if r != '-' {
				return false
			}
		default:
			isHex := (r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F')
			if !isHex {
				return false
			}
		}
	}
	return true
}

func actionTargetFallback(operation string) string {
	switch operation {
	case "delete_event", "delete_events_batch", "update_event":
		return "deste evento"
	case "delete_todo", "update_todo", "complete_todo":
		return "desta tarefa"
	default:
		return "deste item"
	}
}

func joinPreviewParts(parts ...string) string {
	var clean []string
	for _, p := range parts {
		if t := strings.TrimSpace(p); t != "" {
			clean = append(clean, t)
		}
	}
	return strings.Join(clean, " · ")
}

// FormatSuspendedAction formata a resposta em PT-BR e ChatCard para uma ferramenta suspensa no ConfirmationGate.
func FormatSuspendedAction(
	operation string,
	pendingID string,
	reason string,
	preview map[string]any,
) (finalAnswer string, card domain.ChatCard, waMsg *domain.ChatWhatsAppMessage, gmailMsg *domain.ChatGmailMessage) {
	switch operation {
	case "send_message":
		rec := previewString(preview, "recipient")
		recName := previewString(preview, "recipient_name")
		recPhone := previewString(preview, "recipient_phone")
		recPhoto := previewString(preview, "recipient_photo")
		msg := previewString(preview, "message")
		if recPhone == "" && rec != "" && !strings.Contains(rec, "@g.us") && len(domain.PhoneDigits(rec)) >= 8 {
			recPhone = domain.FormatBRPhone(rec)
		}
		if recName == "" {
			recName = rec
		}
		if recName == "" {
			recName = "o destinatário"
		}
		var cardData map[string]any
		if recPhone != "" || recPhoto != "" {
			cardData = make(map[string]any, 2)
			if recPhone != "" {
				cardData["recipient_phone"] = recPhone
			}
			if recPhoto != "" {
				cardData["recipient_photo"] = recPhoto
			}
		}
		finalAnswer = fmt.Sprintf("Preparei a mensagem para %s:\n\n\"%s\"\n\nPosso enviar?", recName, msg)
		card = domain.ChatCard{
			ID:          pendingID,
			Type:        "whatsapp",
			Title:       fmt.Sprintf("WhatsApp para %s", recName),
			Subtitle:    msg,
			ActionLabel: "Confirmar Envio",
			Confirm:     true,
			Dismiss:     true,
			Data:        cardData,
		}
		waMsg = &domain.ChatWhatsAppMessage{
			ID:             pendingID,
			RecipientName:  recName,
			RecipientPhone: recPhone,
			RecipientPhoto: recPhoto,
			Message:        msg,
			Status:         "ready",
		}
	case "send_email":
		to := previewString(preview, "to")
		subj := previewString(preview, "subject")
		body := previewString(preview, "body")
		if subj == "" {
			subj = "Mensagem do Vito"
		}
		if to == "" {
			to = "o destinatário"
		}
		finalAnswer = fmt.Sprintf("Preparei o e-mail para %s (Assunto: \"%s\"):\n\n\"%s\"\n\nPosso enviar?", to, subj, body)
		card = domain.ChatCard{
			ID:          pendingID,
			Type:        "gmail",
			Title:       subj,
			Subtitle:    fmt.Sprintf("Para: %s", to),
			ActionLabel: "Confirmar Envio",
			Confirm:     true,
			Dismiss:     true,
		}
		gmailMsg = &domain.ChatGmailMessage{
			ID:             pendingID,
			RecipientEmail: to,
			Subject:        subj,
			Body:           body,
			Status:         "ready",
		}
	case "create_todo":
		title := previewString(preview, "title")
		due := previewString(preview, "due_date", "due")
		cat := previewString(preview, "category")
		if title == "" {
			title = "Nova tarefa"
		}
		if due != "" {
			finalAnswer = fmt.Sprintf("Preparei a tarefa **\"%s\"** (para %s). Deseja confirmar a criação?", title, due)
		} else {
			finalAnswer = fmt.Sprintf("Preparei a tarefa **\"%s\"**. Deseja confirmar a criação?", title)
		}
		subtitle := joinPreviewParts(title, due, cat)
		card = domain.ChatCard{
			ID: pendingID, Type: "confirm", Title: "Criar tarefa",
			Subtitle: subtitle, ActionLabel: "Confirmar", Confirm: true, Dismiss: true,
		}
	case "create_event":
		title := previewString(preview, "title")
		start := previewString(preview, "start_time", "start_at")
		loc := previewString(preview, "location")
		if title == "" {
			title = "Novo evento"
		}
		if start != "" {
			finalAnswer = fmt.Sprintf("Preparei o evento **\"%s\"** em %s. Deseja confirmar?", title, start)
		} else {
			finalAnswer = fmt.Sprintf("Preparei o evento **\"%s\"**. Deseja confirmar?", title)
		}
		subtitle := joinPreviewParts(title, start, loc)
		card = domain.ChatCard{
			ID: pendingID, Type: "confirm", Title: "Agendar evento",
			Subtitle: subtitle, ActionLabel: "Confirmar", Confirm: true, Dismiss: true,
		}
	case "delete_todo", "delete_event", "delete_events_batch":
		target := previewString(preview, "title", "target_title", "todo_id", "event_id")
		if looksLikeUUID(target) {
			target = ""
		}
		if target != "" {
			finalAnswer = fmt.Sprintf("Preparei a exclusão de **\"%s\"**. Deseja confirmar?", target)
		} else {
			finalAnswer = fmt.Sprintf("Preparei a exclusão %s. Deseja confirmar?", actionTargetFallback(operation))
		}
		subtitle := joinPreviewParts(target, reason)
		card = domain.ChatCard{
			ID: pendingID, Type: "confirm", Title: "Confirmar exclusão",
			Subtitle: subtitle, ActionLabel: "Confirmar", Confirm: true, Dismiss: true,
		}
	case "update_todo", "complete_todo", "update_event":
		target := previewString(preview, "title", "todo_id", "event_id")
		if looksLikeUUID(target) {
			target = ""
		}
		if target != "" {
			finalAnswer = fmt.Sprintf("Preparei a atualização de **\"%s\"**. Deseja confirmar?", target)
		} else {
			finalAnswer = fmt.Sprintf("Preparei a atualização %s. Deseja confirmar?", actionTargetFallback(operation))
		}
		card = domain.ChatCard{
			ID: pendingID, Type: "confirm", Title: "Confirmar alteração",
			Subtitle: joinPreviewParts(target, reason), ActionLabel: "Confirmar", Confirm: true, Dismiss: true,
		}
	case "create_trigger", "create_bot":
		title := previewString(preview, "title", "goal", "user_intent")
		if title == "" {
			title = "Nova rotina"
		}
		metaParts := []string{}
		if sched := previewString(preview, "scheduled_time"); sched != "" {
			metaParts = append(metaParts, "às "+sched)
		} else if rawInterval, ok := preview["interval_minutes"]; ok {
			if v, ok := rawInterval.(float64); ok && v > 0 {
				metaParts = append(metaParts, fmt.Sprintf("a cada %d min", int(v)))
			}
		}
		if target := previewString(preview, "target_value"); target != "" {
			metaParts = append(metaParts, "alvo "+target)
		}
		subtitle := joinPreviewParts(title, previewString(preview, "goal"))
		if len(metaParts) > 0 {
			subtitle = joinPreviewParts(subtitle, strings.Join(metaParts, " · "))
		}
		finalAnswer = fmt.Sprintf("Preparei a rotina **\"%s\"**. Deseja confirmar a criação?", title)
		card = domain.ChatCard{
			ID: pendingID, Type: "confirm", Title: "Criar rotina",
			Subtitle: subtitle, ActionLabel: "Confirmar", Confirm: true, Dismiss: true,
		}
	case "create_booking_link":
		title := previewString(preview, "title")
		if title == "" {
			title = "Link de agendamento"
		}
		finalAnswer = fmt.Sprintf("Preparei o link de agendamento **\"%s\"**. Deseja confirmar a criação?", title)
		card = domain.ChatCard{
			ID: pendingID, Type: "confirm", Title: "Criar link de agendamento",
			Subtitle: title, ActionLabel: "Confirmar", Confirm: true, Dismiss: true,
		}
	default:
		title := previewString(preview, "title")
		subtitle := joinPreviewParts(title, reason)
		if subtitle == "" {
			subtitle = "Confirme para prosseguir com a execução."
		}
		finalAnswer = "Preparei a ação solicitada. Deseja confirmar a execução?"
		card = domain.ChatCard{
			ID:          pendingID,
			Type:        "confirm",
			Title:       "Confirmar ação",
			Subtitle:    subtitle,
			ActionLabel: "Confirmar",
			Confirm:     true,
			Dismiss:     true,
		}
	}
	return
}

// FormatCancelledAction gera resposta amigável em PT-BR quando o usuário cancela uma ação pendente.
func FormatCancelledAction(operation string) string {
	switch operation {
	case "send_message":
		return "Envio da mensagem cancelado. Nada foi enviado."
	case "send_email":
		return "Envio do e-mail cancelado. Nada foi enviado."
	case "create_todo":
		return "Criação da tarefa cancelada. Nada foi criado."
	case "create_event":
		return "Agendamento cancelado. Nenhum evento foi criado."
	case "create_booking_link":
		return "Criação do link de agendamento cancelada."
	case "create_bot", "create_trigger":
		return "Criação da rotina cancelada."
	case "delete_todo", "delete_event", "delete_events_batch":
		return "Exclusão cancelada. Seus itens foram mantidos."
	default:
		return "Ação cancelada. Nenhuma alteração foi feita."
	}
}

// FormatActionError gera resposta amigável em PT-BR quando uma ação confirmada falha.
func FormatActionError(operation string, err error) string {
	switch operation {
	case "send_message", "send_email":
		return fmt.Sprintf("Não consegui concluir o envio: %v", err)
	default:
		return fmt.Sprintf("Não consegui concluir a ação solicitada: %v", err)
	}
}
