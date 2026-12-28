package providers

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
)

const (
	toolGCalListEvents  = "GOOGLECALENDAR_EVENTS_LIST"
	toolGCalCreateEvent = "GOOGLECALENDAR_CREATE_EVENT"
	toolGCalPatchEvent  = "GOOGLECALENDAR_PATCH_EVENT"
	toolGCalDeleteEvent = "GOOGLECALENDAR_DELETE_EVENT"
)

type composioGCalCreds struct {
	UserID             string `json:"user_id"`
	ConnectedAccountID string `json:"connected_account_id"`
}

// ComposioCalendarProvider implementa Provider sobre a API REST v3 do Composio
// (GOOGLECALENDAR_EVENTS_LIST, CREATE_EVENT, PATCH_EVENT, DELETE_EVENT).
type ComposioCalendarProvider struct {
	client *composio.Client
}

// NewComposioCalendarProvider instancia o provider de Google Agenda via Composio.
func NewComposioCalendarProvider(client *composio.Client) *ComposioCalendarProvider {
	return &ComposioCalendarProvider{client: client}
}

// Name identifica o provedor no registro de sincronização.
func (p *ComposioCalendarProvider) Name() string {
	return "composio_googlecalendar"
}

func parseComposioGCalCreds(raw string) (composioGCalCreds, error) {
	var c composioGCalCreds
	if err := json.Unmarshal([]byte(raw), &c); err != nil {
		return c, fmt.Errorf("credenciais composio_googlecalendar inválidas: %w", err)
	}
	if strings.TrimSpace(c.UserID) == "" {
		return c, fmt.Errorf("user_id ausente nas credenciais composio_googlecalendar")
	}
	return c, nil
}

func normalizeCalID(calendarID string) string {
	if id := strings.TrimSpace(calendarID); id != "" {
		return id
	}
	return "primary"
}

func extractDataMap(resp map[string]any) map[string]any {
	cur := resp
	for cur != nil {
		var next map[string]any
		for _, key := range []string{"data", "response_data", "event"} {
			if m, ok := cur[key].(map[string]any); ok {
				next = m
				break
			}
		}
		if next == nil {
			break
		}
		cur = next
	}
	return cur
}

func mapKeys(m map[string]any) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	return keys
}

func extractMeetURL(item map[string]any) string {
	if u := stringField(item, "hangoutLink", "hangout_link", "meet_url", "meetingUri", "meeting_uri"); strings.Contains(strings.ToLower(u), "http") {
		return u
	}
	if u := stringField(item, "uri"); strings.Contains(strings.ToLower(u), "meet.google.com") {
		return u
	}
	conf, ok := item["conferenceData"].(map[string]any)
	if !ok {
		return ""
	}
	entryPoints, ok := conf["entryPoints"].([]any)
	if !ok {
		return ""
	}
	for _, raw := range entryPoints {
		ep, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		if strings.EqualFold(stringField(ep, "entryPointType"), "video") {
			if uri := stringField(ep, "uri"); strings.Contains(uri, "http") {
				return uri
			}
		}
	}
	return ""
}

