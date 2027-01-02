package routines

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestVerifyRoutineExecution_HonestOutcomes(t *testing.T) {
	bot := &domain.Bot{
		ID:      "b1",
		Title:   "Resumo Gmail",
		Actions: []domain.BotAction{{ActionKey: "mailr", Policy: domain.ActionPolicyAuto}},
	}

	// Caso 1: erro de OAuth -> needs_auth
	vAuth := VerifyRoutineExecution(nil, bot, &BotRuntimeResult{
		ExecutedTools: []domain.ExecutedTool{{Tool: "mailr", Operation: "list", Status: "error_oauth_401"}},
	}, &domain.BotRunReport{Summary: "Execução concluída."})
	if vAuth.Outcome != "needs_auth" || vAuth.Status != "failed" || !vAuth.ShouldOverride {
		t.Fatalf("esperava needs_auth/failed/override, obtive: %+v", vAuth)
	}

	// Caso 2: erro de tool sem dados -> partial_error
	vErr := VerifyRoutineExecution(nil, bot, &BotRuntimeResult{
		ExecutedTools: []domain.ExecutedTool{{Tool: "mailr", Operation: "list", Status: "error"}},
	}, &domain.BotRunReport{Summary: "Execução concluída."})
	if vErr.Outcome != "partial_error" || vErr.Status != "failed" || !vErr.ShouldOverride {
		t.Fatalf("esperava partial_error/failed/override, obtive: %+v", vErr)
	}

	// Caso 3: resposta vazia mas tool retornou dados -> resumo honesto pelos dados
	vData := VerifyRoutineExecution(nil, bot, &BotRuntimeResult{
		ModelUsed:     "gemini-flash",
		TokensIn:      100,
		TokensOut:     25,
		ExecutedTools: []domain.ExecutedTool{{Tool: "mailr", Operation: "list", Status: "ok"}},
	}, &domain.BotRunReport{Summary: ""})
	if vData.Outcome != "completed" || !vData.ShouldOverride || vData.Proof["model_used"] != "gemini-flash" {
		t.Fatalf("esperava completed com override e proof, obtive: %+v", vData)
	}
}

func TestBotTriggerToolset_StructuredHabitAndToolkits(t *testing.T) {
	ctx := context.Background()
	r2Repo := openR2TestRepo(t)
	_, _ = r2Repo.db.ExecContext(ctx, `INSERT INTO users (id, email, name, password_hash, created_at, updated_at) VALUES ('u1', 'u1@test.local', 'User 1', 'hash', datetime('now'), datetime('now'))`)
	botRepo := NewBotRepository(r2Repo.db)

	ts := NewBotTriggerToolset()
	ts.SetBotRepository(botRepo, nil)
	ts.SetRoutines2Repo(r2Repo)

	raw, _ := json.Marshal(map[string]any{
		"title":            "Beber água",
		"goal":             "Lembrar de beber água",
		"archetype":        "habit",
		"schedule_mode":    "interval",
		"interval_minutes": 120,
		"habit_target":     8,
		"delivery_channel": "app",
	})
	res, err := ts.Execute(ctx, &domain.ToolExecutionContext{UserID: "u1"}, "create_bot", raw)
	if err != nil {
		t.Fatalf("create_bot habit: %v", err)
	}
	tr, ok := res.Data.(*domain.Trigger)
	if !ok || tr == nil {
		t.Fatalf("esperava *domain.Trigger, obtive %T", res.Data)
	}
	bot, err := botRepo.GetByID(ctx, tr.ID, "u1")
	if err != nil {
		t.Fatalf("GetByID: %v", err)
	}
	for _, a := range bot.Actions {
		if a.ActionKey == "search" {
			t.Fatalf("hábito sem toolkits externos não deve injetar 'search': %+v", bot.Actions)
		}
	}
	rt, err := r2Repo.GetRoutine(ctx, "u1", bot.ID)
	if err != nil || rt == nil {
		t.Fatalf("rotina unificada não sincronizada: err=%v rt=%v", err, rt)
	}
	if rt.Archetype != "habit" || rt.HabitTarget != 8 || rt.IntervalMinutes != 120 || rt.NextRunAt == "" {
		t.Fatalf("campos estruturados incorretos: %+v", rt)
	}
}

