package calendar

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/timeutil"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/google/uuid"
)

// CalendarServiceContract define o contrato necessário do CalendarService.
type CalendarServiceContract interface {
	GetEvents(ctx context.Context, userID string, start, end time.Time) ([]*domain.Event, error)
	CreateEvent(ctx context.Context, event *domain.Event) error
	DeleteEvent(ctx context.Context, id, userID string) error
}

type CalendarToolset struct {
	calService CalendarServiceContract
}

func NewCalendarToolset(svc CalendarServiceContract) *CalendarToolset {
	return &CalendarToolset{calService: svc}
}

// NewCalendarToolsetFromService constrói o CalendarToolset diretamente a partir de *CalendarService.
func NewCalendarToolsetFromService(svc *CalendarService) *CalendarToolset {
	if svc == nil {
		return NewCalendarToolset(nil)
	}
	return NewCalendarToolset(&calendarServiceAdapter{svc: svc})
}

type calendarServiceAdapter struct {
	svc *CalendarService
}

func (a *calendarServiceAdapter) GetEvents(_ context.Context, userID string, start, end time.Time) ([]*domain.Event, error) {
	events, err := a.svc.ListEvents(userID, start, end)
	if err != nil {
		return nil, err
	}
	res := make([]*domain.Event, 0, len(events))
	for i := range events {
		res = append(res, &events[i])
	}
	return res, nil
}

func (a *calendarServiceAdapter) CreateEvent(_ context.Context, event *domain.Event) error {
	_, err := a.CreateEventWithConflict(context.Background(), event)
	return err
}

func (a *calendarServiceAdapter) CreateEventWithConflict(_ context.Context, event *domain.Event) (*domain.ConflictInfo, error) {
	created, conflict, err := a.svc.CreateEvent(event.UserID, event.Title, event.Description, event.Location, event.StartAt, event.EndAt)
	if err != nil {
		return nil, err
	}
	if created != nil {
		*event = *created
	}
	return conflict, nil
}

func (a *calendarServiceAdapter) CreateEventSyncWithConflict(ctx context.Context, event *domain.Event, createMeet bool) (*domain.ConflictInfo, bool, error) {
	created, conflict, remoteSynced, err := a.svc.CreateEventSync(ctx, event.UserID, event.Title, event.Description, event.Location, event.StartAt, event.EndAt, createMeet)
	if err != nil {
		return nil, false, err
	}
	if created != nil {
		*event = *created
	}
	return conflict, remoteSynced, nil
}

func (a *calendarServiceAdapter) DeleteEvent(_ context.Context, id, userID string) error {
	return a.svc.DeleteEvent(id, userID)
}

func (t *CalendarToolset) Name() domain.ToolsetName {
	return domain.ToolsetCalendar
}

func (t *CalendarToolset) Description() string {
	return "Gerencia eventos, reuniões e horários na agenda do Google Calendar / SQLite do usuário."
}

func (t *CalendarToolset) IsWriteOperation(op string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	preview := make(map[string]any)
	_ = json.Unmarshal(rawParams, &preview)

	switch op {
	case "create_event":
		return true, false, preview
	case "delete_event":
		return true, true, preview
	default:
		return false, false, preview
	}
}

