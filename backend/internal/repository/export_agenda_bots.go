package repository

import (
	"context"
	"database/sql"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func collectAgendaAndBotsExport(ctx context.Context, db *sql.DB, userID string, filter domain.ExportFilter, data *domain.LGPDExportData) {
	data.Events = []domain.Event{}
	data.Meetings = []domain.ExportedMeeting{}
	data.BookingAppointments = []domain.ExportedBookingAppointment{}
	data.Todos = []domain.Todo{}
	data.TodoSubtasks = []domain.ExportedSubtask{}
	data.Bots = []domain.Bot{}
	data.BotActions = []domain.ExportedBotAction{}
	data.SupportRequests = []domain.SupportRequest{}
	data.AIContentReports = []domain.AIContentReport{}
	data.ComplianceRequests = []domain.AccountComplianceRequest{}

	// Eventos filtrados por start_at.
	evClause, evArgs := buildTimeClause("start_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, title, COALESCE(description, ''), COALESCE(location, ''), start_at, end_at, COALESCE(category, ''), created_at
		FROM events WHERE user_id = ?`+evClause+` ORDER BY start_at ASC
	`, append([]any{userID}, evArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var e domain.Event
			if rows.Scan(&e.ID, &e.Title, &e.Description, &e.Location, &e.StartAt, &e.EndAt, &e.Category, &e.CreatedAt) == nil {
				e.UserID = userID
				data.Events = append(data.Events, e)
			}
		}
	}

	// Reuniões filtradas por created_at.
	mClause, mArgs := buildTimeClause("created_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, title, COALESCE(description, ''), duration_minutes, mode, status, confirmed_slot_start, confirmed_slot_end, created_at
		FROM meetings WHERE user_id = ?`+mClause+` ORDER BY created_at DESC
	`, append([]any{userID}, mArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var m domain.ExportedMeeting
			var sStart, sEnd sql.NullTime
			if rows.Scan(&m.ID, &m.Title, &m.Description, &m.DurationMinutes, &m.Mode, &m.Status, &sStart, &sEnd, &m.CreatedAt) == nil {
				if sStart.Valid {
					t := sStart.Time.UTC()
					m.ConfirmedSlotStart = &t
				}
				if sEnd.Valid {
					t := sEnd.Time.UTC()
					m.ConfirmedSlotEnd = &t
				}
				data.Meetings = append(data.Meetings, m)
			}
		}
	}

	// Agendamentos (booking) filtrados por start_at.
	bkClause, bkArgs := buildTimeClause("start_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, guest_name, guest_email, COALESCE(guest_notes, ''), start_at, end_at, status, created_at
		FROM booking_appointments WHERE user_id = ?`+bkClause+` ORDER BY start_at DESC
	`, append([]any{userID}, bkArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var bk domain.ExportedBookingAppointment
			if rows.Scan(&bk.ID, &bk.GuestName, &bk.GuestEmail, &bk.GuestNotes, &bk.StartAt, &bk.EndAt, &bk.Status, &bk.CreatedAt) == nil {
				data.BookingAppointments = append(data.BookingAppointments, bk)
			}
		}
	}

	// Tarefas e subtarefas.
	tdClause, tdArgs := buildTimeClause("created_at", filter)
	todoIDs := map[string]struct{}{}
	if rows, err := db.QueryContext(ctx, `
		SELECT id, title, status, priority, COALESCE(category, ''), created_at
		FROM todos WHERE user_id = ?`+tdClause+` ORDER BY created_at DESC
	`, append([]any{userID}, tdArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var td domain.Todo
			if rows.Scan(&td.ID, &td.Title, &td.Status, &td.Priority, &td.Category, &td.CreatedAt) == nil {
				td.UserID = userID
				data.Todos = append(data.Todos, td)
				todoIDs[td.ID] = struct{}{}
			}
		}
	}

	if len(todoIDs) > 0 {
		if rows, err := db.QueryContext(ctx, `
			SELECT ts.id, ts.todo_id, ts.title, ts.completed, ts.created_at
			FROM todo_subtasks ts
			INNER JOIN todos t ON t.id = ts.todo_id
			WHERE t.user_id = ?
			ORDER BY ts.created_at ASC
		`, userID); err == nil {
			defer rows.Close()
			for rows.Next() {
				var st domain.ExportedSubtask
				var comp int
				if rows.Scan(&st.ID, &st.TodoID, &st.Title, &comp, &st.CreatedAt) == nil {
					if _, ok := todoIDs[st.TodoID]; ok {
						st.Completed = comp != 0
						data.TodoSubtasks = append(data.TodoSubtasks, st)
					}
				}
			}
		}
	}

	// Bots e ações (estado atual da automação).
	if rows, err := db.QueryContext(ctx, `
		SELECT id, title, COALESCE(goal, ''), status, created_at
		FROM triggers WHERE user_id = ? ORDER BY created_at DESC
	`, userID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var b domain.Bot
			if rows.Scan(&b.ID, &b.Title, &b.Goal, &b.Status, &b.CreatedAt) == nil {
				b.UserID = userID
				data.Bots = append(data.Bots, b)
			}
		}
	}

	if rows, err := db.QueryContext(ctx, `
		SELECT id, bot_id, action_key, policy, created_at
		FROM bot_actions WHERE user_id = ? ORDER BY created_at DESC
	`, userID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var ba domain.ExportedBotAction
			if rows.Scan(&ba.ID, &ba.BotID, &ba.ActionKey, &ba.Policy, &ba.CreatedAt) == nil {
				data.BotActions = append(data.BotActions, ba)
			}
		}
	}

	// Preferências de briefing (estado atual).
	var bs domain.ExportedBriefingSettings
	var enInt, wkInt int
	var lastSent sql.NullString
	if err := db.QueryRowContext(ctx, `
		SELECT enabled, scheduled_time, wakeup_alarm_early, COALESCE(last_sent_date, '')
		FROM user_briefing_settings WHERE user_id = ?
	`, userID).Scan(&enInt, &bs.ScheduledTime, &wkInt, &lastSent); err == nil {
		bs.Enabled = enInt != 0
		bs.WakeupAlarmEarly = wkInt != 0
		bs.LastSentDate = lastSent.String
		data.BriefingSettings = &bs
	}

	// Suporte, denúncias e histórico LGPD filtrados por data.
	srClause, srArgs := buildTimeClause("created_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, subject, message, status, created_at
		FROM support_requests WHERE user_id = ?`+srClause+` ORDER BY created_at DESC
	`, append([]any{userID}, srArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var sr domain.SupportRequest
			if rows.Scan(&sr.ID, &sr.Subject, &sr.Message, &sr.Status, &sr.CreatedAt) == nil {
				sr.UserID = userID
				data.SupportRequests = append(data.SupportRequests, sr)
			}
		}
	}

	repClause, repArgs := buildTimeClause("created_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, COALESCE(thread_id, ''), reason, created_at
		FROM ai_content_reports WHERE user_id = ?`+repClause+` ORDER BY created_at DESC
	`, append([]any{userID}, repArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var rep domain.AIContentReport
			if rows.Scan(&rep.ID, &rep.ThreadID, &rep.Reason, &rep.CreatedAt) == nil {
				rep.UserID = userID
				data.AIContentReports = append(data.AIContentReports, rep)
			}
		}
	}

	crClause, crArgs := buildTimeClause("requested_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, kind, status, requested_at, scheduled_for
		FROM account_compliance_requests WHERE user_id = ?`+crClause+` ORDER BY requested_at DESC
	`, append([]any{userID}, crArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var item domain.AccountComplianceRequest
			var kind string
			var sched sql.NullTime
			if rows.Scan(&item.ID, &kind, &item.Status, &item.RequestedAt, &sched) == nil {
				item.UserID = userID
				item.Kind = domain.ComplianceRequestKind(kind)
				if sched.Valid {
					t := sched.Time.UTC()
					item.ScheduledFor = &t
				}
				data.ComplianceRequests = append(data.ComplianceRequests, item)
			}
		}
	}
}
