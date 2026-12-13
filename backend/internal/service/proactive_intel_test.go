package service_test

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
)

func TestMLY08_ProactiveSQLAnomaliesOverloadAndBriefing(t *testing.T) {
	ctx := context.Background()
	db, err := database.Open(filepath.Join(t.TempDir(), "proactive_intel.db"))
	if err != nil {
		t.Fatalf("falha ao abrir sqlite: %v", err)
	}
	defer db.Close()

	userID := "u-proactive-1"
	_ = repository.NewUserRepository(db).Create(&domain.User{
		ID: userID, Name: "André", Email: "proactive@vito.ai", PasswordHash: "h",
		CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})

	now := time.Date(2026, 12, 13, 8, 0, 0, 0, time.UTC)

	// Popula média de 3 meses em Alimentação = R$ 300/mês e mês atual = R$ 520 (+73%) + assinatura Netflix 39.90 -> 49.90 (+25%)
	inserts := []struct {
		id, desc, cat string
		amt           float64
		rec           int
		at            time.Time
	}{
		{"tx1", "iFood", "Alimentação", 300, 0, time.Date(2026, 9, 10, 12, 0, 0, 0, time.UTC)},
		{"tx2", "iFood", "Alimentação", 300, 0, time.Date(2026, 10, 10, 12, 0, 0, 0, time.UTC)},
		{"tx3", "iFood", "Alimentação", 300, 0, time.Date(2026, 11, 10, 12, 0, 0, 0, time.UTC)},
		{"tx4", "iFood", "Alimentação", 520, 0, time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)},
		{"tx5", "Netflix", "Assinaturas", 39.90, 1, time.Date(2026, 11, 2, 10, 0, 0, 0, time.UTC)},
		{"tx6", "Netflix", "Assinaturas", 49.90, 1, time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)},
	}
	for _, it := range inserts {
		_, err := db.ExecContext(ctx, `
			INSERT INTO finance_transactions (id, user_id, pluggy_transaction_id, description, amount, transaction_type, category, is_recurring, tx_status, occurred_at, created_at)
			VALUES (?, ?, ?, ?, ?, 'DEBIT', ?, ?, 'POSTED', ?, ?)
		`, it.id, userID, "pg_"+it.id, it.desc, it.amt, it.cat, it.rec, it.at, now)
		if err != nil {
			t.Fatalf("erro ao inserir transação %s: %v", it.id, err)
		}
	}

	// Eventos consecutivos 09:00..13:30 (4.5h) -> deve detectar sobrecarga e calcular janela livre 13:30..19:00
	_, err = db.ExecContext(ctx, `
		INSERT INTO events (id, user_id, title, start_at, end_at, created_at, updated_at) VALUES
		('ev1', ?, 'Reunião 1', ?, ?, ?, ?),
		('ev2', ?, 'Reunião 2', ?, ?, ?, ?)
	`,
		userID, time.Date(2026, 12, 13, 9, 0, 0, 0, time.UTC), time.Date(2026, 12, 13, 11, 0, 0, 0, time.UTC), now, now,
		userID, time.Date(2026, 12, 13, 11, 10, 0, 0, time.UTC), time.Date(2026, 12, 13, 13, 30, 0, 0, time.UTC), now, now,
	)
	if err != nil {
		t.Fatalf("erro ao inserir eventos: %v", err)
	}

	_, err = db.ExecContext(ctx, `
		INSERT INTO todos (id, user_id, title, status, due_date, created_at, updated_at) VALUES
		('td1', ?, 'Pagar boleto', 'pending', ?, ?, ?)
	`, userID, time.Date(2026, 12, 11, 0, 0, 0, 0, time.UTC), now, now)
	if err != nil {
		t.Fatalf("erro ao inserir todo: %v", err)
	}

	svc := service.NewProactiveIntelService(db)
	alerts, err := svc.DetectFinancialAnomalies(ctx, userID, now)
	if err != nil {
		t.Fatalf("DetectFinancialAnomalies erro: %v", err)
	}
	if len(alerts) < 2 {
		t.Fatalf("esperava ao menos 2 alertas (categoria >25%% + recorrência >=10%%), obteve %+v", alerts)
	}

	ov, err := svc.DetectScheduleOverload(ctx, userID, now)
	if err != nil {
		t.Fatalf("DetectScheduleOverload erro: %v", err)
	}
	if !ov.Overloaded || ov.MaxConsecutiveHours < 4.0 || len(ov.FreeWindows) < 2 {
		t.Fatalf("esperava sobrecarga >=4h e janelas livres (08-09h e 13:30-19h), obteve %+v", ov)
	}

	br, err := svc.BuildDeterministicMorningBriefing(ctx, userID, now)
	if err != nil {
		t.Fatalf("BuildDeterministicMorningBriefing erro: %v", err)
	}
	if br.EventsCount != 2 || br.PendingTodosCount != 1 || br.OverdueTodosCount != 1 || br.MonthSpent < 569.0 {
		t.Errorf("briefing determinístico incorreto: %+v", br)
	}
	if br.LatencyMs >= 50 {
		t.Errorf("esperava briefing SQL < 50ms, obteve %dms", br.LatencyMs)
	}
}
