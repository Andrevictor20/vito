package providers_test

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

func TestComposioCalendarProvider_CRUD(t *testing.T) {
	var seenPaths []string
	var seenAPIKey string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenAPIKey = r.Header.Get("x-api-key")
		seenPaths = append(seenPaths, r.URL.Path)
		w.Header().Set("Content-Type", "application/json")
		switch {
		case strings.HasSuffix(r.URL.Path, "/GOOGLECALENDAR_EVENTS_LIST"):
			_ = json.NewEncoder(w).Encode(map[string]any{
				"data": map[string]any{
					"nextSyncToken": "sync-tok-1",
					"items": []map[string]any{
						{
							"id":      "evt-1",
							"summary": "Reunião semanal",
							"start":   map[string]any{"dateTime": "2026-12-29T14:00:00Z"},
							"end":     map[string]any{"dateTime": "2026-12-29T15:00:00Z"},
							"status":  "confirmed",
						},
					},
				},
			})
		case strings.HasSuffix(r.URL.Path, "/GOOGLECALENDAR_CREATE_EVENT"):
			_ = json.NewEncoder(w).Encode(map[string]any{
				"data": map[string]any{
					"id":          "evt-2",
					"summary":     "Call produto",
					"hangoutLink": "https://meet.google.com/abc-defg-hij",
					"htmlLink":    "https://calendar.google.com/event?eid=2",
				},
			})
		case strings.HasSuffix(r.URL.Path, "/GOOGLECALENDAR_PATCH_EVENT"):
			_ = json.NewEncoder(w).Encode(map[string]any{
				"data": map[string]any{
					"id":      "evt-2",
					"summary": "Call produto atualizada",
				},
			})
		case strings.HasSuffix(r.URL.Path, "/GOOGLECALENDAR_DELETE_EVENT"):
			_ = json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{"deleted": true}})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	client := composio.NewClient("test-composio-key", srv.Client())
	client.SetBaseURL(srv.URL)
	prov := providers.NewComposioCalendarProvider(client)

	if prov.Name() != "composio_googlecalendar" {
		t.Fatalf("nome inesperado: %s", prov.Name())
	}

	creds := `{"user_id":"u-1","connected_account_id":"ca-1"}`
	ctx := context.Background()
	from := time.Date(2026, 12, 28, 0, 0, 0, 0, time.UTC)
	to := from.Add(48 * time.Hour)

	res, err := prov.FetchEvents(ctx, creds, "primary", "", from, to)
	if err != nil {
		t.Fatalf("FetchEvents falhou: %v", err)
	}
	if len(res.Items) != 1 || res.Items[0].ExternalID != "evt-1" || res.NewSyncToken != "sync-tok-1" {
		t.Fatalf("resultado inesperado de FetchEvents: %+v", res)
	}

	created, err := prov.CreateEvent(ctx, creds, "primary", &domain.Event{
		ID:       "local-1",
		Title:    "Call produto",
		StartAt:  from,
		EndAt:    from.Add(time.Hour),
		Location: "Google Meet",
	})
	if err != nil {
		t.Fatalf("CreateEvent falhou: %v", err)
	}
	if created.ExternalID != "evt-2" || !strings.Contains(created.Location, "meet.google.com") {
		t.Fatalf("resultado inesperado de CreateEvent: %+v", created)
	}

	updated, err := prov.UpdateEvent(ctx, creds, "primary", "evt-2", &domain.Event{Title: "Call produto atualizada"})
	if err != nil {
		t.Fatalf("UpdateEvent falhou: %v", err)
	}
	if updated.Title != "Call produto atualizada" {
		t.Fatalf("resultado inesperado de UpdateEvent: %+v", updated)
	}

	if err := prov.DeleteEvent(ctx, creds, "primary", "evt-2"); err != nil {
		t.Fatalf("DeleteEvent falhou: %v", err)
	}

	if seenAPIKey != "test-composio-key" {
		t.Fatalf("esperava header x-api-key, obteve %q", seenAPIKey)
	}
	if len(seenPaths) != 4 {
		t.Fatalf("esperava 4 chamadas REST v3, obteve %d: %v", len(seenPaths), seenPaths)
	}
}

func TestComposioCalendarProvider_CreateEvent_NestedResponseData(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"data": map[string]any{
				"response_data": map[string]any{
					"id":          "evt-nested",
					"summary":     "Reunião nested",
					"location":    "Google Meet",
					"hangoutLink": "https://meet.google.com/aaa-bbbb-ccc",
				},
			},
		})
	}))
	defer srv.Close()

	client := composio.NewClient("test-composio-key", srv.Client())
	client.SetBaseURL(srv.URL)
	prov := providers.NewComposioCalendarProvider(client)

	from := time.Date(2026, 12, 28, 10, 0, 0, 0, time.UTC)
	created, err := prov.CreateEvent(context.Background(), `{"user_id":"u-1","connected_account_id":"ca-1"}`, "primary", &domain.Event{
		ID:       "local-nested",
		Title:    "Reunião nested",
		StartAt:  from,
		EndAt:    from.Add(time.Hour),
		Location: "Google Meet",
	})
	if err != nil {
		t.Fatalf("CreateEvent falhou: %v", err)
	}
	if created.ExternalID != "evt-nested" {
		t.Fatalf("esperava ExternalID=evt-nested, obteve %q", created.ExternalID)
	}
	if created.Location != "https://meet.google.com/aaa-bbbb-ccc" {
		t.Fatalf("esperava Location com URL real do Meet, obteve %q", created.Location)
	}
}

