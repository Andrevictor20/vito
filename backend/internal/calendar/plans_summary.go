package calendar

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

type PlansWeekDay struct {
	Date       string `json:"date"`
	EventCount int    `json:"event_count"`
	TaskCount  int    `json:"task_count"`
	HasHoliday bool   `json:"has_holiday"`
}

type PlansItem struct {
	ID           string `json:"id"`
	Kind         string `json:"kind"` // "event" | "task" | "holiday" | "reminder"
	Title        string `json:"title"`
	Subtitle     string `json:"subtitle,omitempty"`
	StartAt      string `json:"start_at,omitempty"`
	EndAt        string `json:"end_at,omitempty"`
	DueDate      string `json:"due_date,omitempty"`
	RemindAt     string `json:"remind_at,omitempty"`
	RemindRepeat string `json:"remind_repeat,omitempty"`
	Priority     string `json:"priority,omitempty"`
	Status       string `json:"status,omitempty"`
	AllDay       bool   `json:"all_day,omitempty"`
	IsOverdue    bool   `json:"is_overdue,omitempty"`
	AgeDays      int    `json:"age_days,omitempty"`
}

type PlansOverview struct {
	Date             string         `json:"date"`
	TodayCount       int            `json:"today_count"`
	AvailabilityHint string         `json:"availability_hint"`
	WeekStrip        []PlansWeekDay `json:"week_strip"`
	Today            []PlansItem    `json:"today"`
	UpNext           []PlansItem    `json:"up_next"`
	StaleTasks       []PlansItem    `json:"stale_tasks"`
	BacklogAndDone   []PlansItem    `json:"backlog_and_done"`
}

