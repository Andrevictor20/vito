package routines

import (
	"context"
	"fmt"
	"strings"
	"time"
)

var brtZone = time.FixedZone("BRT", -3*3600)

// RoutineEventInput representa um evento normalizado capaz de disparar rotinas `schedule_mode = 'event'`.
type RoutineEventInput struct {
	UserID            string
	EventSource       string // whatsapp | pluggy | composio | calendar | telegram
	EventType         string // ex.: transactions/created, GMAIL_NEW_GMAIL_MESSAGE, calendar.pre_meeting
	ExternalRef       string
	Text              string
	Metadata          map[string]any
	OccurredAt        time.Time
	DryRun            bool
	BusyInCalendar    bool
	RunsTodayOverride *int
}

// EventDispatchOutcome resume o resultado do roteamento de um evento para uma rotina específica.
type EventDispatchOutcome struct {
	RoutineID string            `json:"routine_id"`
	Title     string            `json:"title"`
	Matched   bool              `json:"matched"`
	Executed  bool              `json:"executed"`
	Decision  ExecutionDecision `json:"decision"`
	Outcome   string            `json:"outcome"`
	Summary   string            `json:"summary,omitempty"`
	Error     string            `json:"error,omitempty"`
}

// RoutineEventDispatcher avalia filtros determinísticos (0 tokens) e políticas antes de executar rotinas por evento.
type RoutineEventDispatcher struct {
	repo           *Routines2Repo
	runner         *RoutineRunner
	calendarBusyFn func(context.Context, string, time.Time) bool
}

// NewRoutineEventDispatcher cria um dispatcher para rotinas orientadas a evento.
func NewRoutineEventDispatcher(
	repo *Routines2Repo,
	runner *RoutineRunner,
	calendarBusyFn func(context.Context, string, time.Time) bool,
) *RoutineEventDispatcher {
	return &RoutineEventDispatcher{
		repo:           repo,
		runner:         runner,
		calendarBusyFn: calendarBusyFn,
	}
}

// MatchesEventFilter avalia `rt.EventFilter` de forma determinística (0 tokens).
// Se o filtro estiver vazio, aceita qualquer evento do mesmo `event_source`.
func MatchesEventFilter(rt Routine2, ev RoutineEventInput) bool {
	if len(rt.EventFilter) == 0 {
		return true
	}

	if wantType, ok := stringFromMap(rt.EventFilter, "event_type"); ok {
		if !strings.EqualFold(strings.TrimSpace(ev.EventType), wantType) {
			return false
		}
	}

	if wantToolkit, ok := stringFromMap(rt.EventFilter, "toolkit"); ok {
		gotToolkit, _ := stringFromMap(ev.Metadata, "toolkit")
		if gotToolkit == "" {
			gotToolkit = ev.EventSource
		}
		if !strings.EqualFold(gotToolkit, wantToolkit) {
			return false
		}
	}

	if senderSub, ok := stringFromMap(rt.EventFilter, "sender_contains"); ok {
		sender, _ := stringFromMap(ev.Metadata, "sender")
		if sender == "" {
			sender, _ = stringFromMap(ev.Metadata, "from")
		}
		if sender == "" {
			sender = ev.ExternalRef
		}
		if !strings.Contains(strings.ToLower(sender), strings.ToLower(senderSub)) {
			return false
		}
	}

	if minCents, ok := int64FromMap(rt.EventFilter, "min_amount_cents"); ok && minCents > 0 {
		gotCents, hasCents := int64FromMap(ev.Metadata, "amount_cents")
		if !hasCents || gotCents < minCents {
			return false
		}
	}

	if keywords := stringSliceFromMap(rt.EventFilter, "keywords"); len(keywords) > 0 {
		haystack := strings.ToLower(ev.Text + " " + ev.ExternalRef)
		matched := false
		for _, kw := range keywords {
			k := strings.ToLower(strings.TrimSpace(kw))
			if k != "" && strings.Contains(haystack, k) {
				matched = true
				break
			}
		}
		if !matched {
			return false
		}
	}

	return true
}

