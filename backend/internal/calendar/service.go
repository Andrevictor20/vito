package calendar

import (
	"context"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/calendar/providers"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/repository"
)

// CalendarService orquestra criação, listagem e detecção de conflitos de eventos.
type CalendarService struct {
	eventRepo      domain.EventRepository
	syncPusher     domain.CalendarSyncPusher
	entityLinkRepo *repository.EntityLinkRepository
}

// NewCalendarService instancia o serviço de calendário.
func NewCalendarService(eventRepo domain.EventRepository) *CalendarService {
	return &CalendarService{eventRepo: eventRepo}
}

// EventRepo expõe o repositório de eventos para subpacotes (ex: calendar/p2p).
func (s *CalendarService) EventRepo() domain.EventRepository {
	return s.eventRepo
}

// SetSyncPusher registra o serviço responsável por empurrar eventos para agendas remotas.
func (s *CalendarService) SetSyncPusher(pusher domain.CalendarSyncPusher) {
	s.syncPusher = pusher
}

// CreateEvent valida horários, checa conflitos e persiste o evento.
func (s *CalendarService) CreateEvent(userID, title, description, location string, startAt, endAt time.Time) (*domain.Event, *domain.ConflictInfo, error) {
	if title == "" {
		return nil, nil, errors.New("o título do evento é obrigatório")
	}
	if endAt.IsZero() || endAt.Before(startAt) || endAt.Equal(startAt) {
		endAt = startAt.Add(1 * time.Hour)
	}

	// Verifica se há conflito antes de salvar
	conflict, err := s.eventRepo.CheckConflict(userID, startAt, endAt, "")
	if err != nil {
		return nil, nil, err
	}
	if conflict != nil && conflict.HasConflict {
		conflict.SuggestedSlots = s.FindAlternativeSlots(userID, startAt, endAt, conflict)
	}

	now := time.Now().UTC()
	cat, col := providers.ClassifyEvent(title, description)
	event := &domain.Event{
		ID:          uuid.New().String(),
		UserID:      userID,
		Title:       title,
		Description: description,
		Location:    location,
		StartAt:     startAt,
		EndAt:       endAt,
		Category:    cat,
		Color:       col,
		CreatedAt:   now,
		UpdatedAt:   now,
	}

	if err := s.eventRepo.Create(event); err != nil {
		return nil, nil, err
	}
	s.linkEventEntity(event)

	if s.syncPusher != nil {
		go func(evt *domain.Event) {
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			defer cancel()
			if err := s.syncPusher.PushEvent(ctx, userID, evt); err != nil {
				log.Printf("[CalendarService] Falha ao sincronizar novo evento '%s' na agenda remota: %v", evt.Title, err)
			}
		}(event)
	}

	return event, conflict, nil
}

// CreateEventSync persiste o evento e, quando há syncPusher configurado, propaga
// sincronamente (timeout 5s) para obter o link real do Google Meet quando solicitado.
func (s *CalendarService) CreateEventSync(ctx context.Context, userID, title, description, location string, startAt, endAt time.Time, createMeet bool) (*domain.Event, *domain.ConflictInfo, bool, error) {
	if title == "" {
		return nil, nil, false, errors.New("o título do evento é obrigatório")
	}
	if endAt.IsZero() || endAt.Before(startAt) || endAt.Equal(startAt) {
		endAt = startAt.Add(1 * time.Hour)
	}

	conflict, err := s.eventRepo.CheckConflict(userID, startAt, endAt, "")
	if err != nil {
		return nil, nil, false, err
	}
	if conflict != nil && conflict.HasConflict {
		conflict.SuggestedSlots = s.FindAlternativeSlots(userID, startAt, endAt, conflict)
	}

	now := time.Now().UTC()
	cat, col := providers.ClassifyEvent(title, description)
	event := &domain.Event{
		ID:          uuid.New().String(),
		UserID:      userID,
		Title:       title,
		Description: description,
		Location:    location,
		StartAt:     startAt,
		EndAt:       endAt,
		Category:    cat,
		Color:       col,
		CreatedAt:   now,
		UpdatedAt:   now,
	}

	if err := s.eventRepo.Create(event); err != nil {
		return nil, nil, false, err
	}
	s.linkEventEntity(event)

	remoteSynced := false
	if s.syncPusher != nil {
		timeout := 5 * time.Second
		if createMeet {
			timeout = 10 * time.Second
		}
		pushCtx, cancel := context.WithTimeout(ctx, timeout)
		defer cancel()
		pushEvt := *event
		if createMeet && !strings.Contains(strings.ToLower(pushEvt.Location), "meet") {
			pushEvt.Location = "Google Meet"
		}
		if pErr := s.syncPusher.PushEvent(pushCtx, userID, &pushEvt); pErr != nil {
			log.Printf("[CalendarService] Falha ao sincronizar evento '%s' na agenda remota: %v", event.Title, pErr)
		} else {
			if strings.Contains(strings.ToLower(pushEvt.Location), "meet.google.com") {
				event.Location = pushEvt.Location
				remoteSynced = true
			} else if stored, getErr := s.eventRepo.GetByID(event.ID, userID); getErr == nil && stored != nil && strings.Contains(strings.ToLower(stored.Location), "meet.google.com") {
				event.Location = stored.Location
				remoteSynced = true
			}
		}
	}

	return event, conflict, remoteSynced, nil
}

