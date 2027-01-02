package routines

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/domain"
)

type stubPush struct {
	count int
	title string
	body  string
}

func (s *stubPush) SendPushToUser(_ string, title, body, _ string, _ map[string]interface{}) (int, error) {
	s.count++
	s.title = title
	s.body = body
	return 1, nil
}

type stubEval struct {
	calls int
}

func (e *stubEval) Evaluate(_ context.Context, _ *domain.Trigger) (string, string, error) {
	e.calls++
	return "ok", `{"condition_met":true,"confidence":95}`, nil
}

func (e *stubEval) TestEvaluate(_ context.Context, _ *domain.Trigger) (*domain.TriggerTestResult, error) {
	return &domain.TriggerTestResult{}, nil
}

type stubAppChecker struct {
	connected map[string]bool
}

func (c stubAppChecker) ConnectedApps(_ context.Context, _ string) map[string]bool {
	return c.connected
}

func seedUser(t *testing.T, repo *Routines2Repo, id string) {
	t.Helper()
	_, err := repo.db.Exec(`INSERT OR IGNORE INTO users (id, email, name, password_hash, created_at, updated_at) VALUES (?, ?, 'User', 'h', datetime('now'), datetime('now'))`, id, id+"@test.local")
	if err != nil {
		t.Fatalf("seedUser: %v", err)
	}
}

func TestIsDayAllowed_PTBRTokens(t *testing.T) {
	if !isDayAllowed("seg,qua,sex", time.Monday) || isDayAllowed("seg,qua,sex", time.Tuesday) {
		t.Fatal("esperado seg permitido e ter bloqueado")
	}
	if !isDayAllowed("sáb,dom", time.Saturday) || !isDayAllowed("sab", time.Saturday) || !isDayAllowed("dom", time.Sunday) {
		t.Fatal("esperado sáb/sab/dom permitidos")
	}
}

func TestCalculateUnifiedNextRun(t *testing.T) {
	loc := brtLocation()
	// 21:50 BRT + 30m = 22:20 -> fora da janela 08:00-22:00 -> avança para 08:00 do dia seguinte BRT (11:00 UTC)
	now := time.Date(2026, 12, 28, 21, 50, 0, 0, loc)
	rt := Routine2{
		ScheduleMode:     "interval",
		IntervalMinutes:  30,
		ActiveHoursStart: "08:00",
		ActiveHoursEnd:   "22:00",
		ActiveDays:       "weekdays",
	}
	next := CalculateUnifiedNextRun(rt, now, loc).In(loc)
	if next.Day() != 29 || next.Hour() != 8 || next.Minute() != 0 {
		t.Fatalf("esperado 29/12 08:00 BRT, obteve %v", next)
	}

	// Cron */15 * * * *
	c1 := CalculateUnifiedNextRun(Routine2{ScheduleMode: "cron", CronExpr: "*/15 * * * *", ActiveDays: "daily"}, now, loc)
	if !c1.Equal(now.Add(15 * time.Minute).UTC()) {
		t.Fatalf("esperado +15m, obteve %v", c1)
	}
	// Cron 0 */2 * * *
	c2 := CalculateUnifiedNextRun(Routine2{ScheduleMode: "cron", CronExpr: "0 */2 * * *", ActiveDays: "daily"}, now, loc).In(loc)
	if c2.Hour() != 23 || c2.Minute() != 0 {
		t.Fatalf("esperado 23:00 BRT, obteve %v", c2)
	}
	// Cron 30 8 * * *
	c3 := CalculateUnifiedNextRun(Routine2{ScheduleMode: "cron", CronExpr: "30 8 * * *", ActiveDays: "daily"}, now, loc).In(loc)
	if c3.Day() != 29 || c3.Hour() != 8 || c3.Minute() != 30 {
		t.Fatalf("esperado 29/12 08:30 BRT, obteve %v", c3)
	}
}

func TestExecuteHabitRoutine_Deterministic(t *testing.T) {
	repo := openR2TestRepo(t)
	seedUser(t, repo, "u1")
	push := &stubPush{}
	ctx := context.Background()
	now := time.Date(2026, 12, 28, 13, 0, 0, 0, time.UTC) // 10:00 BRT

	rt, err := repo.UpsertRoutine(ctx, Routine2{
		ID:                 "hab-1",
		UserID:             "u1",
		Title:              "Hidratação",
		Enabled:            true,
		Archetype:          "habit",
		ScheduleMode:       "interval",
		IntervalMinutes:    60,
		ActiveHoursStart:   "08:00",
		ActiveHoursEnd:     "22:00",
		ActiveDays:         "weekdays",
		HabitTarget:        8,
		HabitProgressToday: 2,
		HabitProgressDate:  "2026-12-28",
	})
	if err != nil {
		t.Fatalf("UpsertRoutine: %v", err)
	}

	// Em reunião -> deferred_busy (+15m) sem push
	nextBusy, outcomeBusy, _ := ExecuteHabitRoutine(ctx, repo, nil, push, *rt, now, true)
	if outcomeBusy != "deferred_busy" || push.count != 0 || !nextBusy.Equal(now.Add(15*time.Minute)) {
		t.Fatalf("esperado deferred_busy +15m sem push, obteve %s %v push=%d", outcomeBusy, nextBusy, push.count)
	}

	// Livre e abaixo da meta -> habit_prompted com push
	_, outcome, _ := ExecuteHabitRoutine(ctx, repo, nil, push, *rt, now, false)
	if outcome != "habit_prompted" || push.count != 1 {
		t.Fatalf("esperado habit_prompted com 1 push, obteve %s push=%d", outcome, push.count)
	}

	// Meta atingida -> no_change sem novo push
	rt.HabitProgressToday = 8
	_, outcomeDone, _ := ExecuteHabitRoutine(ctx, repo, nil, push, *rt, now, false)
	if outcomeDone != "no_change" || push.count != 1 {
		t.Fatalf("esperado no_change sem novo push, obteve %s push=%d", outcomeDone, push.count)
	}
}

