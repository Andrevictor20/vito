package routines_test

import (
	"context"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/service"
)

// TestRadarSpam_AC01_SilentBotReportNeverPushes protege o bug relatado:
// "Radar: Repórter do dia — Ficou em silêncio: nada novo" não pode virar push.
// O caminho silencioso do runner (aqui via fast-path de preço fora do alvo) tem
// de virar histórico lido, nunca notificação.
func TestRadarSpam_AC01_SilentBotReportNeverPushes(t *testing.T) {
	db, botRepo, convRepo, cat := openBotTestDB(t)
	now := time.Now().UTC()

	push := &fakeBotPush{}
	triggerRepo := routines.NewTriggerRepository(db)
	runner := routines.NewRoutineRunner(
		botRepo,
		triggerRepo,
		convRepo,
		cat,
		&fakeBotRuntime{},
		push,
		service.NewAttentionBudgetService(db, nil),
	)
	runner.SetPriceFetcher(func(context.Context, *domain.Bot) (float64, string, bool, error) {
		return 4200, "R$ 4.200", true, nil
	})

	due := now.Add(-1 * time.Minute)
	bot := &domain.Bot{
		ID:                "bot-radar-ac01",
		UserID:            "u1",
		Title:             "Repórter do dia",
		Goal:              "Avisar quando a TV ficar abaixo do alvo.",
		Query:             "TV 55",
		ConditionType:     string(domain.ConditionPriceBelow),
		TargetValue:       "3000",
		Status:            domain.TriggerStatusActive,
		Frequency:         domain.FrequencyDailyMorning,
		QuietOnlyOnChange: true,
		NextCheckAt:       &due,
	}
	if err := botRepo.Create(context.Background(), bot); err != nil {
		t.Fatalf("botRepo.Create: %v", err)
	}

	worker := routines.NewRoutineWorker(triggerRepo, push, runner)
	if _, err := worker.CheckAndEvaluateTriggers(now); err != nil {
		t.Fatalf("CheckAndEvaluateTriggers: %v", err)
	}

	if len(push.sent) != 0 {
		t.Fatalf("AC-01 violado: relatório silencioso gerou push: %v", push.sent)
	}
	logs, err := triggerRepo.ListLogsByTrigger(bot.ID)
	if err != nil {
		t.Fatalf("ListLogsByTrigger: %v", err)
	}
	if len(logs) != 1 {
		t.Fatalf("esperava exatamente 1 log de histórico, obteve %d", len(logs))
	}
	if !logs[0].IsRead {
		t.Fatalf("log silencioso deveria ser marcado como lido, is_read=false")
	}
}

// TestRadarSpam_AC01b_QuietBotNotifiesOnFreshFact reproduz a fiação de produção:
// o worker aplica o delta gate e grava os hashes antes de chamar o runner. O
// runner não pode reaplicar o mesmo gate (veria "nada novo" e silenciaria o bot
// quiet, que é o default de criação).
func TestRadarSpam_AC01b_QuietBotNotifiesOnFreshFact(t *testing.T) {
	db, botRepo, convRepo, cat := openBotTestDB(t)
	now := time.Now().UTC()

	push := &fakeBotPush{}
	rt := &fakeBotRuntime{}
	triggerRepo := routines.NewTriggerRepository(db)
	runner := routines.NewRoutineRunner(
		botRepo,
		triggerRepo,
		convRepo,
		cat,
		rt,
		push,
		service.NewAttentionBudgetService(db, nil),
	)
	runnerDeltaCalls := 0
	runner.SetDeltaFetcher(func(context.Context, *domain.Bot) ([]string, []string, error) {
		runnerDeltaCalls++
		return nil, []string{"hash-fato-novo"}, nil
	})

	workerDeltaCalls := 0
	worker := routines.NewRoutineWorker(triggerRepo, push, runner)
	worker.SetDeltaFetcher(func(context.Context, *domain.Trigger) ([]string, []string, error) {
		workerDeltaCalls++
		return []string{"hash-fato-novo"}, []string{"hash-fato-novo"}, nil
	})

	bot := newRadarSpamBot(t, botRepo, "bot-radar-ac01b", true, now)
	if _, err := worker.CheckAndEvaluateTriggers(now); err != nil {
		t.Fatalf("CheckAndEvaluateTriggers: %v", err)
	}

	if workerDeltaCalls != 1 {
		t.Fatalf("worker deveria consultar o delta uma vez, obteve %d", workerDeltaCalls)
	}
	if runnerDeltaCalls != 0 {
		t.Fatalf("runner não pode reaplicar o delta gate no fluxo do worker, chamou %d vez(es)", runnerDeltaCalls)
	}
	if len(rt.calls) != 1 {
		t.Fatalf("fato novo deveria executar a IA uma vez, obteve %d", len(rt.calls))
	}
	if len(push.sent) != 1 {
		t.Fatalf("AC-01b violado: esperava 1 push, obteve %d: %v", len(push.sent), push.sent)
	}
	logs, err := triggerRepo.ListLogsByTrigger(bot.ID)
	if err != nil {
		t.Fatalf("ListLogsByTrigger: %v", err)
	}
	if len(logs) != 1 {
		t.Fatalf("esperava 1 log entregue, obteve %d", len(logs))
	}
	if logs[0].IsRead {
		t.Fatalf("log entregue não pode nascer lido")
	}
}
