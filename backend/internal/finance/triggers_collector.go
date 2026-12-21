package finance

import (
	"context"
	"database/sql"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/service"
	"math"
	"strings"
	"time"
)

// FinanceTriggerCollector executa a vigília financeira determinística periódica
// (limites, fatura iminente sem saldo, cobranças duplicadas < 10 min e reajuste de assinatura).
type FinanceTriggerCollector struct {
	finRepo   FinanceRepository
	proRepo   FinanceProRepository
	db        *sql.DB
	evaluator *SpendingLimitEvaluator
	attention *service.AttentionBudgetService
}

// SetProContext conecta o repositório Pro e o banco SQLite ao coletor de vigília financeira.
func (c *FinanceTriggerCollector) SetProContext(db *sql.DB, proRepo FinanceProRepository) {
	c.db = db
	c.proRepo = proRepo
}

// NewFinanceTriggerCollector instancia o coletor de vigília financeira.
func NewFinanceTriggerCollector(
	finRepo FinanceRepository,
	evaluator *SpendingLimitEvaluator,
	attention *service.AttentionBudgetService,
) *FinanceTriggerCollector {
	return &FinanceTriggerCollector{
		finRepo:   finRepo,
		evaluator: evaluator,
		attention: attention,
	}
}

// CollectAndNotify executa todas as heurísticas financeiras para o usuário sob governança do AttentionBudgetService.
func (c *FinanceTriggerCollector) CollectAndNotify(ctx context.Context, userID string, now time.Time) error {
	if now.IsZero() {
		now = time.Now().UTC()
	}

	if c.evaluator != nil {
		if _, err := c.evaluator.EvaluateUserLimits(ctx, userID, now); err != nil {
			return err
		}
	}

	summary, err := c.finRepo.GetFinancialSummary(ctx, userID, now)
	if err == nil && summary != nil {
		// 1. Fatura com saldo insuficiente
		if summary.OpenInvoicesTotal > 0 && summary.ConsolidatedBalance < summary.OpenInvoicesTotal {
			deficit := summary.OpenInvoicesTotal - summary.ConsolidatedBalance
			_, _ = c.attention.ShouldDeliver(ctx, service.AttentionCandidate{
				UserID:       userID,
				SourceWorker: "finance_trigger",
				Category:     "financas",
				Urgency:      "critical",
				DedupKey:     "finance_invoice_deficit:" + now.Format("2006-01-02"),
				Title:        "Fatura supera saldo em conta",
				Body:         fmt.Sprintf("Suas faturas abertas (R$ %.2f) superam seu saldo em R$ %.2f.", summary.OpenInvoicesTotal, deficit),
				Now:          now,
			})
		}

		// 2. Reajuste de assinatura
		for _, sub := range summary.Subscriptions {
			if sub.IsPriceIncreased {
				_, _ = c.attention.ShouldDeliver(ctx, service.AttentionCandidate{
					UserID:       userID,
					SourceWorker: "finance_trigger",
					Category:     "financas",
					Urgency:      "normal",
					DedupKey:     fmt.Sprintf("finance_sub_increase:%s:%s", strings.ToLower(sub.MerchantName), now.Format("2006-01")),
					Title:        fmt.Sprintf("Reajuste em %s", sub.MerchantName),
					Body:         fmt.Sprintf("Cobrança subiu de R$ %.2f para R$ %.2f.", sub.PreviousAmount, sub.Amount),
					Now:          now,
				})
			}
		}
	}

	// 3. Cobranças duplicadas (< 10 min, mesmo valor e descrição)
	txs, err := c.finRepo.ListTransactions(ctx, userID, 40, 0)
	if err == nil && len(txs) > 1 {
		for i := 0; i < len(txs); i++ {
			if txs[i].Amount >= 0 {
				continue
			}
			for j := i + 1; j < len(txs); j++ {
				if txs[j].Amount != txs[i].Amount {
					continue
				}
				if !strings.EqualFold(strings.TrimSpace(txs[i].Description), strings.TrimSpace(txs[j].Description)) {
					continue
				}
				diff := math.Abs(txs[i].OccurredAt.Sub(txs[j].OccurredAt).Minutes())
				if diff <= 10 {
					_, _ = c.attention.ShouldDeliver(ctx, service.AttentionCandidate{
						UserID:       userID,
						SourceWorker: "finance_trigger",
						Category:     "financas",
						Urgency:      "high",
						DedupKey:     fmt.Sprintf("finance_dup:%s:%.2f:%s", strings.ToLower(txs[i].Description), math.Abs(txs[i].Amount), txs[i].OccurredAt.Format("2006-01-02")),
						Title:        "Possível cobrança duplicada",
						Body:         fmt.Sprintf("2 cobranças de R$ %.2f em %s com %.0f min de diferença.", math.Abs(txs[i].Amount), txs[i].Description, diff),
						Now:          now,
					})
					break
				}
			}
		}
	}

	if c.db != nil || c.proRepo != nil {
		_ = RunPeriodicAutomations(ctx, c.db, c.proRepo, userID, now)
	}

	if c.proRepo != nil && c.attention != nil {
		c.collectProAlerts(ctx, userID, now)
	}

	return nil
}

