package utilities

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// ReminderCreator abstrai a criação de tarefa com prazo para disparar via TodoReminderWorker.
type ReminderCreator interface {
	CreateTodo(userID, title, priority string, dueDate *time.Time) (*domain.Todo, error)
}

// CreateQuickReminder agenda um lembrete pontual curto reutilizando o TodoReminderWorker existente.
func CreateQuickReminder(ctx context.Context, creator ReminderCreator, userID, message string, triggerInMinutes int, triggerAt string) (*domain.Todo, time.Time, error) {
	if creator == nil {
		return nil, time.Time{}, fmt.Errorf("serviço de lembretes não configurado")
	}
	msg := strings.TrimSpace(message)
	if msg == "" {
		return nil, time.Time{}, fmt.Errorf("mensagem do lembrete é obrigatória")
	}
	if strings.TrimSpace(userID) == "" {
		return nil, time.Time{}, fmt.Errorf("usuário não identificado")
	}

	var due time.Time
	if triggerInMinutes > 0 {
		due = time.Now().Add(time.Duration(triggerInMinutes) * time.Minute)
	} else if raw := strings.TrimSpace(triggerAt); raw != "" {
		parsed, err := parseReminderTime(raw)
		if err != nil {
			return nil, time.Time{}, err
		}
		due = parsed
	} else {
		return nil, time.Time{}, fmt.Errorf("informe trigger_in_minutes ou trigger_at")
	}

	todo, err := creator.CreateTodo(userID, "Lembrete: "+msg, "high", &due)
	if err != nil {
		return nil, time.Time{}, err
	}
	return todo, due, nil
}

func parseReminderTime(raw string) (time.Time, error) {
	loc := time.Local
	for _, layout := range []string{time.RFC3339, "2006-01-02T15:04:05", "2006-01-02 15:04", "15:04"} {
		if t, err := time.ParseInLocation(layout, raw, loc); err == nil {
			if layout == "15:04" {
				now := time.Now().In(loc)
				t = time.Date(now.Year(), now.Month(), now.Day(), t.Hour(), t.Minute(), 0, 0, loc)
				if t.Before(now) {
					t = t.Add(24 * time.Hour)
				}
			}
			return t, nil
		}
	}
	return time.Time{}, fmt.Errorf("formato de horário inválido %q (use ISO 8601 ou HH:MM)", raw)
}