// DeleteEvent remove um evento pertencente ao usuário.
func (s *CalendarService) DeleteEvent(id, userID string) error {
	if stored, err := s.eventRepo.GetByID(id, userID); err == nil {
		if err := rejectHolidayChange(stored); err != nil {
			return err
		}
	}
	if s.syncPusher != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		_ = s.syncPusher.DeleteEvent(ctx, userID, id)
		cancel()
	}
	err := s.eventRepo.Delete(id, userID)
	if err == domain.ErrEventNotFound && s.syncPusher != nil {
		// Se o syncPusher já excluiu o evento no SQLite, a exclusão foi bem-sucedida.
		return nil
	}
	return err
}

// DeleteEventWithOption remove um evento individual ou toda a série recorrente.
// Com allSeries=true apaga TUDO (backend + Google + mappings) para não restar notificação órfã.
func (s *CalendarService) DeleteEventWithOption(id, userID string, allSeries bool) (int, error) {
	if stored, err := s.eventRepo.GetByID(id, userID); err == nil {
		if err := rejectHolidayChange(stored); err != nil {
			return 0, err
		}
	}
	if allSeries {
		// Lista IDs da série ANTES de apagar para propagar cada um ao Google.
		orig, err := s.eventRepo.GetByID(id, userID)
		if err != nil {
			return 0, err
		}
		from := time.Now().Add(-60 * 24 * time.Hour)
		to := time.Now().Add(180 * 24 * time.Hour)
		if events, listErr := s.eventRepo.ListByUser(userID, from, to); listErr == nil && s.syncPusher != nil {
			for _, ev := range events {
				if strings.EqualFold(strings.TrimSpace(ev.Title), strings.TrimSpace(orig.Title)) {
					ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
					_ = s.syncPusher.DeleteEvent(ctx, userID, ev.ID)
					cancel()
				}
			}
		}
		return s.eventRepo.DeleteSeries(id, userID)
	}
	if s.syncPusher != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		_ = s.syncPusher.DeleteEvent(ctx, userID, id)
		cancel()
	}
	err := s.eventRepo.Delete(id, userID)
	if err == domain.ErrEventNotFound && s.syncPusher != nil {
		// Se o syncPusher já excluiu o evento no SQLite, a exclusão foi bem-sucedida.
		return 1, nil
	}
	if err != nil {
		return 0, err
	}
	return 1, nil
}

// UpdateEvent atualiza os dados de um evento ou de toda a sua série recorrente.
func (s *CalendarService) UpdateEvent(userID string, event *domain.Event, updateSeries bool) (*domain.Event, int, error) {
	if event.Title == "" {
		return nil, 0, errors.New("o título do evento é obrigatório")
	}
	if stored, err := s.eventRepo.GetByID(event.ID, userID); err == nil {
		if err := rejectHolidayChange(stored); err != nil {
			return nil, 0, err
		}
	}
	if event.EndAt.Before(event.StartAt) || event.EndAt.Equal(event.StartAt) {
		return nil, 0, errors.New("o horário de término deve ser após o início")
	}
	event.UserID = userID
	if event.Category == "" {
		cat, col := providers.ClassifyEvent(event.Title, event.Description)
		event.Category = cat
		if event.Color == "" {
			event.Color = col
		}
	}

	if s.syncPusher != nil {
		evCopy := *event
		go func(evt *domain.Event) {
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			defer cancel()
			if pErr := s.syncPusher.PushEvent(ctx, userID, evt); pErr != nil {
				log.Printf("[CalendarService] Falha ao propagar atualização de '%s' para syncPusher: %v", evt.Title, pErr)
			}
		}(&evCopy)
	}

	if updateSeries {
		count, err := s.eventRepo.UpdateSeries(event)
		if err != nil {
			return nil, 0, err
		}
		return event, count, nil
	}

	if err := s.eventRepo.Update(event); err != nil {
		return nil, 0, err
	}
	return event, 1, nil
}

// rejectHolidayChange barra edição/exclusão de feriados (P3: somente-leitura).
func rejectHolidayChange(ev *domain.Event) error {
	if ev != nil && ev.Category == "holiday" {
		return domain.ErrHolidayReadOnly
	}
	return nil
}

