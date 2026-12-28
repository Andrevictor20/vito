package calendar_test

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/calendar"
	"github.com/andrevmp/vito/backend/internal/domain"
)

type fakeMeetSyncCalService struct {
	meetURL string
}

func (f *fakeMeetSyncCalService) CreateEvent(_ context.Context, _ *domain.Event) error {
	return nil
}

func (f *fakeMeetSyncCalService) CreateEventSyncWithConflict(_ context.Context, event *domain.Event, createMeet bool) (*domain.ConflictInfo, bool, error) {
	if createMeet {
		event.Location = f.meetURL
	}
	return nil, true, nil
}

func (f *fakeMeetSyncCalService) GetEvents(_ context.Context, _ string, _, _ time.Time) ([]*domain.Event, error) {
	return nil, nil
}

func (f *fakeMeetSyncCalService) DeleteEvent(_ context.Context, _, _ string) error {
	return nil
}

func TestCalendarToolset_CreateEvent_IncludesRealMeetURL(t *testing.T) {
	const meetURL = "https://meet.google.com/abc-defg-hij"
	ts := calendar.NewCalendarToolset(&fakeMeetSyncCalService{meetURL: meetURL})

	raw, _ := json.Marshal(map[string]any{
		"title":       "Daily produto",
		"start_time":  "2026-12-29T10:00:00-03:00",
		"end_time":    "2026-12-29T10:30:00-03:00",
		"create_meet": true,
	})
	res, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u-1"}, "create_event", raw)
	if err != nil {
		t.Fatalf("Execute falhou: %v", err)
	}
	if !strings.Contains(res.SummaryForLLM, meetURL) {
		t.Fatalf("esperava SummaryForLLM contendo %q, obteve %q", meetURL, res.SummaryForLLM)
	}
	if len(res.Cards) == 0 {
		t.Fatalf("esperava ao menos 1 card")
	}
	if !strings.Contains(res.Cards[0].Subtitle, meetURL) {
		t.Fatalf("esperava Cards[0].Subtitle contendo %q, obteve %q", meetURL, res.Cards[0].Subtitle)
	}
	if res.Cards[0].Data["meet_url"] != meetURL {
		t.Fatalf("esperava Cards[0].Data[meet_url]=%q, obteve %v", meetURL, res.Cards[0].Data["meet_url"])
	}
}