// BuildPlansOverview é a fonte única de contagem para Planos (ex-Agenda & Tarefas).
func BuildPlansOverview(ctx context.Context, db *sql.DB, userID string, targetDate time.Time, now time.Time) (PlansOverview, error) {
	if targetDate.IsZero() {
		targetDate = time.Now().UTC()
	}
	if now.IsZero() {
		now = time.Now().UTC()
	}
	dayStart := time.Date(targetDate.Year(), targetDate.Month(), targetDate.Day(), 0, 0, 0, 0, time.UTC)
	dayEnd := dayStart.AddDate(0, 0, 1)
	tomorrowStart := dayEnd
	weekEnd := dayStart.AddDate(0, 0, 7)

	// Início da faixa semanal (domingo da semana de targetDate).
	offsetToSun := int(dayStart.Weekday())
	weekStripStart := dayStart.AddDate(0, 0, -offsetToSun)
	weekStripEnd := weekStripStart.AddDate(0, 0, 7)

	out := PlansOverview{
		Date:      dayStart.Format("2006-01-02"),
		WeekStrip: make([]PlansWeekDay, 7),
	}
	weekIdx := map[string]int{}
	for i := 0; i < 7; i++ {
		d := weekStripStart.AddDate(0, 0, i).Format("2006-01-02")
		out.WeekStrip[i] = PlansWeekDay{Date: d}
		weekIdx[d] = i
	}

	// Carrega eventos no envelope [weekStripStart, weekEnd].
	evFrom := weekStripStart
	if dayStart.Before(evFrom) {
		evFrom = dayStart
	}
	evTo := weekEnd
	if weekStripEnd.After(evTo) {
		evTo = weekStripEnd
	}
	evRows, err := db.QueryContext(ctx, `
		SELECT id, title, COALESCE(description,''), COALESCE(location,''), start_at, end_at, COALESCE(source,''), COALESCE(category,'')
		FROM events
		WHERE user_id = ? AND end_at > ? AND start_at < ?
		ORDER BY start_at ASC
	`, userID, evFrom.Format(time.RFC3339), evTo.Format(time.RFC3339))
	if err != nil {
		return out, err
	}
	defer evRows.Close()

	todayEventIDs := map[string]bool{}
	var todayTimedEvents []struct{ start, end time.Time }
	todayHasHoliday := false

	for evRows.Next() {
		var id, title, desc, loc, startRaw, endRaw, src, cat string
		if err := evRows.Scan(&id, &title, &desc, &loc, &startRaw, &endRaw, &src, &cat); err != nil {
			return out, err
		}
		st := parsePlansTime(startRaw)
		en := parsePlansTime(endRaw)
		if st.IsZero() {
			continue
		}
		if en.IsZero() {
			en = st.Add(time.Hour)
		}
		isHoliday := strings.EqualFold(src, "holiday") || strings.EqualFold(cat, "holiday") || strings.Contains(strings.ToLower(title), "feriado")
		allDay := isHoliday || en.Sub(st) >= 23*time.Hour
		kind := "event"
		if isHoliday {
			kind = "holiday"
		}
		dayKey := st.UTC().Format("2006-01-02")
		if idx, ok := weekIdx[dayKey]; ok {
			out.WeekStrip[idx].EventCount++
			if isHoliday {
				out.WeekStrip[idx].HasHoliday = true
			}
		}

		sub := loc
		if sub == "" {
			sub = desc
		}
		item := PlansItem{
			ID:       id,
			Kind:     kind,
			Title:    title,
			Subtitle: sub,
			StartAt:  st.UTC().Format(time.RFC3339),
			EndAt:    en.UTC().Format(time.RFC3339),
			AllDay:   allDay,
		}

		overlapsToday := en.After(dayStart) && st.Before(dayEnd)
		if overlapsToday {
			todayEventIDs[id] = true
			out.Today = append(out.Today, item)
			if isHoliday {
				todayHasHoliday = true
			} else if !allDay {
				todayTimedEvents = append(todayTimedEvents, struct{ start, end time.Time }{st, en})
			}
		} else if !st.Before(tomorrowStart) && st.Before(weekEnd) {
			// "Em seguida" estritamente a partir de amanhã, nunca repetindo itens de Hoje.
			if !todayEventIDs[id] {
				out.UpNext = append(out.UpNext, item)
			}
		}
	}
	if err := evRows.Err(); err != nil {
		return out, err
	}

	// Carrega tarefas e lembretes (todos).
	todoRows, err := db.QueryContext(ctx, `
		SELECT id, title, status, priority, COALESCE(due_date,''), COALESCE(remind_at,''), COALESCE(remind_repeat,'none'), created_at
		FROM todos
		WHERE user_id = ?
		ORDER BY created_at ASC
	`, userID)
	if err != nil {
		return out, err
	}
	defer todoRows.Close()

	for todoRows.Next() {
		var id, title, status, priority, dueRaw, remindRaw, remindRepeat, createdRaw string
		if err := todoRows.Scan(&id, &title, &status, &priority, &dueRaw, &remindRaw, &remindRepeat, &createdRaw); err != nil {
			return out, err
		}
		stLower := strings.ToLower(strings.TrimSpace(status))
		created := parsePlansTime(createdRaw)
		ageDays := 0
		if !created.IsZero() {
			ageDays = int(now.Sub(created).Hours() / 24)
			if ageDays < 0 {
				ageDays = 0
			}
		}
		repLower := strings.ToLower(strings.TrimSpace(remindRepeat))
		titleLower := strings.ToLower(strings.TrimSpace(title))
		kind := "task"
		subtitle := ""
		inferredRepeat := ""
		switch {
		case strings.Contains(titleLower, "a cada 30 min") || strings.Contains(titleLower, "30 em 30"):
			inferredRepeat = "every_30m"
		case strings.Contains(titleLower, "a cada 15 min") || strings.Contains(titleLower, "15 em 15"):
			inferredRepeat = "every_15m"
		case strings.Contains(titleLower, "a cada 1 hora") || strings.Contains(titleLower, "a cada hora") || strings.Contains(titleLower, "de hora em hora"):
			inferredRepeat = "hourly"
		case strings.Contains(titleLower, "todo dia") || strings.Contains(titleLower, "diariamente"):
			inferredRepeat = "daily"
		}
		if repLower == "" || repLower == "none" {
			repLower = inferredRepeat
		}
		if (repLower != "" && repLower != "none") || strings.TrimSpace(remindRaw) != "" {
			kind = "reminder"
			if repLower != "" && repLower != "none" {
				subtitle = formatRepeatLabelPT(repLower)
				// Lembretes de hábito/intervalo curto operam apenas em janela ativa diurna (08h às 22h).
				if isShortIntervalHabit(repLower, titleLower) {
					subtitle += " · 08h às 22h"
				}
			}
		}
		item := PlansItem{
			ID:           id,
			Kind:         kind,
			Title:        title,
			Subtitle:     subtitle,
			Status:       status,
			Priority:     priority,
			DueDate:      dueRaw,
			RemindAt:     remindRaw,
			RemindRepeat: remindRepeat,
			AgeDays:      ageDays,
		}
		if stLower == "completed" || stLower == "done" || stLower == "archived" {
			out.BacklogAndDone = append(out.BacklogAndDone, item)
			continue
		}

		// Lembretes recorrentes aparecem sempre em Hoje.
		if kind == "reminder" && repLower != "" && repLower != "none" {
			out.Today = append(out.Today, item)
			continue
		}

		due := parsePlansTime(dueRaw)
		if due.IsZero() {
			due = parsePlansTime(remindRaw)
		}
		if !due.IsZero() {
			dk := due.UTC().Format("2006-01-02")
			if idx, ok := weekIdx[dk]; ok {
				out.WeekStrip[idx].TaskCount++
			}
			if due.Before(dayStart) {
				item.IsOverdue = true
				out.Today = append(out.Today, item)
			} else if due.Before(dayEnd) {
				out.Today = append(out.Today, item)
			} else if due.Before(weekEnd) {
				out.UpNext = append(out.UpNext, item)
			} else {
				out.BacklogAndDone = append(out.BacklogAndDone, item)
			}
		} else {
			out.BacklogAndDone = append(out.BacklogAndDone, item)
		}

		// Pendência antiga: tarefa aberta há > 7 dias.
		if ageDays > 7 && kind == "task" {
			out.StaleTasks = append(out.StaleTasks, item)
		}
	}
	if err := todoRows.Err(); err != nil {
		return out, err
	}

	// Inclui rotinas/gatilhos ativos de lembrete (ex.: "Me lembre de beber água a cada 30 min").
	trigRows, err := db.QueryContext(ctx, `
		SELECT id, title, COALESCE(category,''), COALESCE(frequency,''), COALESCE(query,''), COALESCE(scheduled_time,'')
		FROM triggers
		WHERE user_id = ? AND LOWER(status) = 'active'
	`, userID)
	if err == nil {
		for trigRows.Next() {
			var id, title, cat, freq, query, sched string
			if err := trigRows.Scan(&id, &title, &cat, &freq, &query, &sched); err != nil {
				continue
			}
			tl := strings.ToLower(title + " " + cat + " " + query)
			if !strings.Contains(tl, "lembr") && !strings.Contains(tl, "água") && !strings.Contains(tl, "agua") &&
				!strings.Contains(tl, "remédio") && !strings.Contains(tl, "remedio") && !strings.Contains(tl, "medic") &&
				!strings.Contains(strings.ToLower(cat), "reminder") && !strings.Contains(strings.ToLower(cat), "lembrete") {
				continue
			}
			sub := formatTriggerFrequencyPT(freq, sched)
			out.Today = append(out.Today, PlansItem{
				ID:           "trig_" + id,
				Kind:         "reminder",
				Title:        title,
				Subtitle:     sub,
				RemindRepeat: freq,
				Status:       "active",
			})
		}
		_ = trigRows.Close()
	}

	sort.SliceStable(out.Today, func(i, j int) bool {
		return plansTodayRank(out.Today[i]) < plansTodayRank(out.Today[j])
	})
	out.TodayCount = len(out.Today)
	out.AvailabilityHint = computeAvailabilityHint(todayHasHoliday, todayTimedEvents, dayStart)
	return out, nil
}

