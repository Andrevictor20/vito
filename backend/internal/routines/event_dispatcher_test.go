package routines

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/integrations/composio"
)

func TestComposioTriggerInstancesAPI(t *testing.T) {
	var gotUpsertMethod, gotUpsertPath string
	var gotUpsertBody map[string]any
	var gotDeleteMethod, gotDeletePath string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost && strings.HasPrefix(r.URL.Path, "/api/v3.1/trigger_instances/"):
			gotUpsertMethod = r.Method
			gotUpsertPath = r.URL.Path
			_ = json.NewDecoder(r.Body).Decode(&gotUpsertBody)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"trigger_id":"trg_123"}`))
		case r.Method == http.MethodDelete && strings.HasPrefix(r.URL.Path, "/api/v3.1/trigger_instances/manage/"):
			gotDeleteMethod = r.Method
			gotDeletePath = r.URL.Path
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"deleted":true}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	client := composio.NewClient("test_api_key", srv.Client())
	client.SetBaseURL(srv.URL)

	id, err := client.UpsertTriggerInstance(context.Background(), "GMAIL_NEW_GMAIL_MESSAGE", "user-1", "acc-9", map[string]any{"interval": 60})
	if err != nil {
		t.Fatalf("UpsertTriggerInstance erro inesperado: %v", err)
	}
	if id != "trg_123" {
		t.Fatalf("esperava trigger_id trg_123, obteve %q", id)
	}
	if gotUpsertMethod != http.MethodPost || gotUpsertPath != "/api/v3.1/trigger_instances/GMAIL_NEW_GMAIL_MESSAGE/upsert" {
		t.Fatalf("chamada upsert incorreta: %s %s", gotUpsertMethod, gotUpsertPath)
	}
	if gotUpsertBody["user_id"] != "user-1" || gotUpsertBody["connected_account_id"] != "acc-9" {
		t.Fatalf("payload upsert inesperado: %#v", gotUpsertBody)
	}

	if err := client.DeleteTriggerInstance(context.Background(), "trg_123"); err != nil {
		t.Fatalf("DeleteTriggerInstance erro inesperado: %v", err)
	}
	if gotDeleteMethod != http.MethodDelete || gotDeletePath != "/api/v3.1/trigger_instances/manage/trg_123" {
		t.Fatalf("chamada delete incorreta: %s %s", gotDeleteMethod, gotDeletePath)
	}
}

func TestRoutineEventDispatcher_PluggyMatchAndNegativeFilter(t *testing.T) {
	ctx := context.Background()
	repo := openR2TestRepo(t)

	_, err := repo.UpsertRoutine(ctx, Routine2{
		UserID:          "u1",
		Title:           "Alerta PIX grande",
		Category:        "finance",
		Enabled:         true,
		ScheduleMode:    "event",
		EventSource:     "pluggy",
		EventFilter:     map[string]any{"event_type": "transactions/created", "keywords": []string{"pix", "ted"}},
		ActiveHoursStart: "08:00",
		ActiveHoursEnd:   "22:00",
		ActiveDays:      "daily",
		MaxRunsPerDay:   5,
	})
	if err != nil {
		t.Fatalf("UpsertRoutine: %v", err)
	}

	disp := NewRoutineEventDispatcher(repo, nil, nil)
	now := time.Date(2026, 12, 29, 14, 0, 0, 0, brtZone)

	// Positivo: casa event_type + keyword
	outs, err := disp.Dispatch(ctx, RoutineEventInput{
		UserID:      "u1",
		EventSource: "pluggy",
		EventType:   "transactions/created",
		Text:        "PIX recebido de R$ 1.200",
		OccurredAt:  now,
	})
	if err != nil {
		t.Fatalf("Dispatch positivo: %v", err)
	}
	if len(outs) != 1 || !outs[0].Matched || !outs[0].Executed || outs[0].Outcome != "notified" {
		t.Fatalf("resultado positivo inesperado: %+v", outs)
	}

	// Negativo: event_type diferente
	outsNegType, err := disp.Dispatch(ctx, RoutineEventInput{
		UserID:      "u1",
		EventSource: "pluggy",
		EventType:   "item/updated",
		Text:        "PIX recebido",
		OccurredAt:  now,
	})
	if err != nil || len(outsNegType) != 0 {
		t.Fatalf("esperava 0 matches para event_type diferente, obteve %+v err=%v", outsNegType, err)
	}

	// Negativo: keyword não bate
	outsNegKW, err := disp.Dispatch(ctx, RoutineEventInput{
		UserID:      "u1",
		EventSource: "pluggy",
		EventType:   "transactions/created",
		Text:        "compra padaria cartão",
		OccurredAt:  now,
	})
	if err != nil || len(outsNegKW) != 0 {
		t.Fatalf("esperava 0 matches para keyword diferente, obteve %+v err=%v", outsNegKW, err)
	}
}

func TestRoutineEventDispatcher_PolicyAndDryRun(t *testing.T) {
	ctx := context.Background()
	repo := openR2TestRepo(t)

	rt, err := repo.UpsertRoutine(ctx, Routine2{
		UserID:                 "u2",
		Title:                  "Monitorar Gmail",
		Category:               "inbox",
		Enabled:                true,
		ScheduleMode:           "event",
		EventSource:            "composio",
		EventFilter:            map[string]any{"event_type": "GMAIL_NEW_GMAIL_MESSAGE"},
		ActiveHoursStart:       "08:00",
		ActiveHoursEnd:         "20:00",
		ActiveDays:             "daily",
		CalendarConflictPolicy: "defer_until_free",
		MaxRunsPerDay:          5,
	})
	if err != nil {
		t.Fatalf("UpsertRoutine: %v", err)
	}

	disp := NewRoutineEventDispatcher(repo, nil, nil)
	inWindow := time.Date(2026, 12, 29, 10, 0, 0, 0, brtZone)
	outWindow := time.Date(2026, 12, 29, 23, 30, 0, 0, brtZone)

	// Bloqueio por reunião -> deferred_busy
	outsBusy, err := disp.Dispatch(ctx, RoutineEventInput{
		UserID:         "u2",
		EventSource:    "composio",
		EventType:      "GMAIL_NEW_GMAIL_MESSAGE",
		OccurredAt:     inWindow,
		BusyInCalendar: true,
	})
	if err != nil || len(outsBusy) != 1 || outsBusy[0].Outcome != "deferred_busy" || outsBusy[0].Executed {
		t.Fatalf("esperava deferred_busy, obteve %+v err=%v", outsBusy, err)
	}

	// Bloqueio fora da janela -> skipped_window
	outsWin, err := disp.Dispatch(ctx, RoutineEventInput{
		UserID:      "u2",
		EventSource: "composio",
		EventType:   "GMAIL_NEW_GMAIL_MESSAGE",
		OccurredAt:  outWindow,
	})
	if err != nil || len(outsWin) != 1 || outsWin[0].Outcome != "skipped_window" || outsWin[0].Executed {
		t.Fatalf("esperava skipped_window, obteve %+v err=%v", outsWin, err)
	}

	// DryRun: não deve gravar novo run
	runsBefore, _ := repo.ListRuns(ctx, rt.ID, 20)
	outsDry, err := disp.Dispatch(ctx, RoutineEventInput{
		UserID:      "u2",
		EventSource: "composio",
		EventType:   "GMAIL_NEW_GMAIL_MESSAGE",
		OccurredAt:  inWindow,
		DryRun:      true,
	})
	if err != nil || len(outsDry) != 1 || outsDry[0].Outcome != "dry_run_matched" || outsDry[0].Executed {
		t.Fatalf("esperava dry_run_matched sem executar, obteve %+v err=%v", outsDry, err)
	}
	runsAfter, _ := repo.ListRuns(ctx, rt.ID, 20)
	if len(runsAfter) != len(runsBefore) {
		t.Fatalf("DryRun não deveria gravar routine_runs: antes=%d depois=%d", len(runsBefore), len(runsAfter))
	}
}

func TestRoutineEventDispatcher_DispatchCalendarPreMeeting(t *testing.T) {
	ctx := context.Background()
	repo := openR2TestRepo(t)
	disp := NewRoutineEventDispatcher(repo, nil, nil)

	pack, _, err := disp.DispatchCalendarPreMeeting(
		ctx,
		"u3",
		"Alinhamento Trimestral",
		"Maria Silva",
		"whatsapp",
		"Vou levar a proposta revisada",
		30,
		true,
	)
	if err != nil {
		t.Fatalf("DispatchCalendarPreMeeting erro: %v", err)
	}
	if pack == nil {
		t.Fatal("esperava MeetingPrePack não nulo para 30 min")
	}
	if !strings.Contains(pack.Title, "Maria Silva") || !strings.Contains(pack.Summary, "Alinhamento Trimestral") {
		t.Fatalf("conteúdo do MeetingPrePack inesperado: %+v", pack)
	}
}
