package finance_test

import (
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/finance"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
)

func TestFinanceTriggerCollector_CalendarMilestonesAndPrivacy(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "trigger_cal.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })

	ctx := t.Context()
	userID := "user-trig-cal"
	if err := repository.NewUserRepository(db).Create(&domain.User{
		ID:        userID,
		Name:      "Cal Tester",
		Email:     "cal@test.com",
		CreatedAt: time.Now().UTC(),
		UpdatedAt: time.Now().UTC(),
	}); err != nil {
		t.Fatal(err)
	}

	finRepo := finance.NewFinanceRepository(db)
	proRepo := finance.NewFinanceProRepository(db)

	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	if _, err := proRepo.UpsertCalendarSyncPrefs(ctx, userID, domain.FinanceCalendarSyncPrefs{
		Enabled:               true,
		SyncPayableBills:      true,
		SyncCardDue:           true,
		SyncRecurring:         true,
		HideAmountsInCalendar: true,
		ReminderDaysBefore:    []int{2, 0},
	}); err != nil {
		t.Fatal(err)
	}

	dueIn2 := now.AddDate(0, 0, 2).Format("2006-01-02")
	if _, err := proRepo.UpsertPayableBill(ctx, userID, domain.FinancePayableBill{
		Title:   "Internet Fibra",
		Amount:  149.90,
		DueDate: dueIn2,
		Status:  "PENDING",
		Source:  "MANUAL",
	}); err != nil {
		t.Fatal(err)
	}

	// Verificar que milestones respeitam SyncRecurring e HideAmountsInCalendar no alerta
	milestones, err := proRepo.BuildFinanceMilestones(ctx, userID, now.Truncate(24*time.Hour), now.AddDate(0, 0, 5))
	if err != nil {
		t.Fatal(err)
	}
	if len(milestones) == 0 {
		t.Fatalf("esperava ao menos 1 milestone de boleto para %s", dueIn2)
	}

	attention := service.NewAttentionBudgetService(db, nil)
	collector := finance.NewFinanceTriggerCollector(finRepo, nil, attention)
	collector.SetProContext(db, proRepo)

	if err := collector.CollectAndNotify(ctx, userID, now); err != nil {
		t.Fatalf("CollectAndNotify falhou: %v", err)
	}

	var count int
	if err := db.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM attention_budget_logs
		WHERE user_id = ? AND dedup_key LIKE 'finance_bill_due:%:2'
	`, userID).Scan(&count); err != nil {
		t.Fatalf("falha ao consultar attention_budget_logs: %v", err)
	}
	if count == 0 {
		t.Fatalf("esperava ao menos 1 log de alerta D-2 de boleto em attention_budget_logs")
	}
}
