package bootstrap

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/calendar"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/finance"
	bots "github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/tasks"
	"github.com/andrevmp/vito/backend/internal/whatsapp"
)

// CognitiveRuntimeConfig agrupa dependências de Onda 2 e Onda 3 conectadas após o setup do agente.
type CognitiveRuntimeConfig struct {
	DB                     *sql.DB
	EventRepo              domain.EventRepository
	NotifSvc               bots.PushDispatcher
	PendingSvc             *tasks.PendingService
	ReminderWorker         *calendar.ReminderWorker
	TodoReminderWorker     *tasks.TodoReminderWorker
	PendingNudgeWorker     *tasks.PendingNudgeWorker
	ExecutiveSummaryWorker *service.ExecutiveSummaryWorker
	TriggerWorker          *bots.TriggerWorker
	MorningBriefingWorker  *service.MorningBriefingWorker
	BehavioralWorker       *service.BehavioralWorker
	AgentSys               *AgentSubsystem
	FinanceRepo            finance.FinanceRepository
	FinanceSvc             *finance.FinanceService
	SpendingLimitEval      *finance.SpendingLimitEvaluator
	WhatsAppSvc            *whatsapp.WhatsAppService
}

type financePushNotifierAdapter struct {
	notif bots.PushDispatcher
}

func (a financePushNotifierAdapter) SendFinanceAlert(ctx context.Context, userID, title, body, deepLink string) error {
	if a.notif == nil {
		return nil
	}
	_, err := a.notif.SendPushToUser(userID, title, body, "normal", map[string]interface{}{
		"type":      "finance_alert",
		"deep_link": deepLink,
	})
	return err
}

type financeWASelfNotifierAdapter struct {
	wa *whatsapp.WhatsAppService
}

func (a financeWASelfNotifierAdapter) SendSelfFinanceAlert(ctx context.Context, userID, message string) error {
	if a.wa == nil || strings.TrimSpace(message) == "" {
		return nil
	}
	integ, err := a.wa.GetStatus(ctx, userID)
	if err != nil || integ == nil || integ.Status != domain.WhatsAppStatusConnected {
		return nil
	}
	digits := domain.PhoneDigits(integ.Phone)
	if digits == "" {
		return nil
	}
	return a.wa.SendWhatsAppMessage(ctx, userID, digits+"@s.whatsapp.net", message)
}

// CognitiveRuntimeResult expõe referências construídas para testes e inspeção.
type CognitiveRuntimeResult struct {
	BudgetSvc      *service.AttentionBudgetService
	WorkflowRunner *adkengine.CrossDomainBriefingWorkflowRunner
}

