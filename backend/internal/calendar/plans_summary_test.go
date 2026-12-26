package calendar

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestBuildPlansOverview_HolidayOverdueStaleAndNoDuplicates(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "plans.db"))
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer db.Close()

	userID := "usr_plans_1"
	now := time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC)
	nowStr := now.Format(time.RFC3339)
	if _, err := db.Exec(`INSERT INTO users (id, email, name, password_hash, created_at, updated_at) VALUES (?, 'p@v.com', 'Andre', 'h', ?, ?)`, userID, nowStr, nowStr); err != nil {
		t.Fatalf("seed user: %v", err)
	}

	// Feriado de dia inteiro hoje (25/12)
	_, err = db.Exec(`
		INSERT INTO events (id, user_id, title, start_at, end_at, source, category, created_at, updated_at)
		VALUES ('ev_hol', ?, 'Natal - Feriado', '2026-12-25T00:00:00Z', '2026-12-25T23:59:59Z', 'holiday', 'holiday', ?, ?)
	`, userID, nowStr, nowStr)
	if err != nil {
		t.Fatalf("seed holiday: %v", err)
	}

	// Evento de hoje (14:00-16:00)
	_, err = db.Exec(`
		INSERT INTO events (id, user_id, title, start_at, end_at, source, category, created_at, updated_at)
		VALUES ('ev_today', ?, 'Foco', '2026-12-25T14:00:00Z', '2026-12-25T16:00:00Z', 'vito', 'work', ?, ?)
	`, userID, nowStr, nowStr)
	if err != nil {
		t.Fatalf("seed today event: %v", err)
	}

	// Evento de amanhã (26/12)
	_, err = db.Exec(`
		INSERT INTO events (id, user_id, title, start_at, end_at, source, category, created_at, updated_at)
		VALUES ('ev_tmr', ?, 'Aula de inglês', '2026-12-26T10:00:00Z', '2026-12-26T11:00:00Z', 'vito', 'study', ?, ?)
	`, userID, nowStr, nowStr)
	if err != nil {
		t.Fatalf("seed tomorrow event: %v", err)
	}

	// Tarefa atrasada e antiga (> 7 dias)
	oldCreated := now.AddDate(0, 0, -9).Format(time.RFC3339)
	_, err = db.Exec(`
		INSERT INTO todos (id, user_id, title, status, priority, due_date, created_at, updated_at)
		VALUES ('td_stale', ?, 'Inscrever-se no concurso', 'pending', 'high', '2026-12-23T12:00:00Z', ?, ?)
	`, userID, oldCreated, oldCreated)
	if err != nil {
		t.Fatalf("seed stale todo: %v", err)
	}

	// Tarefa concluída
	_, err = db.Exec(`
		INSERT INTO todos (id, user_id, title, status, priority, created_at, updated_at)
		VALUES ('td_done', ?, 'Comprar presente', 'completed', 'low', ?, ?)
	`, userID, nowStr, nowStr)
	if err != nil {
		t.Fatalf("seed done todo: %v", err)
	}

	ov, err := BuildPlansOverview(context.Background(), db, userID, now, now)
	if err != nil {
		t.Fatalf("BuildPlansOverview: %v", err)
	}

	if ov.TodayCount != len(ov.Today) || ov.TodayCount != 3 {
		t.Fatalf("esperava TodayCount=3 (feriado + foco + tarefa atrasada), veio %d (%+v)", ov.TodayCount, ov.Today)
	}
	if len(ov.WeekStrip) != 7 {
		t.Fatalf("esperava 7 dias na faixa semanal, veio %d", len(ov.WeekStrip))
	}
	if len(ov.StaleTasks) != 1 || ov.StaleTasks[0].ID != "td_stale" {
		t.Fatalf("esperava 1 pendência antiga (td_stale), veio %+v", ov.StaleTasks)
	}
	if len(ov.BacklogAndDone) != 1 || ov.BacklogAndDone[0].ID != "td_done" {
		t.Fatalf("esperava 1 item concluído, veio %+v", ov.BacklogAndDone)
	}

	// UpNext nunca pode conter itens de Hoje.
	todayIDs := map[string]bool{}
	for _, it := range ov.Today {
		todayIDs[it.ID] = true
	}
	for _, it := range ov.UpNext {
		if todayIDs[it.ID] {
			t.Fatalf("item %s de Hoje repetido em Em seguida", it.ID)
		}
	}
	if len(ov.UpNext) != 1 || ov.UpNext[0].ID != "ev_tmr" {
		t.Fatalf("esperava ev_tmr em Em seguida, veio %+v", ov.UpNext)
	}
}

