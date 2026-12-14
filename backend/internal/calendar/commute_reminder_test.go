package calendar

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/service"
)

type stubCommuteEval struct {
	origin  string
	leaveAt time.Time
	summary string
}

func (s *stubCommuteEval) DefaultOriginForUser(_ context.Context, _ string) string {
	return s.origin
}

func (s *stubCommuteEval) ComputeLeaveAlertSummary(_ context.Context, _, _, _ string, _ time.Time) (time.Time, string, error) {
	return s.leaveAt, s.summary, nil
}

func TestReminderWorker_ProactiveCommuteAlertWithDedup(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "commute_rem.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-c', 'C', 'c@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)
	now := time.Now().UTC().Truncate(time.Minute)
	startAt := now.Add(35 * time.Minute)
	endAt := startAt.Add(1 * time.Hour)
	_, err = db.Exec(`INSERT INTO events (id, user_id, title, location, start_at, end_at, created_at, updated_at) VALUES ('ev-commute', 'u-c', 'Dentista', 'Av Paulista 1000', ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`, startAt, endAt)
	if err != nil {
		t.Fatal(err)
	}

	evRepo := NewEventRepository(db)
	budget := service.NewAttentionBudgetService(db, evRepo)
	worker := NewReminderWorker(evRepo, nil, 15*time.Minute)
	worker.SetAttentionBudget(budget)
	worker.SetCommuteEvaluator(&stubCommuteEval{
		origin:  "Rua Augusta 500",
		leaveAt: now.Add(2 * time.Minute),
		summary: "23 min (6.4 km)",
	})

	if _, err := worker.CheckAndDispatchReminders(now); err != nil {
		t.Fatal(err)
	}

	// Segunda chamada no mesmo minuto é deduplicada pelo AttentionBudgetService (commute_leave:ev-commute)
	allowed, dec := budget.ShouldDeliver(context.Background(), service.AttentionCandidate{
		UserID:       "u-c",
		SourceWorker: "commute_worker",
		Category:     "agenda",
		Urgency:      "normal",
		DedupKey:     "commute_leave:ev-commute",
		Title:        "Hora de sair",
		Body:         "Teste",
		Now:          now,
	})
	if allowed || dec == nil || dec.Status != service.AttentionStatusDeduplicated {
		t.Fatalf("esperava deduplicação de commute_leave, got allowed=%v dec=%#v", allowed, dec)
	}
	_ = domain.Event{}
}
