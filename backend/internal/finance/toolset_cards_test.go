package finance_test

import (
	"context"
	"encoding/json"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/finance"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
)

func TestFinanceToolset_FeedbackCardsOnWriteOps(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "fin_cards.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })

	userID := "user-fin-cards"
	_ = repository.NewUserRepository(db).Create(&domain.User{
		ID: userID, Name: "FC", Email: "fc@test.com", PasswordHash: "h",
		CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})

	finRepo := finance.NewFinanceRepository(db)
	limitRepo := finance.NewFinanceLimitRepository(db)
	finSvc := finance.NewFinanceService(finRepo)
	limitSvc := finance.NewFinanceLimitService(limitRepo, finRepo)

	manualAcc, err := finSvc.UpsertManualAccount(context.Background(), userID, domain.ManualAccountInput{
		Name:           "Carteira Principal",
		AccountSubtype: "CASH",
		Balance:        500,
	})
	if err != nil {
		t.Fatalf("UpsertManualAccount: %v", err)
	}

	ts := finance.NewFinanceToolset(finSvc, finRepo)
	ts.SetLimitService(limitSvc)

	ctx := context.Background()
	execCtx := &domain.ToolExecutionContext{UserID: userID, Channel: "app_mobile"}

	// 1. record_manual_transaction emite card finance
	txRes, err := ts.Execute(ctx, execCtx, "record_manual_transaction", json.RawMessage(`{"account_id":"`+manualAcc.ID+`","description":"Almoço","amount":45.5,"transaction_type":"DEBIT","category":"Alimentação"}`))
	if err != nil {
		t.Fatalf("record_manual_transaction: %v", err)
	}
	if len(txRes.Cards) != 1 || txRes.Cards[0].Type != "finance" || txRes.Cards[0].Title != "Almoço" {
		t.Fatalf("esperava card finance em record_manual_transaction, obteve: %+v", txRes.Cards)
	}

	// 2. upsert_spending_limit emite card finance
	limRes, err := ts.Execute(ctx, execCtx, "upsert_spending_limit", json.RawMessage(`{"scope_type":"CATEGORY","title":"Lazer","category":"Lazer","target_amount":300}`))
	if err != nil {
		t.Fatalf("upsert_spending_limit: %v", err)
	}
	if len(limRes.Cards) != 1 || limRes.Cards[0].Type != "finance" || limRes.Cards[0].Title != "Lazer" {
		t.Fatalf("esperava card finance em upsert_spending_limit, obteve: %+v", limRes.Cards)
	}

	// 3. manage_finance_tags (criação) emite card finance
	tagRes, err := ts.Execute(ctx, execCtx, "manage_finance_tags", json.RawMessage(`{"tag_name":"viagem","auto_start_date":"2026-12-01","auto_end_date":"2026-12-10"}`))
	if err != nil {
		t.Fatalf("manage_finance_tags: %v", err)
	}
	if len(tagRes.Cards) != 1 || tagRes.Cards[0].Type != "finance" || tagRes.Cards[0].Title != "#viagem" {
		t.Fatalf("esperava card finance em manage_finance_tags, obteve: %+v", tagRes.Cards)
	}

	// 4. get_summary emite card finance_summary
	sumRes, err := ts.Execute(ctx, execCtx, "get_summary", json.RawMessage(`{}`))
	if err != nil {
		t.Fatalf("get_summary: %v", err)
	}
	if len(sumRes.Cards) != 1 || sumRes.Cards[0].Type != "finance_summary" {
		t.Fatalf("esperava card finance_summary em get_summary, obteve: %+v", sumRes.Cards)
	}

	// 5. get_spending_limits_status emite card spending_limit_alert
	limStatusRes, err := ts.Execute(ctx, execCtx, "get_spending_limits_status", json.RawMessage(`{}`))
	if err != nil {
		t.Fatalf("get_spending_limits_status: %v", err)
	}
	if len(limStatusRes.Cards) != 1 || limStatusRes.Cards[0].Type != "spending_limit_alert" || limStatusRes.Cards[0].Title != "Lazer" {
		t.Fatalf("esperava card spending_limit_alert em get_spending_limits_status, obteve: %+v", limStatusRes.Cards)
	}
}
