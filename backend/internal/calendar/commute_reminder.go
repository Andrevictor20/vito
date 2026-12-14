package calendar

import (
	"context"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/timeutil"
	"github.com/andrevmp/vito/backend/internal/service"
)

// CommuteAlertEvaluator calcula horário de saída para eventos presenciais via Google Maps.
type CommuteAlertEvaluator interface {
	DefaultOriginForUser(ctx context.Context, userID string) string
	ComputeLeaveAlertSummary(ctx context.Context, userID, origin, destination string, eventStart time.Time) (leaveAt time.Time, summary string, err error)
}

// SetCommuteEvaluator conecta o avaliador preditivo de trânsito ao ReminderWorker.
func (w *ReminderWorker) SetCommuteEvaluator(eval CommuteAlertEvaluator) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.commuteEvaluator = eval
}

func (w *ReminderWorker) getCommuteEvaluator() CommuteAlertEvaluator {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.commuteEvaluator
}

func (w *ReminderWorker) dispatchCommuteAlerts(now time.Time) int {
	eval := w.getCommuteEvaluator()
	if eval == nil || w.eventRepo == nil {
		return 0
	}
	from := now.Add(15 * time.Minute).UTC()
	to := now.Add(55 * time.Minute).UTC()
	events, err := w.eventRepo.ListUpcomingUnreminded(from, to)
	if err != nil {
		return 0
	}

	dispatched := 0
	ctx := context.Background()
	for _, ev := range events {
		if IsAllDayEvent(ev) || strings.TrimSpace(ev.Location) == "" {
			continue
		}
		origin := eval.DefaultOriginForUser(ctx, ev.UserID)
		if origin == "" {
			continue
		}
		leaveAt, summary, err := eval.ComputeLeaveAlertSummary(ctx, ev.UserID, origin, ev.Location, ev.StartAt)
		if err != nil {
			continue
		}
		if now.Before(leaveAt.Add(-5 * time.Minute)) {
			continue
		}
		leaveStr := leaveAt.In(timeutil.SaoPauloLocation()).Format("15:04")
		title := fmt.Sprintf("Hora de sair · %s", ev.Title)
		body := fmt.Sprintf("Saia por volta das %s (%s até %s).", leaveStr, summary, ev.Location)
		cand := service.AttentionCandidate{
			UserID:       ev.UserID,
			SourceWorker: "commute_worker",
			Category:     "agenda",
			Urgency:      "normal",
			DedupKey:     fmt.Sprintf("commute_leave:%s", ev.ID),
			Title:        title,
			Body:         body,
			Now:          now,
		}
		allowed, dec := w.getAttentionBudget().ShouldDeliver(ctx, cand)
		if dec != nil && dec.Status == service.AttentionStatusDeferred {
			continue
		}
		if allowed && w.notifSvc != nil {
			sent, pushErr := w.notifSvc.SendPushToUser(ev.UserID, title, body, "default", map[string]any{
				"eventId":  ev.ID,
				"type":     "commute_leave",
				"title":    title,
				"leave_at": leaveAt.Format(time.RFC3339),
			})
			if pushErr != nil {
				log.Printf("[ReminderWorker] erro ao enviar alerta de saída %s: %v", ev.ID, pushErr)
			} else if sent > 0 {
				dispatched++
			}
		}
	}
	return dispatched
}