// DeleteEventsByTitle remove eventos que correspondam ao termo de busca (para comandos de voz/chat).
func (s *CalendarService) DeleteEventsByTitle(userID, titleQuery string) (int, error) {
	if s.syncPusher != nil {
		from := time.Now().Add(-60 * 24 * time.Hour)
		to := time.Now().Add(180 * 24 * time.Hour)
		events, listErr := s.eventRepo.ListByUser(userID, from, to)
		if listErr == nil {
			cleanQuery := strings.ToLower(strings.TrimSpace(titleQuery))
			for _, ev := range events {
				if strings.Contains(strings.ToLower(ev.Title), cleanQuery) {
					if ev.Category == "holiday" {
						continue // feriado nunca propaga delete (P3)
					}
					ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
					_ = s.syncPusher.DeleteEvent(ctx, userID, ev.ID)
					cancel()
				}
			}
		}
	}
	n, err := s.eventRepo.DeleteByTitle(userID, titleQuery)
	if err != nil {
		return n, err
	}
	if n == 0 && s.titleMatchesHolidays(userID, titleQuery) {
		return 0, domain.ErrHolidayReadOnly
	}
	return n, nil
}

// UpdateEventTimesByTitle ajusta o horário de início e término dos eventos que correspondam ao título.
func (s *CalendarService) UpdateEventTimesByTitle(userID, titleQuery string, newStart, newEnd time.Time) (int, error) {
	count, err := s.eventRepo.UpdateTimesByTitle(userID, titleQuery, newStart, newEnd)
	if err != nil {
		// O repo filtra feriados antes de contar: ausência total pode ser só-feriado (P3).
		if err == domain.ErrEventNotFound && s.titleMatchesHolidays(userID, titleQuery) {
			return 0, domain.ErrHolidayReadOnly
		}
		return count, err
	}
	if count == 0 && s.titleMatchesHolidays(userID, titleQuery) {
		return 0, domain.ErrHolidayReadOnly
	}

	if s.syncPusher != nil {
		from := newStart.Add(-48 * time.Hour)
		to := newEnd.Add(48 * time.Hour)
		events, listErr := s.eventRepo.ListByUser(userID, from, to)
		if listErr == nil {
			cleanQuery := strings.ToLower(strings.TrimSpace(titleQuery))
			for _, ev := range events {
				if strings.Contains(strings.ToLower(ev.Title), cleanQuery) {
					if ev.Category == "holiday" {
						continue // feriado nunca é reescrito nem propagado (P3)
					}
					evCopy := ev
					go func(evt *domain.Event) {
						ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
						defer cancel()
						if pErr := s.syncPusher.PushEvent(ctx, userID, evt); pErr != nil {
							log.Printf("[CalendarService] Falha ao propagar atualização de '%s' para syncPusher: %v", evt.Title, pErr)
						}
					}(&evCopy)
				}
			}
		}
	}

	return count, nil
}

// CreateRecurringEvents gera uma série de ocorrências para um evento recorrente (ex: semanal).
func (s *CalendarService) CreateRecurringEvents(userID, title, description, location string, startAt, endAt time.Time, recurrence string, count int) ([]*domain.Event, error) {
	if count <= 0 {
		count = 8 // default: próximas 8 ocorrências
	}
	if count > 52 {
		count = 52
	}

	dur := endAt.Sub(startAt)
	var created []*domain.Event
	now := time.Now().UTC()
	cat, col := providers.ClassifyEvent(title, description)

	for i := 0; i < count; i++ {
		var curStart, curEnd time.Time
		switch strings.ToUpper(recurrence) {
		case "DAILY":
			curStart = startAt.AddDate(0, 0, i)
		case "MONTHLY":
			curStart = startAt.AddDate(0, i, 0)
		case "WEEKLY":
			fallthrough
		default:
			curStart = startAt.AddDate(0, 0, i*7)
		}
		curEnd = curStart.Add(dur)

		ev := &domain.Event{
			ID:          uuid.New().String(),
			UserID:      userID,
			Title:       title,
			Description: description,
			Location:    location,
			StartAt:     curStart,
			EndAt:       curEnd,
			Category:    cat,
			Color:       col,
			Recurrence:  strings.ToUpper(recurrence),
			CreatedAt:   now,
			UpdatedAt:   now,
		}

		if err := s.eventRepo.Create(ev); err != nil {
			return created, err
		}
		if s.syncPusher != nil {
			go func(evt *domain.Event) {
				ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
				defer cancel()
				if err := s.syncPusher.PushEvent(ctx, userID, evt); err != nil {
					log.Printf("[CalendarService] Falha ao sincronizar evento recorrente '%s': %v", evt.Title, err)
				}
			}(ev)
		}
		created = append(created, ev)
	}

	return created, nil
}