func plansTodayRank(it PlansItem) int {
	if it.Kind == "holiday" {
		return 0
	}
	if it.IsOverdue {
		return 1
	}
	if it.Kind == "event" {
		return 2
	}
	return 3
}

func computeAvailabilityHint(hasHoliday bool, timed []struct{ start, end time.Time }, dayStart time.Time) string {
	if len(timed) == 0 {
		if hasHoliday {
			return "Feriado · agenda livre"
		}
		return "Dia livre para focar"
	}
	loc := dayStart.Location()
	normalized := make([]struct{ start, end time.Time }, len(timed))
	for i, ev := range timed {
		normalized[i] = struct{ start, end time.Time }{
			start: ev.start.In(loc),
			end:   ev.end.In(loc),
		}
	}
	sort.Slice(normalized, func(i, j int) bool { return normalized[i].start.Before(normalized[j].start) })
	workStart := dayStart.Add(9 * time.Hour)
	workEnd := dayStart.Add(18 * time.Hour)
	cursor := workStart
	for _, ev := range normalized {
		if !ev.end.After(cursor) {
			continue
		}
		if ev.start.Sub(cursor) >= 2*time.Hour {
			return fmt.Sprintf("Livre das %02dh às %02dh", cursor.Hour(), ev.start.Hour())
		}
		if ev.end.After(cursor) {
			cursor = ev.end
		}
	}
	if workEnd.Sub(cursor) >= time.Hour {
		return fmt.Sprintf("Livre a partir das %02dh", cursor.Hour())
	}
	return fmt.Sprintf("%d compromissos hoje", len(normalized))
}

