package finance

import (
	"context"
	"regexp"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

var externalAmountRe = regexp.MustCompile(`-?R\$\s*[0-9.,]+`)

func sanitizeExternalDescription(desc string) string {
	if strings.TrimSpace(desc) == "" {
		return ""
	}
	parts := strings.Split(desc, "·")
	var kept []string
	for _, p := range parts {
		trimmed := strings.TrimSpace(p)
		if trimmed == "" || externalAmountRe.MatchString(trimmed) {
			continue
		}
		kept = append(kept, trimmed)
	}
	return strings.Join(kept, " · ")
}

// SetCalendarPusher injeta o sincronizador de calendário externo (Google Calendar / CalDAV).
func (r *sqliteFinanceProRepo) SetCalendarPusher(pusher domain.CalendarSyncPusher) {
	r.calPusher = pusher
}

// SetCalendarPusher injeta o CalendarSyncPusher no repositório Pro subjacente (F12).
func (s *FinanceService) SetCalendarPusher(pusher domain.CalendarSyncPusher) {
	if pr, ok := s.proRepo.(*sqliteFinanceProRepo); ok {
		pr.SetCalendarPusher(pusher)
	}
}

func (r *sqliteFinanceProRepo) pushProjectedEventsToExternal(
	ctx context.Context,
	userID string,
	prefs *domain.FinanceCalendarSyncPrefs,
	upserted []*domain.Event,
	deletedIDs []string,
) {
	if r.calPusher == nil || prefs == nil || !prefs.PushToExternalCalendar {
		return
	}

	for _, ev := range upserted {
		if ev == nil {
			continue
		}
		pushEv := ev
		if prefs.HideAmountsInCalendar {
			copied := *ev
			copied.Description = sanitizeExternalDescription(ev.Description)
			pushEv = &copied
		}
		if err := r.calPusher.PushEvent(ctx, userID, pushEv); err == nil {
			_ = database.ExecuteQueuedWrite(ctx, func() error {
				_, execErr := r.db.ExecContext(ctx, `
					UPDATE finance_calendar_links
					SET synced_to_external = 1
					WHERE user_id = ? AND calendar_event_id = ?
				`, userID, ev.ID)
				return execErr
			})
		}
	}

	for _, evID := range deletedIDs {
		if evID == "" {
			continue
		}
		_ = r.calPusher.DeleteEvent(ctx, userID, evID)
	}
}
