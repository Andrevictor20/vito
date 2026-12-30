package routines

import (
	"context"
	"testing"
	"time"
)

func TestUnifiedMigration_BackfillFromLegacyTriggers(t *testing.T) {
	repo := openR2TestRepo(t)
	ctx := context.Background()

	_, err := repo.db.ExecContext(ctx, `
		INSERT INTO users (id, email, name, password_hash, created_at, updated_at)
		VALUES ('u1', 'u1@test.local', 'User 1', 'hash', datetime('now'), datetime('now'))
	`)
	if err != nil {
		t.Fatalf("insert user: %v", err)
	}

	_, err = repo.db.ExecContext(ctx, `
		INSERT INTO triggers (id, user_id, title, category, query, goal, condition_type, target_value, status, frequency, scheduled_time, days_of_week, created_at, updated_at)
		VALUES
			('tr-habit', 'u1', 'Beber água', 'saude', 'Tomar 8 copos de água por dia', 'Hidratação diária', 'reminder', '8', 'active', 'hourly', '09:00', 'DAILY', datetime('now'), datetime('now')),
			('tr-monitor', 'u1', 'Monitor Poco X8', 'compras', 'Poco X8 Pro', 'Avisar abaixo de 2900', 'price_below', '2900', 'active', 'daily_morning', '08:00', 'WEEKDAYS', datetime('now'), datetime('now')),
			('tr-agent', 'u1', 'Briefing Executivo', 'trabalho', 'Resumir pautas do dia', 'Preparar agenda', 'daily_brief', '', 'paused', 'daily_morning', '07:30', 'WEEKENDS', datetime('now'), datetime('now'))
	`)
	if err != nil {
		t.Fatalf("insert triggers: %v", err)
	}

	n, err := repo.BackfillFromLegacyTriggers(ctx)
	if err != nil {
		t.Fatalf("BackfillFromLegacyTriggers: %v", err)
	}
	if n != 3 {
		t.Fatalf("esperado 3 linhas migradas, obteve %d", n)
	}

	// Idempotência
	n2, err := repo.BackfillFromLegacyTriggers(ctx)
	if err != nil {
		t.Fatalf("BackfillFromLegacyTriggers idempotente: %v", err)
	}
	if n2 != 0 {
		t.Fatalf("esperado 0 linhas na segunda execução, obteve %d", n2)
	}

	habit, err := repo.GetRoutine(ctx, "u1", "tr-habit")
	if err != nil || habit == nil {
		t.Fatalf("GetRoutine habit: %v / %+v", err, habit)
	}
	if habit.Archetype != "habit" || habit.ScheduleMode != "interval" || habit.LegacyTriggerID != "tr-habit" || !habit.Enabled {
		t.Fatalf("habit inesperado: %+v", habit)
	}

	mon, err := repo.GetRoutine(ctx, "u1", "tr-monitor")
	if err != nil || mon == nil {
		t.Fatalf("GetRoutine monitor: %v / %+v", err, mon)
	}
	if mon.Archetype != "monitor" || mon.ConditionType != "price_below" || mon.TargetValue != "2900" || mon.ActiveDays != "weekdays" {
		t.Fatalf("monitor inesperado: %+v", mon)
	}

	agent, err := repo.GetRoutine(ctx, "u1", "tr-agent")
	if err != nil || agent == nil {
		t.Fatalf("GetRoutine agent: %v / %+v", err, agent)
	}
	if agent.Archetype != "agent_routine" || agent.Enabled || agent.ActiveDays != "weekends" {
		t.Fatalf("agent inesperado: %+v", agent)
	}
}