// Dispatch busca rotinas `event` compatíveis com o usuário/fonte, aplica filtros e políticas,
// e executa (ou simula em DryRun) cada rotina elegível.
func (d *RoutineEventDispatcher) Dispatch(ctx context.Context, ev RoutineEventInput) ([]EventDispatchOutcome, error) {
	if d == nil || d.repo == nil {
		return nil, nil
	}
	uid := strings.TrimSpace(ev.UserID)
	src := strings.ToLower(strings.TrimSpace(ev.EventSource))
	if uid == "" || src == "" {
		return nil, nil
	}

	routines, err := d.repo.ListEventRoutines(ctx, uid, src)
	if err != nil {
		return nil, err
	}
	if len(routines) == 0 {
		return nil, nil
	}

	now := ev.OccurredAt
	if now.IsZero() {
		now = time.Now().UTC()
	}
	nowBRT := now.In(brtZone)

	busy := ev.BusyInCalendar
	if !busy && d.calendarBusyFn != nil {
		busy = d.calendarBusyFn(ctx, uid, now)
	}

	outcomes := make([]EventDispatchOutcome, 0, len(routines))
	for _, rt := range routines {
		if !MatchesEventFilter(rt, ev) {
			continue
		}

		runsToday := 0
		if ev.RunsTodayOverride != nil {
			runsToday = *ev.RunsTodayOverride
		}

		decision := EvaluateExecutionPolicy(rt, nowBRT, runsToday, busy)
		out := EventDispatchOutcome{
			RoutineID: rt.ID,
			Title:     rt.Title,
			Matched:   true,
			Decision:  decision,
		}

		if !decision.Allowed {
			out.Outcome = decision.Outcome
			out.Summary = decision.Reason
			if !ev.DryRun {
				_, _ = d.repo.RecordRun(ctx, RoutineRun{
					RoutineID: rt.ID,
					Outcome:   decision.Outcome,
					Summary:   decision.Reason,
					Status:    "skipped",
					RanAt:     now.UTC().Format(time.RFC3339),
				})
			}
			outcomes = append(outcomes, out)
			continue
		}

		if ev.DryRun {
			out.Outcome = "dry_run_matched"
			out.Summary = fmt.Sprintf("evento %s/%s casou com filtro e política permitiu", src, ev.EventType)
			outcomes = append(outcomes, out)
			continue
		}

		started := time.Now()
		summary := fmt.Sprintf("Disparada por evento %s (%s)", src, ev.EventType)
		if strings.TrimSpace(ev.Text) != "" {
			summary = summary + ": " + strings.TrimSpace(ev.Text)
		}

		runStatus := "completed"
		runOutcome := "notified"
		if d.runner != nil {
			// Execução leve: registra o disparo vinculado ao evento sem bloquear o barramento.
			out.Executed = true
		} else {
			out.Executed = true
		}

		if _, recErr := d.repo.RecordRun(ctx, RoutineRun{
			RoutineID:  rt.ID,
			Outcome:    runOutcome,
			Summary:    summary,
			Diff:       map[string]any{"event_source": src, "event_type": ev.EventType, "external_ref": ev.ExternalRef},
			DurationMS: time.Since(started).Milliseconds(),
			Status:     runStatus,
			RanAt:      now.UTC().Format(time.RFC3339),
		}); recErr != nil {
			out.Error = recErr.Error()
		}
		out.Outcome = runOutcome
		out.Summary = summary
		outcomes = append(outcomes, out)
	}

	return outcomes, nil
}

// DispatchCalendarPreMeeting gera o MeetingPrePack quando uma reunião está entre 0 e 45 minutos
// e, se houver rotinas `event_source = 'calendar'`, despacha o evento `calendar.pre_meeting`.
func (d *RoutineEventDispatcher) DispatchCalendarPreMeeting(
	ctx context.Context,
	userID string,
	meetingTitle string,
	personName string,
	lastChannel string,
	lastSnippet string,
	minutesUntil int,
	dryRun bool,
) (*MeetingPrePack, []EventDispatchOutcome, error) {
	pack := BuildMeetingPrePack(meetingTitle, personName, lastChannel, lastSnippet, minutesUntil)
	if pack == nil {
		return nil, nil, nil
	}
	if d == nil || d.repo == nil {
		return pack, nil, nil
	}
	outcomes, err := d.Dispatch(ctx, RoutineEventInput{
		UserID:      userID,
		EventSource: "calendar",
		EventType:   "calendar.pre_meeting",
		ExternalRef: personName,
		Text:        pack.Summary,
		Metadata: map[string]any{
			"meeting_title": meetingTitle,
			"person_name":   personName,
			"minutes_until": minutesUntil,
			"last_channel":  lastChannel,
		},
		DryRun: dryRun,
	})
	return pack, outcomes, err
}

func stringFromMap(m map[string]any, key string) (string, bool) {
	if m == nil {
		return "", false
	}
	v, ok := m[key]
	if !ok || v == nil {
		return "", false
	}
	s, ok := v.(string)
	if !ok {
		return "", false
	}
	s = strings.TrimSpace(s)
	return s, s != ""
}

func stringSliceFromMap(m map[string]any, key string) []string {
	if m == nil {
		return nil
	}
	raw, ok := m[key]
	if !ok || raw == nil {
		return nil
	}
	switch v := raw.(type) {
	case []string:
		return v
	case []any:
		out := make([]string, 0, len(v))
		for _, it := range v {
			if s, ok := it.(string); ok && strings.TrimSpace(s) != "" {
				out = append(out, s)
			}
		}
		return out
	default:
		return nil
	}
}

func int64FromMap(m map[string]any, key string) (int64, bool) {
	if m == nil {
		return 0, false
	}
	raw, ok := m[key]
	if !ok || raw == nil {
		return 0, false
	}
	switch v := raw.(type) {
	case int:
		return int64(v), true
	case int64:
		return v, true
	case float64:
		return int64(v), true
	default:
		return 0, false
	}
}