func formatTriggerFrequencyPT(freq, sched string) string {
	fl := strings.ToLower(strings.TrimSpace(freq))
	switch {
	case strings.Contains(fl, "30"):
		return "A cada 30 min"
	case strings.Contains(fl, "15"):
		return "A cada 15 min"
	case strings.Contains(fl, "hour") || strings.Contains(fl, "1h"):
		return "A cada 1 hora"
	case sched != "":
		return "Todo dia às " + sched
	default:
		return formatRepeatLabelPT(fl)
	}
}

func isShortIntervalHabit(rep, titleLower string) bool {
	if rep == "every_15m" || rep == "15m" || rep == "every_30m" || rep == "30m" || rep == "hourly" || rep == "every_1h" || rep == "1h" {
		return true
	}
	return strings.Contains(titleLower, "água") || strings.Contains(titleLower, "agua") || strings.Contains(titleLower, "alongar") || strings.Contains(titleLower, "postura")
}

func formatRepeatLabelPT(rep string) string {
	switch rep {
	case "every_15m", "15m":
		return "A cada 15 min"
	case "every_30m", "30m":
		return "A cada 30 min"
	case "hourly", "every_1h", "1h":
		return "A cada 1 hora"
	case "daily":
		return "Todo dia"
	case "weekly":
		return "Toda semana"
	default:
		return "Lembrete recorrente"
	}
}

func parsePlansTime(raw string) time.Time {
	s := strings.TrimSpace(raw)
	if s == "" {
		return time.Time{}
	}
	for _, layout := range []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02 15:04:05 -0700 MST",
		"2006-01-02 15:04:05.999999999 -0700 MST",
		"2006-01-02 15:04:05 +0000 UTC",
		"2006-01-02 15:04:05Z07:00",
		"2006-01-02 15:04:05",
		"2006-01-02T15:04:05",
		"2006-01-02",
	} {
		if t, err := time.Parse(layout, s); err == nil {
			return t.UTC()
		}
	}
	if len(s) >= 10 {
		if t, err := time.Parse("2006-01-02", s[:10]); err == nil {
			return t.UTC()
		}
	}
	return time.Time{}
}

// PlansOverviewHandler expõe GET /api/v1/plans/overview?date=YYYY-MM-DD.
func PlansOverviewHandler(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID, ok := middleware.UserIDFromContext(r.Context())
		if !ok {
			httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
			return
		}
		target := time.Now().UTC()
		if raw := strings.TrimSpace(r.URL.Query().Get("date")); raw != "" {
			if parsed, err := time.Parse("2006-01-02", raw); err == nil {
				target = parsed.UTC()
			}
		}
		ov, err := BuildPlansOverview(r.Context(), db, userID, target, time.Now().UTC())
		if err != nil {
			httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao montar resumo de planos")
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(ov)
	}
}
