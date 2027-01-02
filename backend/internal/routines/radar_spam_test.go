package routines_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/service"
)

// radarSpamBRT mantém o mesmo fuso usado pelos workers em produção.
func radarSpamBRT() *time.Location {
	return time.FixedZone("BRT", -3*3600)
}

// newRadarSpamBot cria uma rotina real no SQLite de teste, já vencida para o tick.
func newRadarSpamBot(t *testing.T, repo *routines.BotRepositorySQLite, id string, quiet bool, now time.Time) *domain.Bot {
	t.Helper()
	due := now.Add(-1 * time.Minute)
	bot := &domain.Bot{
		ID:                id,
		UserID:            "u1",
		Title:             "Repórter do dia",
		Goal:              "Entregar um resumo diário curto de notícias.",
		Query:             "notícias",
		ConditionType:     string(domain.ConditionDailyBrief),
		Status:            domain.TriggerStatusActive,
		Frequency:         domain.FrequencyDailyMorning,
		QuietOnlyOnChange: quiet,
		NextCheckAt:       &due,
	}
	if err := repo.Create(context.Background(), bot); err != nil {
		t.Fatalf("botRepo.Create: %v", err)
	}
	return bot
}

// TestRadarSpam_AC02_PositiveRunPushesOnceAndLogsOnce impede o duplo envio
// RoutineRunner + RoutineWorker e o duplo trigger_log na mesma execução.
func TestRadarSpam_AC02_PositiveRunPushesOnceAndLogsOnce(t *testing.T) {
	db, botRepo, convRepo, cat := openBotTestDB(t)
	ctx := context.Background()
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

	bot := newRadarSpamBot(t, botRepo, "bot-radar-ac02", false, now)
	worker := routines.NewRoutineWorker(triggerRepo, push, runner)
	// Fiação real de produção: o worker sempre instala o delta gate.
	worker.SetDeltaFetcher(func(context.Context, *domain.Trigger) ([]string, []string, error) {
		return []string{"hash-ac02"}, []string{"hash-ac02"}, nil
	})

	if _, err := worker.CheckAndEvaluateTriggers(now); err != nil {
		t.Fatalf("CheckAndEvaluateTriggers: %v", err)
	}

	if len(push.sent) != 1 {
		t.Fatalf("AC-02 violado: esperava 1 push, obteve %d: %v", len(push.sent), push.sent)
	}
	logs, err := triggerRepo.ListLogsByTrigger(bot.ID)
	if err != nil {
		t.Fatalf("ListLogsByTrigger: %v", err)
	}
	if len(logs) != 1 {
		t.Fatalf("AC-02 violado: esperava 1 trigger_log, obteve %d", len(logs))
	}
	turns, err := convRepo.ListTurnsByThread(ctx, "bot_"+bot.ID, 10)
	if err != nil {
		t.Fatalf("ListTurnsByThread: %v", err)
	}
	if len(turns) != 1 || turns[0].Content == "" {
		t.Fatalf("esperava 1 turno do relatório no chat do bot, obteve %d", len(turns))
	}
}