func TestBuildPlansOverview_GoTimeFormatAndRecurringReminder(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "plans_tz.db"))
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer db.Close()

	userID := "usr_plans_tz"
	now := time.Date(2026, 12, 25, 23, 40, 0, 0, time.UTC)
	nowStr := now.Format(time.RFC3339)
	_, _ = db.Exec(`INSERT INTO users (id, email, name, password_hash, created_at, updated_at) VALUES (?, 't@v.com', 'Andre', 'h', ?, ?)`, userID, nowStr, nowStr)

	// Tarefa criada com formato Go "2026-12-26 00:00:00 +0000 UTC" (nunca deve cair em Sem data e concluídas).
	_, _ = db.Exec(`
		INSERT INTO todos (id, user_id, title, status, priority, due_date, created_at, updated_at)
		VALUES ('td_tmr', ?, 'Criar app bau', 'pending', 'medium', '2026-12-26 00:00:00 +0000 UTC', ?, ?)
	`, userID, nowStr, nowStr)

	// Lembrete recorrente (beber água a cada 30 min).
	_, _ = db.Exec(`
		INSERT INTO todos (id, user_id, title, status, priority, remind_repeat, created_at, updated_at)
		VALUES ('rem_water', ?, 'Beber água', 'pending', 'low', 'every_30m', ?, ?)
	`, userID, nowStr, nowStr)

	ov, err := BuildPlansOverview(context.Background(), db, userID, now, now)
	if err != nil {
		t.Fatalf("BuildPlansOverview: %v", err)
	}
	if len(ov.UpNext) != 1 || ov.UpNext[0].Title != "Criar app bau" {
		t.Fatalf("esperava 'Criar app bau' em Em seguida, veio UpNext=%+v Backlog=%+v", ov.UpNext, ov.BacklogAndDone)
	}
	if len(ov.Today) != 1 || ov.Today[0].Kind != "reminder" || ov.Today[0].Subtitle != "A cada 30 min · 08h às 22h" {
		t.Fatalf("esperava lembrete recorrente em Hoje, veio %+v", ov.Today)
	}

	// Lembrete salvo como Rotina (triggers) também deve aparecer em Hoje como kind="reminder".
	_, _ = db.Exec(`
		INSERT INTO triggers (id, user_id, title, category, query, status, frequency, created_at, updated_at)
		VALUES ('tr_water', ?, 'Lembrar de beber água', 'reminder', 'Me lembre de beber água a cada 30 minutos', 'active', 'every_30m', ?, ?)
	`, userID, nowStr, nowStr)
	ov2, err := BuildPlansOverview(context.Background(), db, userID, now, now)
	if err != nil {
		t.Fatalf("BuildPlansOverview 2: %v", err)
	}
	foundTrig := false
	for _, it := range ov2.Today {
		if it.ID == "trig_tr_water" && it.Kind == "reminder" {
			foundTrig = true
		}
	}
	if !foundTrig {
		t.Fatalf("esperava rotina de lembrete em Hoje, veio %+v", ov2.Today)
	}

	// Caso real do usuário: tarefa criada pelo chat sem due_date nem remind_repeat ("Beber água a cada 30 minutos")
	// deve aparecer em Hoje como kind="reminder" com janela ativa diurna (08h às 22h).
	_, _ = db.Exec(`
		INSERT INTO todos (id, user_id, title, status, priority, created_at, updated_at)
		VALUES ('td_water_chat', ?, 'Beber água a cada 30 minutos', 'pending', 'medium', ?, ?)
	`, userID, nowStr, nowStr)
	ov3, err := BuildPlansOverview(context.Background(), db, userID, now, now)
	if err != nil {
		t.Fatalf("BuildPlansOverview 3: %v", err)
	}
	foundInferred := false
	for _, it := range ov3.Today {
		if it.ID == "td_water_chat" && it.Kind == "reminder" && it.Subtitle == "A cada 30 min · 08h às 22h" {
			foundInferred = true
		}
	}
	if !foundInferred {
		t.Fatalf("esperava 'Beber água a cada 30 minutos' inferido como lembrete diurno em Hoje, veio %+v", ov3.Today)
	}
}
