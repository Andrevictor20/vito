package routines

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func openR2TestRepo(t *testing.T) *Routines2Repo {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), "r2.db"))
	if err != nil {
		t.Fatalf("OpenSQLite: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return NewRoutines2Repo(db)
}

func TestRoutines2_WindowConflictBudgetAndStaleData(t *testing.T) {
	rt := Routine2{
		Enabled:                true,
		ActiveHoursStart:       "08:00",
		ActiveHoursEnd:         "22:00",
		ActiveDays:             "weekdays",
		CalendarConflictPolicy: "defer_until_free",
		MaxRunsPerDay:          4,
	}

	// Sábado -> skipped_window
	sat := time.Date(2026, 12, 26, 10, 0, 0, 0, time.UTC)
	if d := EvaluateExecutionPolicy(rt, sat, 0, false); d.Allowed || d.Outcome != "skipped_window" {
		t.Fatalf("sábado deveria retornar skipped_window, obteve %+v", d)
	}

	// Segunda 10h em reunião -> deferred_busy
	mon := time.Date(2026, 12, 28, 10, 0, 0, 0, time.UTC)
	if d := EvaluateExecutionPolicy(rt, mon, 0, true); d.Allowed || d.Outcome != "deferred_busy" {
		t.Fatalf("reunião deveria retornar deferred_busy, obteve %+v", d)
	}

	// Orçamento atingido -> budget_capped
	if d := EvaluateExecutionPolicy(rt, mon, 4, false); d.Allowed || d.Outcome != "budget_capped" {
		t.Fatalf("orçamento atingido deveria retornar budget_capped, obteve %+v", d)
	}

	// Dados antigos nunca são mascarados como no_change
	stale, outcome, msg := EvaluateStaleData(mon.Add(-14*time.Hour), 12, mon)
	if !stale || outcome != "stale_data" || msg == "" {
		t.Fatalf("esperado stale_data, obteve stale=%v outcome=%s msg=%s", stale, outcome, msg)
	}

	// Meeting Pre-Pack 30–45 min antes
	pack := BuildMeetingPrePack("Sync Q1", "Carlos", "whatsapp", "Enviei a planilha", 35)
	if pack == nil || pack.MinutesUntil != 35 {
		t.Fatalf("MeetingPrePack deveria ser gerado para 35 min: %+v", pack)
	}
}

func TestRoutines2_CompileDryRunAndMetaTools(t *testing.T) {
	repo := openR2TestRepo(t)
	ctx := context.Background()

	// Etapa 4: Dry-Run sem persistir
	dry, err := CompileRoutine(ctx, repo, CompileRequest{
		UserID:        "u1",
		Title:         "Resumo de E-mails para Linear",
		GoalText:      "Transformar e-mails urgentes em tarefas",
		BoundToolkits: []string{"Gmail", "Linear"},
		DryRunSample:  "Teste real encontrou 2 e-mails que virariam tarefas.",
	}, map[string]bool{"gmail": true, "linear": true})
	if err != nil || dry.Stage != 4 || dry.Contract.BlockType != "routine_contract" {
		t.Fatalf("Dry-Run falhou: %+v / %v", dry, err)
	}

	// Etapa 5: Confirmar e persistir
	saved, err := CompileRoutine(ctx, repo, CompileRequest{
		UserID:         "u1",
		Title:          "Resumo de E-mails para Linear",
		GoalText:       "Transformar e-mails urgentes em tarefas",
		BoundToolkits:  []string{"Gmail", "Linear"},
		ConfirmPersist: true,
	}, map[string]bool{"gmail": true, "linear": true})
	if err != nil || saved.Stage != 5 || saved.PersistedRoutine == nil {
		t.Fatalf("Persistência falhou: %+v / %v", saved, err)
	}

	// Meta-tools em linguagem natural (Bottom Sheet / Chat / Voz)
	res, err := ApplyRoutineMetaTool(
		ctx, repo, "u1", saved.PersistedRoutine.ID,
		"Só dias úteis, das 8h às 22h, limita a 4x por dia, se for urgente toca alarme e salva como skill",
		time.Date(2026, 12, 26, 12, 0, 0, 0, time.UTC),
	)
	if err != nil || res == nil {
		t.Fatalf("ApplyRoutineMetaTool falhou: %v", err)
	}
	if res.Routine.ActiveDays != "weekdays" || res.Routine.MaxRunsPerDay != 4 || !res.Routine.CriticalAlarm || res.Routine.SkillID == "" {
		t.Fatalf("mutações não aplicadas corretamente: %+v", res.Routine)
	}
	if len(res.InvalidateQueries) == 0 {
		t.Fatal("esperado invalidate_queries não vazio")
	}
}

func TestRoutines2_RoutesCoexistWithBotHandler(t *testing.T) {
	repo := openR2TestRepo(t)
	r := chi.NewRouter()
	h2 := NewRoutines2Handler(repo, nil)
	bh := &RoutineHandler{}
	h2.RegisterRoutes(r)
	bh.RegisterRoutes(r)
}

func TestRoutines2_SeedFromLegacyTriggerAndAdjust(t *testing.T) {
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
		INSERT INTO triggers (id, user_id, title, category, query, goal, status, scheduled_time, days_of_week, created_at, updated_at)
		VALUES ('legacy-1', 'u1', 'Monitor de Preços', 'compras', 'Poco X8', 'Avisar abaixo de 2900', 'active', '09:00', 'DAILY', datetime('now'), datetime('now'))
	`)
	if err != nil {
		t.Fatalf("insert legacy trigger: %v", err)
	}
	res, err := ApplyRoutineMetaTool(ctx, repo, "u1", "legacy-1", "Só dias úteis", time.Now().UTC())
	if err != nil || res == nil {
		t.Fatalf("ApplyRoutineMetaTool falhou em trigger legado: %+v / %v", res, err)
	}
	if res.Routine.ActiveDays != "weekdays" {
		t.Fatalf("esperado weekdays, obteve %s", res.Routine.ActiveDays)
	}
}
