package calsync

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/calendar/providers"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
)

type memSyncRepo struct {
	integrations []domain.CalendarIntegration
	mappings     []domain.ExternalEventMapping
}

func (m *memSyncRepo) UpsertIntegration(i *domain.CalendarIntegration) error {
	for idx := range m.integrations {
		if m.integrations[idx].UserID == i.UserID && m.integrations[idx].Provider == i.Provider {
			m.integrations[idx] = *i
			return nil
		}
	}
	m.integrations = append(m.integrations, *i)
	return nil
}

func (m *memSyncRepo) GetIntegration(userID, provider string) (*domain.CalendarIntegration, error) {
	for i := range m.integrations {
		if m.integrations[i].UserID == userID && m.integrations[i].Provider == provider {
			cp := m.integrations[i]
			return &cp, nil
		}
	}
	return nil, domain.ErrInvalidProvider
}

func (m *memSyncRepo) ListIntegrationsByUser(userID string) ([]domain.CalendarIntegration, error) {
	var out []domain.CalendarIntegration
	for _, i := range m.integrations {
		if i.UserID == userID {
			out = append(out, i)
		}
	}
	return out, nil
}

func (m *memSyncRepo) DeleteIntegration(string, string) error { return nil }

func (m *memSyncRepo) UpsertMapping(mp *domain.ExternalEventMapping) error {
	m.mappings = append(m.mappings, *mp)
	return nil
}

func (m *memSyncRepo) GetMappingByEventID(eventID, provider string) (*domain.ExternalEventMapping, error) {
	for i := range m.mappings {
		if m.mappings[i].EventID == eventID && m.mappings[i].Provider == provider {
			cp := m.mappings[i]
			return &cp, nil
		}
	}
	return nil, domain.ErrEventNotFound
}

func (m *memSyncRepo) GetMappingByExternalID(userID, provider, extID string) (*domain.ExternalEventMapping, error) {
	for i := range m.mappings {
		if m.mappings[i].UserID == userID && m.mappings[i].Provider == provider && m.mappings[i].ExternalEventID == extID {
			cp := m.mappings[i]
			return &cp, nil
		}
	}
	return nil, domain.ErrEventNotFound
}

func (m *memSyncRepo) DeleteMapping(string) error { return nil }

func (m *memSyncRepo) CreateTombstone(*domain.CalendarTombstone) error                { return nil }
func (m *memSyncRepo) ListTombstones(string, string) ([]domain.CalendarTombstone, error) { return nil, nil }
func (m *memSyncRepo) DeleteTombstone(string) error                                     { return nil }

type memEventRepo struct {
	domain.EventRepository
	events map[string]*domain.Event
}

func (r *memEventRepo) Create(e *domain.Event) error {
	cp := *e
	r.events[e.ID] = &cp
	return nil
}

func (r *memEventRepo) GetByID(id, _ string) (*domain.Event, error) {
	e, ok := r.events[id]
	if !ok {
		return nil, domain.ErrEventNotFound
	}
	cp := *e
	return &cp, nil
}

func (r *memEventRepo) ListByUser(string, time.Time, time.Time) ([]domain.Event, error) {
	return nil, nil
}

func (r *memEventRepo) Update(e *domain.Event) error {
	cp := *e
	r.events[e.ID] = &cp
	return nil
}

func (r *memEventRepo) Delete(id, _ string) error {
	delete(r.events, id)
	return nil
}

func (r *memEventRepo) CheckConflict(string, time.Time, time.Time, string) (*domain.ConflictInfo, error) {
	return &domain.ConflictInfo{}, nil
}

func (r *memEventRepo) DeleteByTitle(string, string) (int, error)                           { return 0, nil }
func (r *memEventRepo) UpdateTimesByTitle(string, string, time.Time, time.Time) (int, error) { return 0, nil }
func (r *memEventRepo) DeleteSeries(string, string) (int, error)                            { return 0, nil }
func (r *memEventRepo) UpdateSeries(*domain.Event) (int, error)                             { return 0, nil }
func (r *memEventRepo) ListUpcomingWithoutReminder(time.Time, time.Time) ([]domain.Event, error) {
	return nil, nil
}

func TestPushEvent_ComposioPropagatesMeetLink(t *testing.T) {
	const wantMeet = "https://meet.google.com/abc-defg-hij"
	var sawCreate bool

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/api/v3/connected_accounts"):
			_ = json.NewEncoder(w).Encode(map[string]any{
				"items": []map[string]any{
					{
						"id":      "ca_123",
						"user_id": "u1",
						"email":   "u1@example.com",
						"status":  "ACTIVE",
						"toolkit": map[string]any{"slug": "googlecalendar"},
					},
				},
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/v3/tools/execute/GOOGLECALENDAR_CREATE_EVENT":
			sawCreate = true
			_ = json.NewEncoder(w).Encode(map[string]any{
				"data": map[string]any{
					"id":          "gcal_evt_1",
					"etag":        "etag_1",
					"summary":     "Daily",
					"hangoutLink": wantMeet,
				},
			})
		default:
			t.Logf("unexpected request: %s %s", r.Method, r.URL.String())
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	client := composio.NewClient("test-key", srv.Client())
	client.SetBaseURL(srv.URL)

	syncRepo := &memSyncRepo{}
	eventRepo := &memEventRepo{events: make(map[string]*domain.Event)}
	svc := NewCalendarSyncService(syncRepo, eventRepo, "01234567890123456789012345678901")
	svc.SetComposioClient(client)
	svc.RegisterProvider(providers.NewComposioCalendarProvider(client))

	evt := &domain.Event{
		ID:       "evt-1",
		UserID:   "u1",
		Title:    "Daily",
		Location: "Google Meet",
		StartAt:  time.Now().UTC().Add(time.Hour),
		EndAt:    time.Now().UTC().Add(2 * time.Hour),
	}
	if err := eventRepo.Create(evt); err != nil {
		t.Fatalf("eventRepo.Create: %v", err)
	}

	if err := svc.PushEvent(context.Background(), "u1", evt); err != nil {
		t.Fatalf("PushEvent returned error: %v", err)
	}
	if !sawCreate {
		t.Fatalf("expected GOOGLECALENDAR_CREATE_EVENT to be called")
	}
	if evt.Location != wantMeet {
		t.Fatalf("expected evt.Location=%q, got %q", wantMeet, evt.Location)
	}
	stored, err := eventRepo.GetByID("evt-1", "u1")
	if err != nil {
		t.Fatalf("eventRepo.GetByID: %v", err)
	}
	if stored.Location != wantMeet {
		t.Fatalf("expected stored.Location=%q, got %q", wantMeet, stored.Location)
	}
	if len(syncRepo.integrations) != 0 {
		t.Fatalf("expected synthetic composio integration not to be persisted in sqlite")
	}
}