func TestTriggerWorker_AgentRoutineSkipsDeltaAndChecksAuth(t *testing.T) {
	r2 := openR2TestRepo(t)
	seedUser(t, r2, "u1")
	trigRepo := NewTriggerRepository(r2.db)
	eval := &stubEval{}
	worker := NewRoutineWorker(trigRepo, &stubPush{}, eval, time.Minute)
	worker.SetRoutines2Repo(r2)

	deltaCalls := 0
	worker.SetDeltaFetcher(func(_ context.Context, _ *domain.Trigger) ([]string, []string, error) {
		deltaCalls++
		return []string{"h1"}, []string{"h1"}, nil
	})
	worker.SetAppConnectionChecker(stubAppChecker{connected: map[string]bool{}})

	now := time.Date(2026, 12, 28, 13, 0, 0, 0, time.UTC)
	past := now.Add(-5 * time.Minute)
	trig := &domain.Trigger{
		ID:            "ag-1",
		UserID:        "u1",
		Title:         "Triagem Gmail",
		Query:         "emails",
		Frequency:     "daily",
		ScheduledTime: "10:00",
		Status:        domain.TriggerStatusActive,
		NextCheckAt:   &past,
	}
	if err := trigRepo.Create(trig); err != nil {
		t.Fatalf("Create trigger: %v", err)
	}
	_, _ = r2.UpsertRoutine(context.Background(), Routine2{
		ID:           "ag-1",
		UserID:       "u1",
		Title:        "Triagem Gmail",
		Enabled:      true,
		Archetype:    "agent_routine",
		ActiveDays:   "daily",
		CompiledSpec: map[string]any{"bound_toolkits": []string{"gmail"}},
	})

	if _, err := worker.CheckAndEvaluateTriggers(now); err != nil {
		t.Fatalf("CheckAndEvaluateTriggers: %v", err)
	}
	if deltaCalls != 0 {
		t.Fatalf("agent_routine não pode chamar deltaFetcher, chamou %d", deltaCalls)
	}
	if eval.calls != 0 {
		t.Fatalf("needs_auth não pode chamar evaluator, chamou %d", eval.calls)
	}
	runs, _ := r2.ListRuns(context.Background(), "ag-1", 5)
	if len(runs) == 0 || runs[0].Outcome != "needs_auth" {
		t.Fatalf("esperado run needs_auth, obteve %+v", runs)
	}

	// CheckBreakingTriggers deve ignorar agent_routine e habit
	future := now.Add(30 * time.Minute)
	_ = trigRepo.UpdateRunResult("ag-1", "", domain.TriggerStatusActive, "ok", now, &future)
	bc, _ := worker.CheckBreakingTriggers(now)
	if bc != 0 || deltaCalls != 0 {
		t.Fatalf("CheckBreakingTriggers deveria ignorar agent_routine: bc=%d delta=%d", bc, deltaCalls)
	}
}

func TestRoutines2Handler_ListAndHabitTick(t *testing.T) {
	repo := openR2TestRepo(t)
	seedUser(t, repo, "u1")
	_, _ = repo.UpsertRoutine(context.Background(), Routine2{
		ID:          "h-1",
		UserID:      "u1",
		Title:       "Beber água",
		Enabled:     true,
		Archetype:   "habit",
		HabitTarget: 4,
	})
	h := NewRoutines2Handler(repo, func(_ *http.Request) string { return "u1" })
	r := chi.NewRouter()
	h.RegisterRoutes(r)

	// GET /routines
	reqList := httptest.NewRequest(http.MethodGet, "/routines", nil)
	recList := httptest.NewRecorder()
	r.ServeHTTP(recList, reqList)
	if recList.Code != http.StatusOK {
		t.Fatalf("GET /routines status=%d body=%s", recList.Code, recList.Body.String())
	}

	// POST /routines/h-1/habit-tick delta=2
	recTick := httptest.NewRecorder()
	r.ServeHTTP(recTick, httptest.NewRequest(http.MethodPost, "/routines/h-1/habit-tick", bytes.NewBufferString(`{"delta":2}`)))
	if recTick.Code != http.StatusOK {
		t.Fatalf("habit-tick status=%d body=%s", recTick.Code, recTick.Body.String())
	}
	var resp struct {
		Routine       Routine2 `json:"routine"`
		ProgressLabel string   `json:"progress_label"`
	}
	_ = json.Unmarshal(recTick.Body.Bytes(), &resp)
	if resp.Routine.HabitProgressToday != 2 || resp.ProgressLabel != "2 de 4" {
		t.Fatalf("progresso inesperado: %+v", resp)
	}

	// action=complete
	recDone := httptest.NewRecorder()
	r.ServeHTTP(recDone, httptest.NewRequest(http.MethodPost, "/routines/h-1/habit-tick", bytes.NewBufferString(`{"action":"complete"}`)))
	_ = json.Unmarshal(recDone.Body.Bytes(), &resp)
	if resp.Routine.HabitProgressToday != 4 {
		t.Fatalf("esperado 4 após complete, obteve %d", resp.Routine.HabitProgressToday)
	}
}