func (c *FinanceTriggerCollector) collectProAlerts(ctx context.Context, userID string, now time.Time) {
	// 4. F9 + Calendário Financeiro: lembretes unificados (D-2 / D-0 / prefs.ReminderDaysBefore)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	if prefs, pErr := c.proRepo.GetCalendarSyncPrefs(ctx, userID); pErr == nil && prefs != nil && prefs.Enabled {
		daysList := prefs.ReminderDaysBefore
		if len(daysList) == 0 {
			daysList = []int{2, 0}
		}
		maxDay := 2
		dayAllowed := make(map[int]bool, len(daysList))
		for _, d := range daysList {
			if d >= 0 {
				dayAllowed[d] = true
				if d > maxDay {
					maxDay = d
				}
			}
		}
		if milestones, mErr := c.proRepo.BuildFinanceMilestones(ctx, userID, today, today.AddDate(0, 0, maxDay)); mErr == nil {
			for _, m := range milestones {
				if m.Status == "PAID" || m.Status == "DISMISSED" {
					continue
				}
				due, dErr := time.Parse("2006-01-02", m.Date)
				if dErr != nil {
					continue
				}
				days := int(due.Sub(today).Hours() / 24)
				isBill := m.Kind == "PAYABLE_BILL_DUE"
				if isBill {
					if days < 0 || days > 2 {
						continue
					}
				} else if !dayAllowed[days] {
					continue
				}
				when := "hoje"
				urgency := "high"
				if days == 1 {
					when = "amanhã"
					urgency = "normal"
				} else if days > 1 {
					when = fmt.Sprintf("em %d dias", days)
					urgency = "normal"
				}
				body := fmt.Sprintf("Data: %s.", m.Date)
				if !prefs.HideAmountsInCalendar && m.Amount > 0 {
					body = fmt.Sprintf("Valor de R$ %.2f (%s).", m.Amount, m.Date)
				}
				dedupKey := fmt.Sprintf("finance_milestone:%s:d%d", m.Key, days)
				if isBill {
					dedupKey = fmt.Sprintf("finance_bill_due:%s:%d", m.SourceEntityID, days)
				}
				_, _ = c.attention.ShouldDeliver(ctx, service.AttentionCandidate{
					UserID:       userID,
					SourceWorker: "finance_trigger",
					Category:     "financas",
					Urgency:      urgency,
					DedupKey:     dedupKey,
					Title:        fmt.Sprintf("%s vence %s", m.Title, when),
					Body:         body,
					Now:          now,
				})
			}
		}
	}

	// 5. F6: Auditoria de vazamentos silenciosos (tarifas, juros, IOF)
	if rep, err := c.proRepo.GetLeaksAudit(ctx, userID, 1); err == nil && rep != nil && rep.Total12M > 0 {
		_, _ = c.attention.ShouldDeliver(ctx, service.AttentionCandidate{
			UserID:       userID,
			SourceWorker: "finance_trigger",
			Category:     "financas",
			Urgency:      "normal",
			DedupKey:     fmt.Sprintf("finance_leak:%s:%.2f", now.Format("2006-01"), rep.Total12M),
			Title:        "Tarifa ou juro detectado",
			Body:         fmt.Sprintf("Você teve R$ %.2f em tarifas, juros ou IOF neste ciclo.", rep.Total12M),
			Now:          now,
		})
	}

	// 6. F11: Entrega programada do Raio-X Financeiro (dia 1º >= 09h ou domingo >= 19h)
	finSvc := &FinanceService{repo: c.finRepo, proRepo: c.proRepo, db: c.db}
	if now.Day() == 1 && now.Hour() >= 9 {
		if rx, err := finSvc.GetFinanceRaioX(ctx, userID, "monthly", now.AddDate(0, -1, 0).Format("2006-01"), now); err == nil && rx != nil {
			_, _ = c.attention.ShouldDeliver(ctx, service.AttentionCandidate{
				UserID:       userID,
				SourceWorker: "finance_trigger",
				Category:     "financas",
				Urgency:      "normal",
				DedupKey:     "finance_raiox_monthly:" + rx.RefMonth,
				Title:        "Raio-X Financeiro de " + rx.RefMonth,
				Body:         fmt.Sprintf("Poupança de %.1f%% · %d limite(s) cumprido(s). %s", rx.SavingsRatePct, rx.LimitsMet, rx.RecommendedAction),
				Now:          now,
			})
		}
	} else if now.Weekday() == time.Sunday && now.Hour() >= 19 {
		if rx, err := finSvc.GetFinanceRaioX(ctx, userID, "weekly", now.Format("2006-01"), now); err == nil && rx != nil {
			y, w := now.ISOWeek()
			_, _ = c.attention.ShouldDeliver(ctx, service.AttentionCandidate{
				UserID:       userID,
				SourceWorker: "finance_trigger",
				Category:     "financas",
				Urgency:      "low",
				DedupKey:     fmt.Sprintf("finance_raiox_weekly:%04d-W%02d", y, w),
				Title:        "Pulso Financeiro da Semana",
				Body:         fmt.Sprintf("Saldo líquido de R$ %.2f · %s", rx.NetSavings, rx.RecommendedAction),
				Now:          now,
			})
		}
	}
}
