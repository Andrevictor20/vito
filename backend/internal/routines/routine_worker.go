package routines

import (
	"context"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/worker"
	"github.com/andrevmp/vito/backend/internal/service"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// TriggerEvaluator define o contrato de avaliação e busca de inteligência para um disparador.
type TriggerEvaluator interface {
	Evaluate(ctx context.Context, trigger *domain.Trigger) (summary string, payload string, err error)
	TestEvaluate(ctx context.Context, trigger *domain.Trigger) (*domain.TriggerTestResult, error)
}

const (
	// TriggerNotifyCooldown limita pushes repetidos do mesmo radar condicional (anti-rajada).
	TriggerNotifyCooldown = 30 * time.Minute
	// ScheduledReminderCooldown evita disparo duplo no mesmo tick sem bloquear lembretes de 30m.
	ScheduledReminderCooldown = 2 * time.Minute
	// TriggerEvalTimeout comporta RoutineRunner (45s) + margem segura.
	TriggerEvalTimeout = 55 * time.Second
	// DeltaRetryBackoff agenda um retry curto quando a fonte de dados falha,
	// sem executar IA nem notificar.
	DeltaRetryBackoff = 15 * time.Minute
)

// PushDispatcher desacopla o envio de push do worker (testabilidade).
// PushDispatcher é alias para o contrato service.PushDispatcher.
type PushDispatcher = service.PushDispatcher

// RoutineWorker orquestra a vigília contínua, cumprimento de horários e despacho de relatórios.
type RoutineWorker struct {
	triggerRepo     domain.TriggerRepository
	notifSvc        PushDispatcher
	evaluator       TriggerEvaluator
	attentionBudget *service.AttentionBudgetService
	checkInterval   time.Duration
	loop            *worker.PeriodicLoop
	mu              sync.Mutex
	// deltaFetcher retorna os hashes dos fatos atuais; nil desliga o delta gate.
	// Na volta: (hashesNovos, todosHashes, erro).
	deltaFetcher func(ctx context.Context, t *domain.Trigger) (fresh []string, all []string, err error)
	// priceFetcher retorna o valor numérico atual da fonte (ex: bid AwesomeAPI);
	// nil desliga o fast-path determinístico de preço-alvo (Fase 1).
	// Na volta: (valor, exibição, ok, erro). ok=false cai no fluxo IA.
	priceFetcher func(ctx context.Context, t *domain.Trigger) (value float64, display string, ok bool, err error)
	// proactiveNotifier grava alertas disparados pela rotina na sua thread dedicada
	// para garantir continuidade entre push e conversa.
	proactiveNotifier   func(ctx context.Context, userID, triggerID, title, message string) error
	routines2Repo       *Routines2Repo
	calendarBusyChecker func(ctx context.Context, userID string, now time.Time) bool
	appChecker          AppConnectionChecker
}

// SetRoutines2Repo conecta o repositório unificado v2 (routines / routine_runs).
func (w *RoutineWorker) SetRoutines2Repo(repo *Routines2Repo) { w.routines2Repo = repo }

// SetCalendarBusyChecker conecta a checagem de conflito de agenda em tempo real.
func (w *RoutineWorker) SetCalendarBusyChecker(fn func(ctx context.Context, userID string, now time.Time) bool) {
	w.calendarBusyChecker = fn
}

// SetAppConnectionChecker conecta o verificador de toolkits OAuth para rotinas agent_routine.
func (w *RoutineWorker) SetAppConnectionChecker(fn AppConnectionChecker) { w.appChecker = fn }

// SetProactiveNotifier instala o callback que espelha alertas de rotina na thread dedicada.
func (w *RoutineWorker) SetProactiveNotifier(fn func(ctx context.Context, userID, triggerID, title, message string) error) {
	w.proactiveNotifier = fn
}

// SetEvaluator substitui o avaliador do RoutineWorker (ex.: pelo RoutineRunner ADK v2).
func (w *RoutineWorker) SetEvaluator(eval TriggerEvaluator) {
	if eval != nil {
		w.evaluator = eval
	}
}

// SetPriceFetcher instala o fast-path determinístico de preço-alvo (Fase 1).
func (w *RoutineWorker) SetPriceFetcher(fn func(ctx context.Context, t *domain.Trigger) (float64, string, bool, error)) {
	w.priceFetcher = fn
}

// SetDeltaFetcher instala o portão de deduplicação pré-IA (§9.3).
func (w *RoutineWorker) SetDeltaFetcher(fn func(ctx context.Context, t *domain.Trigger) (fresh []string, all []string, err error)) {
	w.deltaFetcher = fn
}

// NewRoutineWorker instancia o worker de avaliação autônoma de disparadores.
func NewRoutineWorker(
	triggerRepo domain.TriggerRepository,
	notifSvc PushDispatcher,
	evaluator TriggerEvaluator,
	checkInterval ...time.Duration,
) *RoutineWorker {
	interval := 1 * time.Minute
	if len(checkInterval) > 0 && checkInterval[0] > 0 {
		interval = checkInterval[0]
	}
	if evaluator == nil {
		evaluator = &DefaultTriggerEvaluator{}
	}
	return &RoutineWorker{
		triggerRepo:   triggerRepo,
		notifSvc:      notifSvc,
		evaluator:     evaluator,
		checkInterval: interval,
		loop:          worker.NewPeriodicLoop(interval, false),
	}
}

// Start inicia a goroutine de vigília periódica.
func (w *RoutineWorker) Start() {
	if !w.loop.Start(func() {
		tickTime := time.Now()
		evaluated, err := w.CheckAndEvaluateTriggers(tickTime)
		if err != nil {
			log.Printf("⚠️ [RoutineWorker] Erro ao avaliar disparadores: %v", err)
		} else if evaluated > 0 {
			log.Printf("✨ [RoutineWorker] %d disparador(es) avaliado(s) com sucesso.", evaluated)
		}

		// Vigília contínua de notícias breaking / urgentes fora do horário habitual (Ponto 5)
		if breakingCount, errB := w.CheckBreakingTriggers(tickTime); errB == nil && breakingCount > 0 {
			log.Printf("🚨 [RoutineWorker] %d alerta(s) breaking disparado(s) com sucesso.", breakingCount)
		}
	}) {
		return
	}
	log.Printf("🔭 [RoutineWorker] Vigília autônoma iniciada (intervalo: %v)...", w.checkInterval)
}

// Stop encerra graciosamente o worker de vigília.
func (w *RoutineWorker) Stop() {
	if !w.loop.IsRunning() {
		return
	}
	log.Println("🛑 [RoutineWorker] Finalizando goroutine de vigília...")
	w.loop.Stop()
	log.Println("✅ [RoutineWorker] Vigília autônoma encerrada.")
}

// checkPriceFastPath avalia price_above/price_below de forma determinística
// contra o valor numérico da fonte (Fase 1). Retorna (handled, notified):
// handled=true dispensa o fluxo IA; notified=true conta como avaliado.
// Sem número no alvo ou na fonte, devolve handled=false (cai na IA).
func (w *RoutineWorker) checkPriceFastPath(ctx context.Context, now time.Time, t *domain.Trigger, loc *time.Location) (bool, bool) {
	if w.priceFetcher == nil {
		return false, false
	}
	if t.ConditionType != domain.ConditionPriceAbove && t.ConditionType != domain.ConditionPriceBelow {
		return false, false
	}
	target, ok := ParseMoneyValue(t.TargetValue)
	if !ok {
		return false, false
	}
	current, display, ok, err := w.priceFetcher(ctx, t)
	if err != nil || !ok {
		return false, false
	}
	nextCheck := CalculateNextCheck(t.ScheduledTime, t.Frequency, now, loc)
	advanceSilent := func() {
		_ = w.triggerRepo.UpdateRunResult(t.ID, t.CurrentValue, t.Status, "skipped", now.UTC(), &nextCheck)
	}
	if !PriceConditionMet(t.ConditionType, target, current) {
		advanceSilent()
		return true, false
	}
	last, err := w.triggerRepo.GetLastNotifiedAt(t.ID)
	if err != nil {
		log.Printf("[RoutineWorker] Aviso ao ler cooldown do disparador %s: %v", t.ID, err)
	}
	if PriceNotifyCooldownActive(last, now, PriceNotifyCooldown) {
		advanceSilent()
		return true, false
	}
	direction := "atingiu ou ficou abaixo de"
	if t.ConditionType == domain.ConditionPriceAbove {
		direction = "atingiu ou superou"
	}
	summary := fmt.Sprintf("Preço atingido: %s %s o alvo %s.", display, direction, t.TargetValue)
	logEntry := &domain.TriggerLog{
		ID:          uuid.New().String(),
		TriggerID:   t.ID,
		TriggeredAt: now.UTC(),
		Message:     summary,
		Payload:     fmt.Sprintf(`{"status":"price_hit","condition_met":true,"confidence":100,"target":"%s","current":"%s"}`, t.TargetValue, display),
		IsRead:      false,
	}
	if err := w.triggerRepo.CreateLog(logEntry); err != nil {
		log.Printf("[RoutineWorker] Erro ao gravar log de preço do disparador %s: %v", t.ID, err)
	}
	_ = w.triggerRepo.UpdateFingerprintsAndMetric(t.ID, t.SeenFingerprintsJSON, &current)
	notified := true
	if w.notifSvc != nil && t.UserID != "" {
		pushTitle := fmt.Sprintf("Preço atingido: %s", t.Title)
		if w.shouldDeliverTriggerPush(ctx, t, pushTitle, summary, "high", false, now) {
			pushData := map[string]interface{}{
				"type":         "RADAR_TRIGGERED",
				"triggerId":    t.ID,
				"logId":        logEntry.ID,
				"currentValue": summary,
				"urgency":      "price_target",
			}
			_, _ = w.notifSvc.SendPushToUser(t.UserID, pushTitle, summary, "urgent", pushData)
			_ = w.triggerRepo.UpdateLastNotifiedAt(t.ID, now.UTC())
			if w.proactiveNotifier != nil {
				_ = w.proactiveNotifier(ctx, t.UserID, t.ID, pushTitle, summary)
			}
		} else {
			notified = false
		}
	} else {
		_ = w.triggerRepo.UpdateLastNotifiedAt(t.ID, now.UTC())
		if w.proactiveNotifier != nil && t.UserID != "" {
			_ = w.proactiveNotifier(ctx, t.UserID, t.ID, fmt.Sprintf("Preço atingido: %s", t.Title), summary)
		}
	}
	_ = w.triggerRepo.UpdateRunResult(t.ID, summary, t.Status, "success", now.UTC(), &nextCheck)
	return true, notified
}

// CheckAndEvaluateTriggers busca disparadores com horário de vigília vencido e gera relatórios.
func (w *RoutineWorker) CheckAndEvaluateTriggers(now time.Time) (int, error) {
	dueTriggers, err := w.triggerRepo.ListDueTriggers(now)
	if err != nil {
		return 0, fmt.Errorf("falha ao listar disparadores elegíveis: %w", err)
	}

	evaluatedCount := 0
	loc := time.FixedZone("BRT", -3*3600)
	seen := make(map[string]bool, len(dueTriggers))

	for _, t := range dueTriggers {
		seen[t.ID] = true
		ctx, cancel := context.WithTimeout(context.Background(), TriggerEvalTimeout)

		rt := w.loadOrSeedRoutine2(ctx, t.UserID, t.ID)
		if rt != nil {
			busy := w.calendarBusyChecker != nil && w.calendarBusyChecker(ctx, t.UserID, now)
			if rt.Archetype == "habit" {
				nextRun, outcome, _ := ExecuteHabitRoutine(ctx, w.routines2Repo, w.triggerRepo, w.notifSvc, *rt, now, busy)
				_ = w.triggerRepo.UpdateRunResult(t.ID, t.CurrentValue, t.Status, outcome, now.UTC(), &nextRun)
				cancel()
				if outcome == "habit_prompted" {
					evaluatedCount++
				}
				continue
			}
			runsToday, _ := w.routines2Repo.CountRunsToday(ctx, rt.ID, now)
			if dec := EvaluateExecutionPolicy(*rt, now.In(loc), runsToday, busy); !dec.Allowed {
				nextRun := CalculateUnifiedNextRun(*rt, now, loc)
				if dec.Outcome == "deferred_busy" {
					nextRun = now.Add(15 * time.Minute).UTC()
				}
				_, _ = w.routines2Repo.RecordRun(ctx, RoutineRun{RoutineID: rt.ID, Outcome: dec.Outcome, Summary: dec.Reason, Status: "skipped", RanAt: now.UTC().Format(time.RFC3339)})
				rt.NextRunAt = nextRun.Format(time.RFC3339)
				_, _ = w.routines2Repo.UpsertRoutine(ctx, *rt)
				_ = w.triggerRepo.UpdateRunResult(t.ID, t.CurrentValue, t.Status, dec.Outcome, now.UTC(), &nextRun)
				cancel()
				continue
			}
			if rt.Archetype == "agent_routine" {
				if missing := w.missingBoundToolkits(ctx, t.UserID, rt); len(missing) > 0 {
					nextRun := CalculateUnifiedNextRun(*rt, now, loc)
					msg := "Conexão necessária: " + strings.Join(missing, ", ")
					_, _ = w.routines2Repo.RecordRun(ctx, RoutineRun{RoutineID: rt.ID, Outcome: "needs_auth", Summary: msg, Status: "skipped", RanAt: now.UTC().Format(time.RFC3339)})
					rt.NextRunAt = nextRun.Format(time.RFC3339)
					_, _ = w.routines2Repo.UpsertRoutine(ctx, *rt)
					_ = w.triggerRepo.UpdateRunResult(t.ID, t.CurrentValue, t.Status, "needs_auth", now.UTC(), &nextRun)
					cancel()
					continue
				}
			}
		}

		// Fast-path determinístico de preço-alvo (Fase 1): sem custo de IA.
		if handled, notified := w.checkPriceFastPath(ctx, now, &t, loc); handled {
			cancel()
			if notified {
				evaluatedCount++
			}
			continue
		}
		// Portão de deduplicação pré-IA: apenas para monitores (web/RSS).
		// agent_routine, habit e lembretes agendados NUNCA passam por deltaFetcher web.
		skipDelta := isScheduledReminderOrBrief(&t) || (rt != nil && rt.Archetype == "agent_routine")
		if w.deltaFetcher != nil && !skipDelta {
			fetchCtx, fetchCancel := context.WithTimeout(context.Background(), 15*time.Second)
			fresh, all, fetchErr := w.deltaFetcher(fetchCtx, &t)
			fetchCancel()
			if fetchErr != nil {
				log.Printf("[RoutineWorker] Fonte indisponível para %s (%q): %v — retry em %v", t.ID, t.Title, fetchErr, DeltaRetryBackoff)
				_ = w.triggerRepo.UpdateLastError(t.ID, "Fonte temporariamente indisponível")
				retry := now.Add(DeltaRetryBackoff).UTC()
				if rt != nil {
					_, _ = w.routines2Repo.RecordRun(ctx, RoutineRun{RoutineID: rt.ID, Outcome: "stale_data", Summary: "Fonte temporariamente indisponível", Status: "skipped", RanAt: now.UTC().Format(time.RFC3339)})
					rt.NextRunAt = retry.Format(time.RFC3339)
					_, _ = w.routines2Repo.UpsertRoutine(ctx, *rt)
				}
				_ = w.triggerRepo.UpdateRunResult(t.ID, t.CurrentValue, t.Status, "skipped", now.UTC(), &retry)
				cancel()
				continue
			}
			if len(fresh) == 0 {
				nextCheck := CalculateNextCheck(t.ScheduledTime, t.Frequency, now, loc)
				_ = w.triggerRepo.UpdateRunResult(t.ID, t.CurrentValue, t.Status, "skipped", now.UTC(), &nextCheck)
				cancel()
				continue
			}
			_ = w.triggerRepo.SetSeenHashes(t.ID, all)
		}
		summary, payload, evalErr := w.evaluator.Evaluate(ctx, &t)
		cancel()

		runStatus := "success"
		if evalErr != nil {
			log.Printf("[RoutineWorker] Erro ao avaliar disparador %s ('%s'): %v", t.ID, t.Title, evalErr)
			summary = fmt.Sprintf("Aviso: Não foi possível obter novas notícias para '%s' no momento devido a uma oscilação na busca.", t.Title)
			payload = fmt.Sprintf(`{"status":"failed","query":"%s","data":"Oscilação temporária ao coletar notícias da web.","checked_at":"%s"}`, t.Query, time.Now().UTC().Format(time.RFC3339))
			runStatus = "failed"
			// Persiste o erro para visibilidade honesta no app (bug §8.7/11).
			_ = w.triggerRepo.UpdateLastError(t.ID, evalErr.Error())
		} else {
			_ = w.triggerRepo.UpdateLastError(t.ID, "")
		}

		// Portão anti-spam (Fase 0): condição falsa ou confiança baixa não
		// geram push para radares condicionais — mas avançam next_check_at e atualizam last_checked_at.
		// Lembretes e rotinas agendadas sempre notificam no horário.
		sig := parseEvalSignal(payload)
		if evalErr == nil && !isScheduledReminderOrBrief(&t) && !sig.allowsNotify() {
			nextCheck := CalculateNextCheck(t.ScheduledTime, t.Frequency, now, loc)
			_ = w.triggerRepo.UpdateRunResult(t.ID, t.CurrentValue, t.Status, "no_change", now.UTC(), &nextCheck)
			continue
		}

		// 1. Grava relatório em trigger_logs
		logEntry := &domain.TriggerLog{
			ID:          uuid.New().String(),
			TriggerID:   t.ID,
			TriggeredAt: now.UTC(),
			Message:     summary,
			Payload:     payload,
			IsRead:      false,
		}
		if err := w.triggerRepo.CreateLog(logEntry); err != nil {
			log.Printf("[RoutineWorker] Erro ao gravar log do disparador %s: %v", t.ID, err)
		}

		// 2. Despacha notificação push se serviço disponível.
		// Falhas de avaliação geram log + badge, mas nunca push (anti-spam).
		// Urgência alta (Fase 2) usa o canal urgente com som.
		if evalErr == nil && w.notifSvc != nil && t.UserID != "" {
			pushTitle := fmt.Sprintf("Rotina: %s", t.Title)
			urgency := "normal"
			priority := "default"
			if sig.urgent {
				urgency = "high"
				priority = "urgent"
			}
			last, errLast := w.triggerRepo.GetLastNotifiedAt(t.ID)
			if errLast != nil {
				log.Printf("[RoutineWorker] Aviso ao ler cooldown do disparador %s: %v", t.ID, errLast)
			}
			// Cooldown por radar: crítico/urgente sempre fura; lembretes/resumos agendados
			// usam cooldown curto (2m) para nunca bloquear lembretes recorrentes de 30m.
			effectiveCooldown := TriggerNotifyCooldown
			if isScheduledReminderOrBrief(&t) {
				effectiveCooldown = ScheduledReminderCooldown
			}
			cooldown := !sig.urgent && PriceNotifyCooldownActive(last, now, effectiveCooldown)
			if !cooldown && w.shouldDeliverTriggerPush(context.Background(), &t, pushTitle, summary, urgency, sig.critical, now) {
				pushData := map[string]interface{}{
					"type":         "RADAR_TRIGGERED",
					"channelId":    "vito_radar",
					"triggerId":    t.ID,
					"logId":        logEntry.ID,
					"currentValue": summary,
				}
				if _, pushErr := w.notifSvc.SendPushToUser(t.UserID, pushTitle, summary, priority, pushData); pushErr != nil {
					log.Printf("[RoutineWorker] Erro ao enviar push do disparador %s: %v", t.ID, pushErr)
					runStatus = "push_error"
				} else {
					runStatus = "push_sent"
				}
				_ = w.triggerRepo.UpdateLastNotifiedAt(t.ID, now.UTC())
				if w.proactiveNotifier != nil {
					_ = w.proactiveNotifier(context.Background(), t.UserID, t.ID, pushTitle, summary)
				}
			} else if cooldown {
				runStatus = "suppressed_cooldown"
			} else {
				runStatus = "suppressed_gatekeeper"
			}
		} else if evalErr == nil && w.proactiveNotifier != nil && t.UserID != "" {
			_ = w.proactiveNotifier(context.Background(), t.UserID, t.ID, fmt.Sprintf("Rotina: %s", t.Title), summary)
		}

		// 3. Calcula o próximo horário com base no scheduled_time e fuso
		nextCheck := CalculateNextCheck(t.ScheduledTime, t.Frequency, now, loc)

		// 4. Atualiza o status e próxima checagem do disparador
		if err := w.triggerRepo.UpdateRunResult(t.ID, summary, t.Status, runStatus, now.UTC(), &nextCheck); err != nil {
			log.Printf("[RoutineWorker] Erro ao atualizar próxima checagem do disparador %s: %v", t.ID, err)
		}
		if rt != nil {
			outcome := "no_change"
			if evalErr != nil {
				outcome = "failed"
			} else if runStatus == "push_sent" || runStatus == "success" {
				outcome = "notified"
			}
			_, _ = w.routines2Repo.RecordRun(context.Background(), RoutineRun{
				RoutineID: rt.ID,
				Outcome:   outcome,
				Summary:   summary,
				Status:    runStatus,
				RanAt:     now.UTC().Format(time.RFC3339),
			})
			rt.NextRunAt = nextCheck.Format(time.RFC3339)
			_, _ = w.routines2Repo.UpsertRoutine(context.Background(), *rt)
		}

		// 5. Persiste fingerprints e métrica atualizada se houve disparo positivo
		if evalErr == nil && sig.allowsNotify() {
			_ = w.triggerRepo.UpdateFingerprintsAndMetric(t.ID, t.SeenFingerprintsJSON, t.LastMetricValue)
		}

		evaluatedCount++
	}

	evaluatedCount += w.evaluateDueRoutines2(now, seen)
	return evaluatedCount, nil
}
