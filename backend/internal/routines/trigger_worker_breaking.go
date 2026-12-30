package routines

import (
	"context"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/service"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// BreakingNewsCooldown define o intervalo mínimo entre alertas breaking consecutivos de um mesmo radar.
const BreakingNewsCooldown = 30 * time.Minute

// SetAttentionBudget injeta o controlador de orçamento de atenção para deduplicação cross-worker e silêncio por agenda.
func (w *RoutineWorker) SetAttentionBudget(ab *service.AttentionBudgetService) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.attentionBudget = ab
}

func (w *RoutineWorker) getAttentionBudget() *service.AttentionBudgetService {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.attentionBudget
}

func (w *RoutineWorker) shouldDeliverTriggerPush(ctx context.Context, t *domain.Trigger, title, body, urgency string, isCritical bool, now time.Time) bool {
	sourceWorker := "trigger_worker"
	category := string(t.Category)
	if t.Category == domain.CategoryFinance {
		sourceWorker = "finance_trigger"
		category = "financas"
	}
	if isCritical || strings.EqualFold(category, "critical_alarm") {
		category = "critical_alarm"
		urgency = "critical"
	} else if category == "" {
		category = "radar"
	}
	cand := service.AttentionCandidate{
		UserID:       t.UserID,
		SourceWorker: sourceWorker,
		Category:     category,
		Urgency:      urgency,
		Title:        title,
		Body:         body,
		Now:          now,
	}
	allowed, _ := w.getAttentionBudget().ShouldDeliver(ctx, cand)
	return allowed
}

// CheckBreakingTriggers vigia fatos urgentes/breaking fora do horário regular agendado (Ponto 5).
// Avalia disparadores ativos cuja checagem diária ainda não venceu; se houver novos fatos com
// urgência "breaking" ou "high", dispara alerta imediato sem esperar o próximo horário da grade.
func (w *RoutineWorker) CheckBreakingTriggers(now time.Time) (int, error) {
	if w.deltaFetcher == nil {
		return 0, nil
	}

	activeTriggers, err := w.triggerRepo.ListActive()
	if err != nil {
		return 0, fmt.Errorf("falha ao listar vigílias ativas para checagem breaking: %w", err)
	}

	breakingCount := 0

	for _, t := range activeTriggers {
		// Se a próxima checagem regular já está próxima (menos de 2 minutos) ou vencida,
		// deixa o fluxo regular do CheckAndEvaluateTriggers processar.
		if t.NextCheckAt == nil || t.NextCheckAt.Before(now.Add(2*time.Minute)) {
			continue
		}

		// Restringe breaking triggers apenas a monitores (ignora habit e agent_routine).
		if w.routines2Repo != nil {
			if rt, errR := w.routines2Repo.GetRoutine(context.Background(), t.UserID, t.ID); errR == nil && rt != nil {
				if rt.Archetype == "habit" || rt.Archetype == "agent_routine" {
					continue
				}
			}
		}

		// Checa cooldown para não disparar push em rajada se houver múltiplos fatos novos no mesmo evento
		lastNotified, errNotif := w.triggerRepo.GetLastNotifiedAt(t.ID)
		if errNotif == nil && PriceNotifyCooldownActive(lastNotified, now, BreakingNewsCooldown) {
			continue
		}

		fetchCtx, fetchCancel := context.WithTimeout(context.Background(), 12*time.Second)
		fresh, all, fetchErr := w.deltaFetcher(fetchCtx, &t)
		fetchCancel()

		if fetchErr != nil || len(fresh) == 0 {
			continue
		}

		// Novos fatos detectados fora do horário agendado: avalia se há urgência
		evalCtx, evalCancel := context.WithTimeout(context.Background(), 20*time.Second)
		summary, payload, evalErr := w.evaluator.Evaluate(evalCtx, &t)
		evalCancel()

		if evalErr != nil {
			continue
		}

		sig := parseEvalSignal(payload)

		// Se o evento for urgente/breaking, aciona o push imediato fora do horário regular
		if sig.urgent {
			logEntry := &domain.TriggerLog{
				ID:          uuid.New().String(),
				TriggerID:   t.ID,
				TriggeredAt: now.UTC(),
				Message:     summary,
				Payload:     payload,
				IsRead:      false,
			}
			if err := w.triggerRepo.CreateLog(logEntry); err != nil {
				log.Printf("[RoutineWorker] Erro ao gravar log breaking do disparador %s: %v", t.ID, err)
			}

			if w.notifSvc != nil && t.UserID != "" {
				pushTitle := fmt.Sprintf("🚨 URGENTE: %s", t.Title)
				if !w.shouldDeliverTriggerPush(context.Background(), &t, pushTitle, summary, "high", sig.critical, now) {
					_ = w.triggerRepo.SetSeenHashes(t.ID, all)
					continue
				}
				pushData := map[string]interface{}{
					"type":         "RADAR_TRIGGERED",
					"channelId":    "vito_radar",
					"triggerId":    t.ID,
					"logId":        logEntry.ID,
					"currentValue": summary,
					"urgency":      "breaking",
					"is_breaking":  true,
				}
				_, _ = w.notifSvc.SendPushToUser(t.UserID, pushTitle, summary, "urgent", pushData)
			}

			_ = w.triggerRepo.UpdateLastNotifiedAt(t.ID, now.UTC())
			_ = w.triggerRepo.SetSeenHashes(t.ID, all)
			breakingCount++
		} else {
			// Fato novo comum/rotineiro: marca hashes como vistos para não repetir na próxima checagem rápida,
			// deixando o resumo formal para o horário regular agendado pelo usuário.
			_ = w.triggerRepo.SetSeenHashes(t.ID, all)
		}
	}

	return breakingCount, nil
}