func stringField(m map[string]any, keys ...string) string {
	for _, k := range keys {
		if v, ok := m[k].(string); ok && strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func parseEventTime(raw any) (time.Time, bool) {
	switch v := raw.(type) {
	case map[string]any:
		if dt, ok := v["dateTime"].(string); ok && dt != "" {
			if t, err := time.Parse(time.RFC3339, dt); err == nil {
				return t.UTC(), false
			}
		}
		if d, ok := v["date"].(string); ok && d != "" {
			if t, err := time.Parse("2006-01-02", d); err == nil {
				return t.UTC(), true
			}
		}
	case string:
		if t, err := time.Parse(time.RFC3339, v); err == nil {
			return t.UTC(), false
		}
		if t, err := time.Parse("2006-01-02", v); err == nil {
			return t.UTC(), true
		}
	}
	return time.Time{}, false
}

func mapGCalItemToSyncItem(item map[string]any) SyncItem {
	startAt, allDay := parseEventTime(item["start"])
	endAt, _ := parseEventTime(item["end"])
	status := stringField(item, "status")
	if status == "" {
		status = "confirmed"
	}
	location := stringField(item, "location")
	meetURL := extractMeetURL(item)
	if meetURL != "" && (location == "" || strings.EqualFold(location, "Google Meet")) {
		location = meetURL
	}
	return SyncItem{
		ExternalID:  stringField(item, "id"),
		ETag:        stringField(item, "etag"),
		Title:       stringField(item, "summary"),
		Description: stringField(item, "description"),
		Location:    location,
		StartAt:     startAt,
		EndAt:       endAt,
		Status:      status,
		IsAllDay:    allDay,
	}
}

func buildEventArgs(calendarID string, event *domain.Event) map[string]any {
	args := map[string]any{
		"calendar_id": normalizeCalID(calendarID),
		"summary":     event.Title,
		"timezone":    "America/Sao_Paulo",
	}
	if event.Description != "" {
		args["description"] = event.Description
	}
	if event.Location != "" {
		args["location"] = event.Location
	}
	if !event.StartAt.IsZero() {
		args["start_datetime"] = event.StartAt.UTC().Format(time.RFC3339)
		args["start"] = map[string]any{"dateTime": event.StartAt.UTC().Format(time.RFC3339)}
	}
	if !event.EndAt.IsZero() {
		args["end_datetime"] = event.EndAt.UTC().Format(time.RFC3339)
		args["end"] = map[string]any{"dateTime": event.EndAt.UTC().Format(time.RFC3339)}
	}
	if !event.StartAt.IsZero() && !event.EndAt.IsZero() && event.EndAt.After(event.StartAt) {
		durMin := int(event.EndAt.Sub(event.StartAt).Minutes())
		args["event_duration_hour"] = durMin / 60
		args["event_duration_minutes"] = durMin % 60
	}
	if strings.Contains(strings.ToLower(event.Location), "meet") {
		args["create_meeting_room"] = true
		args["conferenceDataVersion"] = 1
		args["conferenceData"] = map[string]any{
			"createRequest": map[string]any{
				"requestId": event.ID,
				"conferenceSolutionKey": map[string]any{
					"type": "hangoutsMeet",
				},
			},
		}
	}
	return args
}

// FetchEvents lista eventos do Google Calendar via Composio REST v3.
func (p *ComposioCalendarProvider) FetchEvents(ctx context.Context, credentials, calendarID, syncToken string, from, to time.Time) (*SyncResult, error) {
	if p.client == nil {
		return nil, fmt.Errorf("composio client não inicializado")
	}
	creds, err := parseComposioGCalCreds(credentials)
	if err != nil {
		return nil, err
	}
	args := map[string]any{
		"calendarId":   normalizeCalID(calendarID),
		"singleEvents": true,
	}
	if strings.TrimSpace(syncToken) != "" {
		args["syncToken"] = strings.TrimSpace(syncToken)
	} else {
		if !from.IsZero() {
			args["timeMin"] = from.UTC().Format(time.RFC3339)
		}
		if !to.IsZero() {
			args["timeMax"] = to.UTC().Format(time.RFC3339)
		}
	}
	resp, err := p.client.ExecuteTool(ctx, creds.UserID, creds.ConnectedAccountID, toolGCalListEvents, args)
	if err != nil {
		return nil, err
	}
	data := extractDataMap(resp)
	result := &SyncResult{
		NewSyncToken: stringField(data, "nextSyncToken"),
	}
	rawItems, _ := data["items"].([]any)
	for _, raw := range rawItems {
		if m, ok := raw.(map[string]any); ok {
			result.Items = append(result.Items, mapGCalItemToSyncItem(m))
		}
	}
	return result, nil
}

// CreateEvent cria um evento no Google Calendar via Composio REST v3, retornando hangoutLink/htmlLink quando presentes.
func (p *ComposioCalendarProvider) CreateEvent(ctx context.Context, credentials, calendarID string, event *domain.Event) (*SyncItem, error) {
	if p.client == nil {
		return nil, fmt.Errorf("composio client não inicializado")
	}
	creds, err := parseComposioGCalCreds(credentials)
	if err != nil {
		return nil, err
	}
	args := buildEventArgs(calendarID, event)
	resp, err := p.client.ExecuteTool(ctx, creds.UserID, creds.ConnectedAccountID, toolGCalCreateEvent, args)
	if err != nil {
		return nil, err
	}
	data := extractDataMap(resp)
	item := mapGCalItemToSyncItem(data)
	wantsMeet := strings.Contains(strings.ToLower(event.Location), "meet")
	if wantsMeet && !strings.Contains(strings.ToLower(item.Location), "meet.google.com") {
		log.Printf("[ComposioGCal] CreateEvent meet ausente; keys=%v hasHangoutLink=%v hasConfData=%v", mapKeys(data), stringField(data, "hangoutLink", "hangout_link") != "", data["conferenceData"] != nil)
		if accs, listErr := p.client.ListConnectedAccounts(ctx, creds.UserID); listErr == nil {
			for _, acc := range accs {
				if strings.EqualFold(acc.ToolkitSlug, "googlemeet") && strings.EqualFold(acc.Status, "ACTIVE") {
					if meetResp, meetErr := p.client.ExecuteTool(ctx, creds.UserID, acc.ID, "GOOGLEMEET_CREATE_MEET", map[string]any{}); meetErr == nil {
						if meetURL := extractMeetURL(extractDataMap(meetResp)); strings.Contains(strings.ToLower(meetURL), "meet.google.com") {
							item.Location = meetURL
							log.Printf("[ComposioGCal] Fallback GOOGLEMEET_CREATE_MEET gerou link")
							if item.ExternalID != "" {
								_, _ = p.client.ExecuteTool(ctx, creds.UserID, creds.ConnectedAccountID, toolGCalPatchEvent, map[string]any{
									"calendar_id": normalizeCalID(calendarID),
									"event_id":    item.ExternalID,
									"location":    meetURL,
								})
							}
						}
					}
					break
				}
			}
		}
	}
	if item.ExternalID == "" {
		log.Printf("[ComposioGCal] CreateEvent sem id; keys=%v", mapKeys(data))
	}
	if item.Title == "" {
		item.Title = event.Title
	}
	if item.Location == "" {
		item.Location = stringField(data, "hangoutLink", "hangout_link", "htmlLink")
	}
	if item.StartAt.IsZero() {
		item.StartAt = event.StartAt
	}
	if item.EndAt.IsZero() {
		item.EndAt = event.EndAt
	}
	return &item, nil
}

// UpdateEvent atualiza um evento existente no Google Calendar via Composio REST v3.
func (p *ComposioCalendarProvider) UpdateEvent(ctx context.Context, credentials, calendarID, externalID string, event *domain.Event) (*SyncItem, error) {
	if p.client == nil {
		return nil, fmt.Errorf("composio client não inicializado")
	}
	creds, err := parseComposioGCalCreds(credentials)
	if err != nil {
		return nil, err
	}
	args := buildEventArgs(calendarID, event)
	args["event_id"] = strings.TrimSpace(externalID)
	resp, err := p.client.ExecuteTool(ctx, creds.UserID, creds.ConnectedAccountID, toolGCalPatchEvent, args)
	if err != nil {
		return nil, err
	}
	data := extractDataMap(resp)
	item := mapGCalItemToSyncItem(data)
	if item.ExternalID == "" {
		item.ExternalID = externalID
	}
	if item.Title == "" {
		item.Title = event.Title
	}
	return &item, nil
}

// DeleteEvent remove um evento no Google Calendar via Composio REST v3.
func (p *ComposioCalendarProvider) DeleteEvent(ctx context.Context, credentials, calendarID, externalID string) error {
	if p.client == nil {
		return fmt.Errorf("composio client não inicializado")
	}
	creds, err := parseComposioGCalCreds(credentials)
	if err != nil {
		return err
	}
	args := map[string]any{
		"calendar_id": normalizeCalID(calendarID),
		"event_id":    strings.TrimSpace(externalID),
	}
	_, err = p.client.ExecuteTool(ctx, creds.UserID, creds.ConnectedAccountID, toolGCalDeleteEvent, args)
	return err
}

// RefreshToken é no-op porque o Composio gerencia o ciclo de vida OAuth2.
func (p *ComposioCalendarProvider) RefreshToken(_ context.Context, credentials string) (string, error) {
	return credentials, nil
}
