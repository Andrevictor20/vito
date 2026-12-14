package finance

import (
	"context"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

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
		if err := r.calPusher.PushEvent(ctx, userID, ev); err == nil {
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