func TestComposioCalendarProvider_CreateEvent_ArgsAndHangoutLinkSnakeCase(t *testing.T) {
	var capturedArgs map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Arguments map[string]any `json:"arguments"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		capturedArgs = body.Arguments
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"data": map[string]any{
				"id":           "evt-snake",
				"summary":      "Sync produto",
				"hangout_link": "https://meet.google.com/snk-link-xyz",
			},
		})
	}))
	defer srv.Close()

	client := composio.NewClient("test-composio-key", srv.Client())
	client.SetBaseURL(srv.URL)
	prov := providers.NewComposioCalendarProvider(client)

	from := time.Date(2026, 12, 28, 14, 0, 0, 0, time.UTC)
	created, err := prov.CreateEvent(context.Background(), `{"user_id":"u-1","connected_account_id":"ca-1"}`, "primary", &domain.Event{
		ID:       "local-snake",
		Title:    "Sync produto",
		StartAt:  from,
		EndAt:    from.Add(90 * time.Minute),
		Location: "Google Meet",
	})
	if err != nil {
		t.Fatalf("CreateEvent falhou: %v", err)
	}
	if created.Location != "https://meet.google.com/snk-link-xyz" {
		t.Fatalf("esperava hangout_link snake_case, obteve %q", created.Location)
	}
	if capturedArgs["timezone"] != "America/Sao_Paulo" {
		t.Fatalf("esperava timezone America/Sao_Paulo, obteve %v", capturedArgs["timezone"])
	}
	if capturedArgs["event_duration_hour"] != float64(1) || capturedArgs["event_duration_minutes"] != float64(30) {
		t.Fatalf("esperava duração 1h30m, obteve hour=%v min=%v", capturedArgs["event_duration_hour"], capturedArgs["event_duration_minutes"])
	}
	if capturedArgs["create_meeting_room"] != true || capturedArgs["conferenceDataVersion"] != float64(1) {
		t.Fatalf("esperava create_meeting_room=true e conferenceDataVersion=1, obteve %v", capturedArgs)
	}
	conf, _ := capturedArgs["conferenceData"].(map[string]any)
	createReq, _ := conf["createRequest"].(map[string]any)
	solKey, _ := createReq["conferenceSolutionKey"].(map[string]any)
	if solKey["type"] != "hangoutsMeet" {
		t.Fatalf("esperava conferenceSolutionKey.type=hangoutsMeet, obteve %v", solKey)
	}
}

func TestComposioCalendarProvider_CreateEvent_FallbackGoogleMeet(t *testing.T) {
	var patchedLocation string
	var calledMeetTool bool

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case strings.HasSuffix(r.URL.Path, "/GOOGLECALENDAR_CREATE_EVENT"):
			_ = json.NewEncoder(w).Encode(map[string]any{
				"data": map[string]any{
					"id":       "evt-no-meet",
					"summary":  "Reunião sem meet",
					"location": "Google Meet",
				},
			})
		case r.Method == http.MethodGet && strings.Contains(r.URL.Path, "connected_accounts"):
			_ = json.NewEncoder(w).Encode(map[string]any{
				"items": []map[string]any{
					{
						"id":     "ca-meet-1",
						"status": "ACTIVE",
						"toolkit": map[string]any{
							"slug": "googlemeet",
						},
					},
				},
			})
		case strings.HasSuffix(r.URL.Path, "/GOOGLEMEET_CREATE_MEET"):
			calledMeetTool = true
			_ = json.NewEncoder(w).Encode(map[string]any{
				"data": map[string]any{
					"meetingUri": "https://meet.google.com/fbk-meet-999",
				},
			})
		case strings.HasSuffix(r.URL.Path, "/GOOGLECALENDAR_PATCH_EVENT"):
			var body struct {
				Arguments map[string]any `json:"arguments"`
			}
			_ = json.NewDecoder(r.Body).Decode(&body)
			if loc, ok := body.Arguments["location"].(string); ok {
				patchedLocation = loc
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{"id": "evt-no-meet"}})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	client := composio.NewClient("test-composio-key", srv.Client())
	client.SetBaseURL(srv.URL)
	prov := providers.NewComposioCalendarProvider(client)

	from := time.Date(2026, 12, 28, 16, 0, 0, 0, time.UTC)
	created, err := prov.CreateEvent(context.Background(), `{"user_id":"u-1","connected_account_id":"ca-1"}`, "primary", &domain.Event{
		ID:       "local-fbk",
		Title:    "Reunião sem meet",
		StartAt:  from,
		EndAt:    from.Add(time.Hour),
		Location: "Google Meet",
	})
	if err != nil {
		t.Fatalf("CreateEvent falhou: %v", err)
	}
	if !calledMeetTool {
		t.Fatalf("esperava fallback GOOGLEMEET_CREATE_MEET")
	}
	if created.Location != "https://meet.google.com/fbk-meet-999" {
		t.Fatalf("esperava Location com URL do fallback, obteve %q", created.Location)
	}
	if patchedLocation != "https://meet.google.com/fbk-meet-999" {
		t.Fatalf("esperava patch best-effort com location do Meet, obteve %q", patchedLocation)
	}
}