func TestUnifiedMigration_StepsSubsDueEventAndHabitRollover(t *testing.T) {
	repo := openR2TestRepo(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 29, 15, 0, 0, 0, time.UTC)

	due, err := repo.UpsertRoutine(ctx, Routine2{
		ID:            "rt-due",
		UserID:        "u1",
		Title:         "Rotina Vencida",
		Category:      "geral",
		Enabled:       true,
		GoalText:      "Executar agora",
		ScheduleLabel: "09:00",
		Archetype:     "agent_routine",
		ScheduleMode:  "daily",
		NextRunAt:     now.Add(-5 * time.Minute).Format(time.RFC3339),
	})
	if err != nil {
		t.Fatalf("UpsertRoutine due: %v", err)
	}

	_, err = repo.UpsertRoutine(ctx, Routine2{
		ID:            "rt-event",
		UserID:        "u1",
		Title:         "Novo E-mail VIP",
		Category:      "inbox",
		Enabled:       true,
		GoalText:      "Triar e-mail",
		ScheduleLabel: "event",
		Archetype:     "agent_routine",
		ScheduleMode:  "event",
		EventSource:   "gmail.new_message",
	})
	if err != nil {
		t.Fatalf("UpsertRoutine event: %v", err)
	}

	dueList, err := repo.ListDueRoutines(ctx, now)
	if err != nil || len(dueList) != 1 || dueList[0].ID != due.ID {
		t.Fatalf("ListDueRoutines inesperado: %v / %+v", err, dueList)
	}

	evList, err := repo.ListEventRoutines(ctx, "u1", "gmail.new_message")
	if err != nil || len(evList) != 1 || evList[0].ID != "rt-event" {
		t.Fatalf("ListEventRoutines inesperado: %v / %+v", err, evList)
	}

	// Run + Steps + UpdateRunStatus
	run, err := repo.RecordRun(ctx, RoutineRun{
		ID:        "run-1",
		RoutineID: due.ID,
		Outcome:   "alert_sent",
		Summary:   "Iniciando",
		Status:    "running",
	})
	if err != nil {
		t.Fatalf("RecordRun: %v", err)
	}
	if _, err := repo.RecordRunStep(ctx, RoutineRunStep{
		RunID:     run.ID,
		StepIndex: 1,
		NodeName:  "fetch_data",
		Status:    "completed",
		ToolName:  "gmail_list",
		Input:     map[string]any{"limit": 5},
		Output:    map[string]any{"count": 2},
	}); err != nil {
		t.Fatalf("RecordRunStep: %v", err)
	}
	if err := repo.UpdateRunStatus(ctx, run.ID, "completed", "Concluído", map[string]any{"verified": true}, []string{"gmail_list"}, 120, 45, "gemini-flash"); err != nil {
		t.Fatalf("UpdateRunStatus: %v", err)
	}
	steps, err := repo.ListRunSteps(ctx, run.ID)
	if err != nil || len(steps) != 1 || steps[0].NodeName != "fetch_data" {
		t.Fatalf("ListRunSteps inesperado: %v / %+v", err, steps)
	}
	runs, err := repo.ListRuns(ctx, due.ID, 10)
	if err != nil || len(runs) != 1 || runs[0].TokensIn != 120 || runs[0].ModelUsed != "gemini-flash" {
		t.Fatalf("ListRuns inesperado: %v / %+v", err, runs)
	}

	// Trigger subscriptions CRUD
	sub, err := repo.UpsertTriggerSubscription(ctx, RoutineTriggerSubscription{
		ID:        "sub-1",
		RoutineID: "rt-event",
		UserID:    "u1",
		Provider:  "composio",
		Slug:      "GMAIL_NEW_GMAIL_MESSAGE",
		Filter:    map[string]any{"from": "vip@corp.com"},
	})
	if err != nil {
		t.Fatalf("UpsertTriggerSubscription: %v", err)
	}
	subs, err := repo.ListTriggerSubscriptions(ctx, "rt-event")
	if err != nil || len(subs) != 1 || subs[0].ID != sub.ID {
		t.Fatalf("ListTriggerSubscriptions inesperado: %v / %+v", err, subs)
	}
	if err := repo.DeleteTriggerSubscriptions(ctx, "rt-event"); err != nil {
		t.Fatalf("DeleteTriggerSubscriptions: %v", err)
	}
	subsAfter, err := repo.ListTriggerSubscriptions(ctx, "rt-event")
	if err != nil || len(subsAfter) != 0 {
		t.Fatalf("esperado 0 subs após delete, obteve %d / %v", len(subsAfter), err)
	}

	// IncrementHabitProgress com virada de dia BRT
	h, err := repo.UpsertRoutine(ctx, Routine2{
		ID:                 "rt-water",
		UserID:             "u1",
		Title:              "Água",
		Category:           "saude",
		Enabled:            true,
		GoalText:           "8 copos",
		ScheduleLabel:      "1h",
		Archetype:          "habit",
		ScheduleMode:       "interval",
		HabitTarget:        8,
		HabitProgressToday: 3,
		HabitProgressDate:  "2026-12-28",
	})
	if err != nil {
		t.Fatalf("UpsertRoutine water: %v", err)
	}
	// Mesmo dia
	h1, err := repo.IncrementHabitProgress(ctx, "u1", h.ID, 1, "2026-12-28")
	if err != nil || h1.HabitProgressToday != 4 || h1.HabitProgressDate != "2026-12-28" {
		t.Fatalf("incremento mesmo dia falhou: %v / %+v", err, h1)
	}
	// Virada de dia BRT -> reseta e aplica delta
	h2, err := repo.IncrementHabitProgress(ctx, "u1", h.ID, 2, "2026-12-29")
	if err != nil || h2.HabitProgressToday != 2 || h2.HabitProgressDate != "2026-12-29" {
		t.Fatalf("virada de dia BRT falhou: %v / %+v", err, h2)
	}
}
