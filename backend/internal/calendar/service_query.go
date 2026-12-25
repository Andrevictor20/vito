package calendar

import (
	"fmt"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// FindAlternativeSlots sugere até 3 janelas livres adjacentes para resolver conflitos de agenda.
func (s *CalendarService) FindAlternativeSlots(userID string, requestedStart, requestedEnd time.Time, conflict *domain.ConflictInfo) []domain.TimeSlot {
	dur := requestedEnd.Sub(requestedStart)
	if dur <= 0 {
		dur = 1 * time.Hour
	}

	dayStart := time.Date(requestedStart.Year(), requestedStart.Month(), requestedStart.Day(), 0, 0, 0, 0, requestedStart.Location())
	dayEnd := dayStart.Add(24 * time.Hour)

	events, err := s.eventRepo.ListByUser(userID, dayStart, dayEnd)
	if err != nil {
		return nil
	}

	hasOverlap := func(start, end time.Time) bool {
		for _, e := range events {
			// Feriados e eventos de dia inteiro (>= 20h) não bloqueiam horários específicos
			if e.Category == "holiday" || e.EndAt.Sub(e.StartAt) >= 20*time.Hour {
				continue
			}
			if start.Before(e.EndAt) && end.After(e.StartAt) {
				return true
			}
		}
		return false
	}

	var suggestions []domain.TimeSlot

	var confEnd time.Time
	if conflict != nil && conflict.ConflictingID != "" {
		for _, e := range events {
			if e.ID == conflict.ConflictingID {
				confEnd = e.EndAt
				break
			}
		}
	}
	if confEnd.IsZero() {
		confEnd = requestedEnd
	}

	candidates := []time.Time{
		confEnd,
		confEnd.Add(30 * time.Minute),
		time.Date(requestedStart.Year(), requestedStart.Month(), requestedStart.Day(), 10, 30, 0, 0, requestedStart.Location()),
		time.Date(requestedStart.Year(), requestedStart.Month(), requestedStart.Day(), 14, 0, 0, 0, requestedStart.Location()),
		time.Date(requestedStart.Year(), requestedStart.Month(), requestedStart.Day(), 16, 0, 0, 0, requestedStart.Location()),
	}

	seen := make(map[int64]bool)
	for _, candStart := range candidates {
		candEnd := candStart.Add(dur)
		if candStart.Hour() < 7 || candEnd.Hour() > 22 || (candEnd.Hour() == 22 && candEnd.Minute() > 0) {
			continue
		}
		if seen[candStart.Unix()] {
			continue
		}
		if !hasOverlap(candStart, candEnd) {
			seen[candStart.Unix()] = true
			suggestions = append(suggestions, domain.TimeSlot{
				StartAt: candStart,
				EndAt:   candEnd,
				Label:   fmt.Sprintf("%s às %s", candStart.Format("15:04"), candEnd.Format("15:04")),
			})
			if len(suggestions) >= 3 {
				break
			}
		}
	}

	return suggestions
}

// ListEvents lista os eventos do usuário no intervalo especificado.
func (s *CalendarService) ListEvents(userID string, from, to time.Time) ([]domain.Event, error) {
	if to.Before(from) {
		to = from.Add(30 * 24 * time.Hour) // default para 30 dias à frente
	}
	return s.eventRepo.ListByUser(userID, from, to)
}

// ListEventsPaged lista com paginação opcional (BACK-05; limit<=0 = tudo).
func (s *CalendarService) ListEventsPaged(userID string, from, to time.Time, limit, offset int) ([]domain.Event, error) {
	if to.Before(from) {
		to = from.Add(30 * 24 * time.Hour)
	}
	if limit > 200 {
		limit = 200
	}
	if offset < 0 {
		offset = 0
	}
	return s.eventRepo.ListByUserPaged(userID, from, to, limit, offset)
}

// GetEventByID busca um evento pelo ID exato pertencente ao usuário.
func (s *CalendarService) GetEventByID(id, userID string) (*domain.Event, error) {
	return s.eventRepo.GetByID(id, userID)
}

// titleMatchesHolidays informa se o termo só encontra feriados (P3).
func (s *CalendarService) titleMatchesHolidays(userID, titleQuery string) bool {
	clean := strings.ToLower(strings.TrimSpace(titleQuery))
	if clean == "" {
		return false
	}
	from := time.Now().Add(-365 * 24 * time.Hour)
	to := time.Now().Add(365 * 24 * time.Hour)
	events, err := s.eventRepo.ListByUser(userID, from, to)
	if err != nil {
		return false
	}
	found := false
	for _, ev := range events {
		if strings.Contains(strings.ToLower(ev.Title), clean) {
			found = true
			if ev.Category != "holiday" {
				return false
			}
		}
	}
	return found
}

// CountMatchingEventsByTitle conta quantos eventos não-feriado correspondem ao título informado.
func (s *CalendarService) CountMatchingEventsByTitle(userID, titleQuery string) int {
	clean := strings.ToLower(strings.TrimSpace(titleQuery))
	if clean == "" {
		return 0
	}
	from := time.Now().Add(-365 * 24 * time.Hour)
	to := time.Now().Add(365 * 24 * time.Hour)
	events, err := s.eventRepo.ListByUser(userID, from, to)
	if err != nil {
		return 0
	}
	count := 0
	for _, ev := range events {
		if ev.Category == "holiday" {
			continue
		}
		if strings.Contains(strings.ToLower(ev.Title), clean) {
			count++
		}
	}
	return count
}