func (t *CalendarToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, op string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	var params struct {
		Title       string   `json:"title"`
		Description string   `json:"description"`
		Location    string   `json:"location"`
		StartTime   string   `json:"start_time"`
		EndTime     string   `json:"end_time"`
		CreateMeet  bool     `json:"create_meet"`
		Attendees   []string `json:"attendees"`
		EventID     string   `json:"event_id"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}
	loc := timeutil.SaoPauloLocation()

	switch op {
	case "create_event":
		title := strings.TrimSpace(params.Title)
		if title == "" {
			title = "Reunião"
		}
		start := timeutil.ParseFlexibleDateTime(params.StartTime)
		if start.IsZero() {
			start = time.Now().Add(1 * time.Hour)
		}
		end := timeutil.ParseFlexibleDateTime(params.EndTime)
		if end.IsZero() || end.Before(start) || end.Equal(start) {
			end = start.Add(1 * time.Hour)
		}
		evt := &domain.Event{
			ID:          uuid.New().String(),
			UserID:      execCtx.UserID,
			Title:       title,
			Description: params.Description,
			Location:    strings.TrimSpace(params.Location),
			StartAt:     start,
			EndAt:       end,
			CreatedAt:   time.Now().UTC(),
			UpdatedAt:   time.Now().UTC(),
		}
		var conflict *domain.ConflictInfo
		if t.calService != nil {
			if params.CreateMeet {
				if syncAware, ok := t.calService.(interface {
					CreateEventSyncWithConflict(ctx context.Context, event *domain.Event, createMeet bool) (*domain.ConflictInfo, bool, error)
				}); ok {
					var err error
					conflict, _, err = syncAware.CreateEventSyncWithConflict(ctx, evt, true)
					if err != nil {
						return nil, err
					}
				} else if err := t.calService.CreateEvent(ctx, evt); err != nil {
					return nil, err
				}
			} else if conflictAware, ok := t.calService.(interface {
				CreateEventWithConflict(ctx context.Context, event *domain.Event) (*domain.ConflictInfo, error)
			}); ok {
				var err error
				conflict, err = conflictAware.CreateEventWithConflict(ctx, evt)
				if err != nil {
					return nil, err
				}
			} else if err := t.calService.CreateEvent(ctx, evt); err != nil {
				return nil, err
			}
		}
		evStart, evEnd := evt.StartAt.In(loc), evt.EndAt.In(loc)
		summary := fmt.Sprintf("Evento '%s' agendado com sucesso para %s até %s.", evt.Title, evStart.Format("02/01 15:04"), evEnd.Format("15:04"))
		var data any = evt
		if conflict != nil && conflict.HasConflict {
			summary = fmt.Sprintf("Evento '%s' agendado para %s até %s, mas há conflito com '%s'.", evt.Title, evStart.Format("02/01 15:04"), evEnd.Format("15:04"), conflict.ConflictingTitle)
			data = map[string]any{
				"event":    evt,
				"conflict": conflict,
			}
		}
		hasMeet := strings.Contains(strings.ToLower(evt.Location), "meet.google.com") || strings.Contains(strings.ToLower(evt.Description), "meet.google.com")
		cardSubtitle := fmt.Sprintf("%s - %s", evStart.Format("02/01 15:04"), evEnd.Format("15:04"))
		var cardData map[string]any
		if hasMeet {
			if meetURL := extractMeetLink(evt.Location, evt.Description); meetURL != "" {
				summary += fmt.Sprintf(" Link do Google Meet: %s", meetURL)
				cardSubtitle = fmt.Sprintf("%s - %s · %s", evStart.Format("02/01 15:04"), evEnd.Format("15:04"), meetURL)
				cardData = map[string]any{"meet_url": meetURL}
			}
		} else if params.CreateMeet {
			summary += " Atenção: evento criado sem link do Google Meet gerado (remote_synced: false)."
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          data,
			SummaryForLLM: summary,
			Cards: []domain.ChatCard{{
				ID:          evt.ID,
				Type:        "event",
				Title:       evt.Title,
				Subtitle:    cardSubtitle,
				ActionLabel: "Ver na Agenda",
				Data:        cardData,
			}},
		}, nil

	case "delete_event":
		eventID := strings.TrimSpace(params.EventID)
		if t.calService != nil && eventID != "" {
			err := t.calService.DeleteEvent(ctx, eventID, execCtx.UserID)
			if err != nil {
				now := time.Now()
				start := now.Add(-30 * 24 * time.Hour)
				end := now.Add(90 * 24 * time.Hour)
				if evts, listErr := t.calService.GetEvents(ctx, execCtx.UserID, start, end); listErr == nil {
					targetLower := strings.ToLower(eventID)
					for _, ev := range evts {
						if strings.Contains(strings.ToLower(ev.Title), targetLower) || strings.EqualFold(ev.ID, eventID) {
							if delErr := t.calService.DeleteEvent(ctx, ev.ID, execCtx.UserID); delErr == nil {
								eventID = ev.ID
								err = nil
								break
							}
						}
					}
				}
			}
			if err != nil {
				return nil, err
			}
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Evento %s removido com sucesso.", eventID),
		}, nil

	default: // "list_events"
		now := time.Now().In(loc)
		start := timeutil.ParseFlexibleDateTime(params.StartTime)
		if start.IsZero() {
			start = time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
		}
		end := timeutil.ParseFlexibleDateTime(params.EndTime)
		if end.IsZero() || !end.After(start) {
			end = start.Add(7 * 24 * time.Hour)
		}
		var evts []*domain.Event
		if t.calService != nil {
			evts, _ = t.calService.GetEvents(ctx, execCtx.UserID, start, end)
		}
		var cards []domain.ChatCard
		var sb strings.Builder
		var userSb strings.Builder
		sb.WriteString(fmt.Sprintf("Eventos encontrados (%d):\n", len(evts)))
		if len(evts) == 0 {
			userSb.WriteString("Nenhum compromisso encontrado para esse período.")
		} else {
			userSb.WriteString(fmt.Sprintf("**Compromissos (%d)**\n", len(evts)))
		}
		for _, e := range evts {
			evStart, evEnd := e.StartAt.In(loc), e.EndAt.In(loc)
			line := fmt.Sprintf("- %s: %s às %s [ID: %s]", e.Title, evStart.Format("02/01 15:04"), evEnd.Format("15:04"), e.ID)
			if src := strings.TrimSpace(e.Source); src != "" {
				line += fmt.Sprintf(" [Fonte: %s]", src)
			}
			if locStr := strings.TrimSpace(e.Location); locStr != "" {
				line += fmt.Sprintf(" [Local: %s]", locStr)
			}
			if desc := strings.TrimSpace(e.Description); desc != "" {
				descRunes := []rune(strings.Join(strings.Fields(desc), " "))
				if len(descRunes) > 120 {
					descRunes = append(descRunes[:117], '.', '.', '.')
				}
				line += fmt.Sprintf(" [Obs: %s]", string(descRunes))
			}
			sb.WriteString(line + "\n")
			userSb.WriteString(fmt.Sprintf("- **%s:** %s às %s\n", e.Title, evStart.Format("02/01 15:04"), evEnd.Format("15:04")))
			cards = append(cards, domain.ChatCard{
				ID:          e.ID,
				Type:        "event",
				Title:       e.Title,
				Subtitle:    evStart.Format("02/01 15:04"),
				ActionLabel: "Abrir Evento",
			})
		}
		return &domain.ToolExecutionResult{
			Status:         "COMPLETED",
			Data:           evts,
			SummaryForLLM:  sb.String(),
			SummaryForUser: strings.TrimSpace(userSb.String()),
			Cards:          cards,
		}, nil
	}
}

// BotActions declara as ações de agenda disponíveis para Bots (Plano 04 §3 / Fase 5).
func (t *CalendarToolset) BotActions() []domain.BotActionSpec {
	return []domain.BotActionSpec{
		{
			AppKey:      "gcal",
			ActionKey:   "gcal:free",
			Label:       "Ver horários livres",
			Description: "Consulta compromissos e horários disponíveis na agenda.",
			IsWrite:     false,
			AlwaysAsk:   false,
			Operations:  []string{"list_events", "check_conflicts"},
		},
		{
			AppKey:      "gcal",
			ActionKey:   "gcal:evt",
			Label:       "Criar evento",
			Description: "Cria um novo compromisso ou lembrete na agenda.",
			IsWrite:     true,
			AlwaysAsk:   false,
			Operations:  []string{"create_event"},
		},
	}
}

func extractMeetLink(values ...string) string {
	for _, v := range values {
		lower := strings.ToLower(v)
		idx := strings.Index(lower, "meet.google.com/")
		if idx == -1 {
			continue
		}
		start := idx
		if strings.HasPrefix(lower[:idx], "https://") || strings.Contains(lower[:idx], "https://") {
			if p := strings.LastIndex(lower[:idx], "https://"); p != -1 {
				start = p
			}
		} else if strings.Contains(lower[:idx], "http://") {
			if p := strings.LastIndex(lower[:idx], "http://"); p != -1 {
				start = p
			}
		}
		end := idx + len("meet.google.com/")
		for end < len(v) {
			ch := v[end]
			if ch == ' ' || ch == '\n' || ch == '\r' || ch == '\t' || ch == ')' || ch == ']' || ch == '>' || ch == '"' || ch == '\'' || ch == ',' || ch == ';' {
				break
			}
			end++
		}
		link := strings.TrimRight(v[start:end], ".")
		if !strings.HasPrefix(strings.ToLower(link), "http") {
			link = "https://" + link
		}
		return link
	}
	return ""
}