func TestCompileRoutineWithDryRun_AndSkill(t *testing.T) {
	ctx := context.Background()
	r2Repo := openR2TestRepo(t)

	res, err := CompileRoutineWithDryRun(ctx, r2Repo, CompileRequest{
		UserID:         "u1",
		Title:          "Resumo GitHub",
		GoalText:       "Checar PRs abertos",
		BoundToolkits:  []string{"github"},
		ScheduleLabel:  "09:00",
		Archetype:      "agent_routine",
		ScheduleMode:   "daily",
		SkillSteps:     []string{"Listar PRs", "Resumir pendências"},
		ConfirmPersist: true,
	}, map[string]bool{"github": true}, func(ctx context.Context, req CompileRequest) (string, error) {
		return "2 PRs encontrados no repositório vito", nil
	})
	if err != nil {
		t.Fatalf("CompileRoutineWithDryRun: %v", err)
	}
	if res.Stage != 5 || res.PersistedRoutine == nil || res.PersistedRoutine.SkillID == "" {
		t.Fatalf("esperava stage 5 com rotina e skill persistidas: %+v", res)
	}
	if res.Contract.DryRunSummary != "2 PRs encontrados no repositório vito" {
		t.Fatalf("dryRunFn não utilizado: %s", res.Contract.DryRunSummary)
	}
}

func TestDurableWorkflow_StepsAndRecovery(t *testing.T) {
	ctx := context.Background()
	r2Repo := openR2TestRepo(t)
	runner := &RoutineRunner{routines2Repo: r2Repo}

	rt, _ := r2Repo.UpsertRoutine(ctx, Routine2{
		UserID:    "u1",
		Title:     "Rotina durável",
		Archetype: "agent_routine",
		Enabled:   true,
	})
	bot := &domain.Bot{ID: rt.ID, UserID: "u1", Title: rt.Title, Goal: "Checar status"}

	run := runner.StartDurableRun(ctx, rt, bot, true)
	if run == nil {
		t.Fatalf("StartDurableRun retornou nil")
	}
	res := &BotRuntimeResult{
		Text:                 "Aprovar envio?",
		RequiresConfirmation: true,
		PendingIDs:           []string{"conf-1"},
		ExecutedTools:        []domain.ExecutedTool{{Tool: "mailr", Operation: "list", Status: "ok"}},
	}
	verdict := VerifyRoutineExecution(rt, bot, res, &domain.BotRunReport{Summary: res.Text})
	runner.FinalizeDurableRun(ctx, run, res, verdict, nil)

	steps, err := r2Repo.ListRunSteps(ctx, run.ID)
	if err != nil {
		t.Fatalf("ListRunSteps: %v", err)
	}
	if len(steps) != 4 || steps[3].NodeName != "hitl" || steps[3].Status != "waiting_approval" {
		t.Fatalf("esperava 4 steps (planner, executor, verifier, hitl), obtive: %+v", steps)
	}

	// Simula run preso em running após restart
	_, _ = r2Repo.RecordRun(ctx, RoutineRun{RoutineID: rt.ID, Status: "running", Outcome: "running"})
	recovered, err := runner.RecoverInterruptedRoutines(ctx)
	if err != nil || recovered != 1 {
		t.Fatalf("esperava recuperar 1 run interrompido, obtive %d (err=%v)", recovered, err)
	}
}

func TestApplyRoutineMetaTool_FlexiblePTBR(t *testing.T) {
	ctx := context.Background()
	r2Repo := openR2TestRepo(t)

	rt, _ := r2Repo.UpsertRoutine(ctx, Routine2{
		UserID:          "u1",
		Title:           "Água",
		Enabled:         true,
		Archetype:       "habit",
		HabitTarget:     8,
		DeliveryChannel: "feed",
		OnlyOnChange:    true,
	})

	res, err := ApplyRoutineMetaTool(ctx, r2Repo, "u1", rt.ID,
		"desativa, a cada 2 horas, manda no telegram, meta 10 copos e sempre avisa",
		time.Now().UTC(),
	)
	if err != nil || res == nil {
		t.Fatalf("ApplyRoutineMetaTool: %v", err)
	}
	got := res.Routine
	if got.Enabled {
		t.Fatalf("esperava Enabled=false")
	}
	if got.ScheduleMode != "interval" || got.IntervalMinutes != 120 {
		t.Fatalf("esperava interval 120m, obtive %s/%d", got.ScheduleMode, got.IntervalMinutes)
	}
	if got.DeliveryChannel != "telegram" || got.HabitTarget != 10 || got.OnlyOnChange {
		t.Fatalf("campos não atualizados corretamente: %+v", got)
	}
}