// wireCognitiveRuntime conecta EntityLinkRepository em PendingService, AttentionBudgetService nos workers
// proativos e o workflow ADK (ParallelAgent + SequentialAgent) no MorningBriefingWorker.
func wireCognitiveRuntime(c CognitiveRuntimeConfig) CognitiveRuntimeResult {
	var res CognitiveRuntimeResult

	if c.PendingSvc != nil && c.AgentSys != nil && c.AgentSys.EntityLinkRepo != nil {
		c.PendingSvc.SetEntityLinkRepository(c.AgentSys.EntityLinkRepo)
	}

	if c.DB != nil && c.EventRepo != nil {
		budgetSvc := service.NewAttentionBudgetService(c.DB, c.EventRepo)
		if c.AgentSys != nil && c.AgentSys.MiniLaya != nil && c.AgentSys.MiniLaya.Ready() {
			mly := c.AgentSys.MiniLaya
			budgetSvc.SetUrgencyScorer(func(text, channel string) (float32, float32) {
				return mly.Score("urgency", text, minilaya.MetaFeatures{Channel: channel})
			})
		}
		res.BudgetSvc = budgetSvc
		if c.ReminderWorker != nil {
			c.ReminderWorker.SetAttentionBudget(budgetSvc)
		}
		if c.TodoReminderWorker != nil {
			c.TodoReminderWorker.SetAttentionBudget(budgetSvc)
		}
		if c.PendingNudgeWorker != nil {
			c.PendingNudgeWorker.SetAttentionBudget(budgetSvc)
		}
		proactiveIntel := service.NewProactiveIntelService(c.DB)
		correlator := service.NewCrossChannelCorrelator()
		if c.ExecutiveSummaryWorker != nil {
			c.ExecutiveSummaryWorker.SetAttentionBudget(budgetSvc)
			c.ExecutiveSummaryWorker.SetProactiveIntel(proactiveIntel)
			c.ExecutiveSummaryWorker.SetCorrelator(correlator)
		}
		if c.TriggerWorker != nil {
			c.TriggerWorker.SetAttentionBudget(budgetSvc)
		}
		if c.MorningBriefingWorker != nil {
			c.MorningBriefingWorker.SetAttentionBudget(budgetSvc)
			c.MorningBriefingWorker.SetProactiveIntel(proactiveIntel)
		}
		if c.BehavioralWorker != nil {
			c.BehavioralWorker.SetAttentionBudget(budgetSvc)
		}
		if c.SpendingLimitEval != nil {
			c.SpendingLimitEval.SetAttentionBudget(budgetSvc)
			var pushN finance.FinancePushNotifier
			if c.NotifSvc != nil {
				pushN = financePushNotifierAdapter{notif: c.NotifSvc}
			}
			var waN finance.FinanceWhatsAppSelfNotifier
			if c.WhatsAppSvc != nil {
				waN = financeWASelfNotifierAdapter{wa: c.WhatsAppSvc}
			}
			c.SpendingLimitEval.SetNotifiers(pushN, waN)
		}
		if c.FinanceSvc != nil && c.FinanceRepo != nil {
			collector := finance.NewFinanceTriggerCollector(c.FinanceRepo, c.SpendingLimitEval, budgetSvc)
			collector.SetProContext(c.DB, finance.NewFinanceProRepository(c.DB))
			c.FinanceSvc.SetOnSyncComplete(func(ctx context.Context, userID string) {
				now := time.Now().UTC()
				if _, err := finance.ReconcileUserWindow(ctx, c.DB, userID, finance.ReconcileOptions{
					WindowDays: 90,
					Now:        now,
				}); err != nil {
					log.Printf("⚠️ [FinanceReconciler] erro ao reconciliar %s: %v", userID, err)
				} else {
					_ = finance.SyncRecurringBills(ctx, c.DB, userID, now)
					if signals, err := finance.AnalyzeProactiveSignals(ctx, c.DB, userID, now); err == nil && c.NotifSvc != nil {
					for _, sig := range signals {
						cand := service.AttentionCandidate{
							UserID:       userID,
							SourceWorker: "finance_proactive_analyzer",
							Category:     "finance",
							Urgency:      sig.Severity,
							DedupKey:     sig.Fingerprint,
							Title:        sig.Title,
							Body:         sig.Detail,
							Now:          now,
						}
						if allowed, _ := budgetSvc.ShouldDeliver(ctx, cand); allowed {
							_, _ = c.NotifSvc.SendPushToUser(userID, cand.Title, cand.Body, sig.Severity, map[string]interface{}{
								"type": sig.Kind,
							})
						}
					}
					}
				}
				_ = collector.CollectAndNotify(ctx, userID, now)
				if alerts, err := proactiveIntel.DetectFinancialAnomalies(ctx, userID, now); err == nil && len(alerts) > 0 && c.NotifSvc != nil {
					top := alerts[0]
					body := fmt.Sprintf("%s (%.0f%% acima da média recente).", top.Title, top.DeltaPct)
					cand := service.AttentionCandidate{
						UserID:       userID,
						SourceWorker: "proactive_intel_finance",
						Category:     "finance",
						Urgency:      "normal",
						DedupKey:     fmt.Sprintf("anomaly:%s:%s:%s", userID, top.Kind, now.Format("2006-01-02")),
						Title:        "Alerta Financeiro Proativo",
						Body:         body,
						Now:          now,
					}
					if allowed, _ := budgetSvc.ShouldDeliver(ctx, cand); allowed {
						_, _ = c.NotifSvc.SendPushToUser(userID, cand.Title, cand.Body, "normal", map[string]interface{}{
							"type": "finance_anomaly",
						})
					}
				}
			})
		}
	}

	if c.BehavioralWorker != nil && c.NotifSvc != nil {
		c.BehavioralWorker.SetNotificationService(c.NotifSvc)
	}

	if c.MorningBriefingWorker != nil && c.AgentSys != nil && c.AgentSys.ADKFacade != nil && c.AgentSys.ADKFacade.RoutedLLM() != nil {
		bridge := c.AgentSys.ADKFacade.ToolsetBridge()
		if bridge == nil {
			bridge = adkengine.NewToolsetBridge(c.AgentSys.ToolsetRegistry)
		}
		wfRunner, err := adkengine.NewCrossDomainBriefingWorkflowRunner(c.AgentSys.ADKFacade.RoutedLLM(), bridge)
		if err != nil {
			log.Printf("⚠️ [Google ADK v2] Falha ao inicializar CrossDomainBriefingWorkflowRunner: %v", err)
		} else if wfRunner != nil {
			c.MorningBriefingWorker.SetBriefingWorkflowRunner(wfRunner)
			res.WorkflowRunner = wfRunner
		}
	}

	return res
}