// TestRadarSpam_AC03_EvaluatePayloadCarriesGate garante que o payload que
// chega ao RoutineWorker expõe condition_met/confidence (parseEvalSignal).
func TestRadarSpam_AC03_EvaluatePayloadCarriesGate(t *testing.T) {
	db, botRepo, convRepo, cat := openBotTestDB(t)
	ctx := context.Background()
	now := time.Now().UTC()

	makeRunner := func() *routines.RoutineRunner {
		return routines.NewRoutineRunner(
			botRepo,
			routines.NewTriggerRepository(db),
			convRepo,
			cat,
			&fakeBotRuntime{},
			&fakeBotPush{},
			service.NewAttentionBudgetService(db, nil),
		)
	}

	silentRunner := makeRunner()
	silentRunner.SetPriceFetcher(func(context.Context, *domain.Bot) (float64, string, bool, error) {
		return 4200, "R$ 4.200", true, nil
	})
	due := now.Add(-1 * time.Minute)
	silentBot := &domain.Bot{
		ID:                "bot-radar-ac03-silent",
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
	if err := botRepo.Create(ctx, silentBot); err != nil {
		t.Fatalf("botRepo.Create: %v", err)
	}
	if _, payload, err := silentRunner.Evaluate(ctx, &domain.Trigger{ID: silentBot.ID, UserID: "u1"}); err != nil {
		t.Fatalf("Evaluate silencioso: %v", err)
	} else {
		var gate struct {
			ConditionMet *bool `json:"condition_met"`
			Confidence   *int  `json:"confidence"`
		}
		if err := json.Unmarshal([]byte(payload), &gate); err != nil {
			t.Fatalf("payload do Evaluate não é JSON: %v (%s)", err, payload)
		}
		if gate.ConditionMet == nil || *gate.ConditionMet {
			t.Fatalf("silencioso deveria expor condition_met=false, payload=%s", payload)
		}
		if gate.Confidence == nil || *gate.Confidence != 0 {
			t.Fatalf("silencioso deveria expor confidence=0, payload=%s", payload)
		}
	}

	positiveRunner := makeRunner()
	positiveBot := newRadarSpamBot(t, botRepo, "bot-radar-ac03-positive", false, now)
	if _, payload, err := positiveRunner.Evaluate(ctx, &domain.Trigger{ID: positiveBot.ID, UserID: "u1"}); err != nil {
		t.Fatalf("Evaluate positivo: %v", err)
	} else {
		var gate struct {
			ConditionMet *bool `json:"condition_met"`
			Confidence   *int  `json:"confidence"`
		}
		if err := json.Unmarshal([]byte(payload), &gate); err != nil {
			t.Fatalf("payload do Evaluate não é JSON: %v (%s)", err, payload)
		}
		if gate.ConditionMet == nil || !*gate.ConditionMet {
			t.Fatalf("positivo deveria expor condition_met=true, payload=%s", payload)
		}
		if gate.Confidence == nil || *gate.Confidence < domain.MinTriggerConfidence {
			t.Fatalf("positivo deveria expor confidence>=75, payload=%s", payload)
		}
	}
}

func cooldownFixture(now time.Time, payload string, lastNotified *time.Time) (*mockTriggerRepo, *mockPushDispatcher, *routines.RoutineWorker) {
	due := now.Add(-1 * time.Minute)
	repo := &mockTriggerRepo{
		triggers: []domain.Trigger{
			{
				ID: "trg-radar-cooldown", UserID: "user-1", Title: "Radar Cooldown",
				Query: "novidades", Status: domain.TriggerStatusActive,
				Frequency: domain.FrequencyHourly, NextCheckAt: &due,
			},
		},
		lastNotifiedAt: lastNotified,
	}
	push := &mockPushDispatcher{}
	worker := routines.NewRoutineWorker(repo, push, &scriptedEvaluator{payload: payload})
	return repo, push, worker
}

// TestRadarSpam_AC04_RegularCooldownAndCriticalBypass limita repetição por
// radar sem bloquear alarmes críticos.
func TestRadarSpam_AC04_RegularCooldownAndCriticalBypass(t *testing.T) {
	now := time.Date(2026, 12, 8, 13, 0, 0, 0, time.UTC)
	payload := `{"condition_met":true,"confidence":95,"urgency":"normal"}`

	t.Run("cooldown ativo suprime push mas preserva histórico", func(t *testing.T) {
		recent := now.Add(-5 * time.Minute)
		repo, push, worker := cooldownFixture(now, payload, &recent)
		if _, err := worker.CheckAndEvaluateTriggers(now); err != nil {
			t.Fatalf("CheckAndEvaluateTriggers: %v", err)
		}
		if len(push.calls) != 0 {
			t.Fatalf("esperava 0 pushes em cooldown, obteve %d", len(push.calls))
		}
		if len(repo.logs) != 1 {
			t.Fatalf("cooldown não pode esconder o histórico: esperava 1 log, obteve %d", len(repo.logs))
		}
		if repo.lastNotifiedAt == nil || !repo.lastNotifiedAt.Equal(recent) {
			t.Fatalf("cooldown não deve renovar last_notified_at: %v", repo.lastNotifiedAt)
		}
	})

	t.Run("critico fura o cooldown", func(t *testing.T) {
		recent := now.Add(-5 * time.Minute)
		critical := `{"condition_met":true,"confidence":95,"urgency":"critical"}`
		_, push, worker := cooldownFixture(now, critical, &recent)
		if _, err := worker.CheckAndEvaluateTriggers(now); err != nil {
			t.Fatalf("CheckAndEvaluateTriggers: %v", err)
		}
		if len(push.calls) != 1 {
			t.Fatalf("esperava 1 push crítico, obteve %d", len(push.calls))
		}
		if push.calls[0].priority != "urgent" {
			t.Fatalf("push crítico deveria usar prioridade urgent, veio %q", push.calls[0].priority)
		}
	})

	t.Run("fora do cooldown notifica e renova marca", func(t *testing.T) {
		old := now.Add(-45 * time.Minute)
		repo, push, worker := cooldownFixture(now, payload, &old)
		if _, err := worker.CheckAndEvaluateTriggers(now); err != nil {
			t.Fatalf("CheckAndEvaluateTriggers: %v", err)
		}
		if len(push.calls) != 1 {
			t.Fatalf("esperava 1 push fora do cooldown, obteve %d", len(push.calls))
		}
		if repo.lastNotifiedAt == nil || !repo.lastNotifiedAt.Equal(now) {
			t.Fatalf("last_notified_at deveria ser renovado para o tick, veio %v", repo.lastNotifiedAt)
		}
	})
}

type countingEvaluator struct {
	calls int
}

func (c *countingEvaluator) Evaluate(context.Context, *domain.Trigger) (string, string, error) {
	c.calls++
	return "Resumo qualquer", `{"condition_met":true,"confidence":95}`, nil
}

func (c *countingEvaluator) TestEvaluate(context.Context, *domain.Trigger) (*domain.TriggerTestResult, error) {
	return &domain.TriggerTestResult{}, nil
}

// TestRadarSpam_AC05_DeltaErrorSkipsEvaluation evita loop de IA/push quando a
// fonte de dados está indisponível.
func TestRadarSpam_AC05_DeltaErrorSkipsEvaluation(t *testing.T) {
	now := time.Date(2026, 12, 8, 13, 0, 0, 0, time.UTC)
	due := now.Add(-1 * time.Minute)
	repo := &mockTriggerRepo{
		triggers: []domain.Trigger{
			{
				ID: "trg-radar-delta", UserID: "user-1", Title: "Radar Fonte Instável",
				Query: "notícias", Status: domain.TriggerStatusActive,
				Frequency: domain.FrequencyHourly, NextCheckAt: &due,
			},
		},
	}
	push := &mockPushDispatcher{}
	eval := &countingEvaluator{}
	worker := routines.NewRoutineWorker(repo, push, eval)
	worker.SetDeltaFetcher(func(context.Context, *domain.Trigger) ([]string, []string, error) {
		return nil, nil, errors.New("fonte fora do ar")
	})

	if _, err := worker.CheckAndEvaluateTriggers(now); err != nil {
		t.Fatalf("CheckAndEvaluateTriggers: %v", err)
	}
	if eval.calls != 0 {
		t.Fatalf("falha de fonte não pode executar IA: calls=%d", eval.calls)
	}
	if len(push.calls) != 0 {
		t.Fatalf("falha de fonte não pode notificar: pushes=%d", len(push.calls))
	}
	updated, _ := repo.GetByID("trg-radar-delta", "user-1")
	if updated == nil || updated.NextCheckAt == nil {
		t.Fatalf("esperava próxima checagem agendada")
	}
	if updated.NextCheckAt.Before(now.Add(14*time.Minute)) || updated.NextCheckAt.After(now.Add(16*time.Minute)) {
		t.Fatalf("esperava retry ~15min, obteve %v", updated.NextCheckAt)
	}
	if updated.LastError == "" {
		t.Fatalf("esperava last_error preenchido para visibilidade honesta")
	}
}

// TestRadarSpam_AC06_CreateBotSchedulesNextCheck garante que rotinas nascem
// com próxima checagem e que o horário diário do catálogo é aplicado.
func TestRadarSpam_AC06_CreateBotSchedulesNextCheck(t *testing.T) {
	t.Run("repositório grava next_check_at", func(t *testing.T) {
		_, botRepo, _, _ := openBotTestDB(t)
		bot := &domain.Bot{
			ID: "bot-radar-ac06-repo", UserID: "u1", Title: "Repórter do dia",
			Goal: "Resumo diário", Query: "notícias",
			Status: domain.TriggerStatusActive, Frequency: domain.FrequencyDailyMorning,
			ScheduledTime: "07:30",
		}
		if err := botRepo.Create(context.Background(), bot); err != nil {
			t.Fatalf("Create: %v", err)
		}
		stored, err := botRepo.GetByID(context.Background(), bot.ID, "u1")
		if err != nil {
			t.Fatalf("GetByID: %v", err)
		}
		if stored.NextCheckAt == nil {
			t.Fatalf("next_check_at não pode ficar nulo")
		}
		local := stored.NextCheckAt.In(radarSpamBRT())
		if local.Hour() != 7 || local.Minute() != 30 {
			t.Fatalf("esperava próxima checagem às 07:30 BRT, veio %v", local)
		}
	})

	t.Run("template aplica horário diário do catálogo", func(t *testing.T) {
		_, h, _, _, userID := setupBotHandlerTest(t)
		r := mountBotRoutes(h)
		rec := doBotReq(t, r, userID, http.MethodPost, "/api/v1/routines", map[string]string{"template_key": "daily_reporter"})
		if rec.Code != http.StatusCreated {
			t.Fatalf("create template bot = %d: %s", rec.Code, rec.Body.String())
		}
		var created routines.BotResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {
			t.Fatalf("decode BotResponse: %v", err)
		}
		if created.ScheduledTime != "07:30" {
			t.Fatalf("template deveria agendar 07:30, veio %q", created.ScheduledTime)
		}
		if created.NextCheckAt == nil {
			t.Fatalf("template deveria preencher next_check_at")
		}
	})
}

// TestRadarSpam_AC07_LegacyPayloadsStillNotify preserva compatibilidade com
// radares legados sem campos de gate.
func TestRadarSpam_AC07_LegacyPayloadsStillNotify(t *testing.T) {
	now := time.Date(2026, 12, 8, 13, 0, 0, 0, time.UTC)
	_, push, worker := gateFixture(`{"status":"ok"}`, nil)
	if _, err := worker.CheckAndEvaluateTriggers(now); err != nil {
		t.Fatalf("CheckAndEvaluateTriggers: %v", err)
	}
	if len(push.calls) != 1 {
		t.Fatalf("payload legado deveria notificar uma vez, obteve %d", len(push.calls))
	}
}

// TestRadarSpam_AC08_ConsecutiveTicksAtMostOnePush simula a rajada original:
// dois ticks seguidos com a mesma fonte/estado não podem duplicar push.
func TestRadarSpam_AC08_ConsecutiveTicksAtMostOnePush(t *testing.T) {
	now := time.Date(2026, 12, 8, 13, 0, 0, 0, time.UTC)
	due := now.Add(-1 * time.Minute)
	repo := &mockTriggerRepo{
		triggers: []domain.Trigger{
			{
				ID: "trg-radar-burst", UserID: "user-1", Title: "Radar Rajada",
				Query: "novidades", Status: domain.TriggerStatusActive,
				Frequency: domain.FrequencyImmediate, NextCheckAt: &due,
			},
		},
	}
	push := &mockPushDispatcher{}
	worker := routines.NewRoutineWorker(repo, push, &scriptedEvaluator{
		payload: `{"condition_met":true,"confidence":95}`,
	})

	if _, err := worker.CheckAndEvaluateTriggers(now); err != nil {
		t.Fatalf("primeiro tick: %v", err)
	}
	if _, err := worker.CheckAndEvaluateTriggers(now.Add(3 * time.Minute)); err != nil {
		t.Fatalf("segundo tick: %v", err)
	}
	if len(push.calls) > 1 {
		t.Fatalf("AC-08 violado: rajada gerou %d pushes", len(push.calls))
	}
}
