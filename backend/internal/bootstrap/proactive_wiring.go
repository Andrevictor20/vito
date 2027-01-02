package bootstrap

import (
	"context"
	"database/sql"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/ai/sandbox"
	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/proactive"
	"github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/whatsapp"
)

// ProactiveRuntimeConfig reúne as dependências necessárias para ativar a camada proativa (Plano 03).
type ProactiveRuntimeConfig struct {
	DB             *sql.DB
	EventRepo      domain.EventRepository
	BudgetSvc      *service.AttentionBudgetService
	NotifSvc       *service.NotificationService
	WARepo         domain.WhatsAppRepository
	HasTelegram    bool
	HasGmail             bool
	SandboxToolset       *sandbox.SandboxToolset
	TriggerWorker        *routines.RoutineWorker
	BotRunner            *routines.RoutineRunner
	RoutineHandler       *routines.RoutineHandler
	ComposioHandler      *composio.Handler
	Senso                senso.DecisionEngine
}

// wireProactiveRuntime conecta Grafo Leve, EventBus, LoopCloser SSE, AttentionGatekeeper,
// Feed do Vito e Rotinas 2.0, retornando o registrador de rotas protegidas.
func wireProactiveRuntime(cfg ProactiveRuntimeConfig) func(chi.Router) {
	graphRepo := proactive.NewGraphRepo(cfg.DB)
	blockSSE := proactive.NewBlockEventBroadcaster()
	eventBus := proactive.NewEventBus()
	loopCloser := proactive.NewLoopCloser(graphRepo, blockSSE.Emit)
	eventBus.Subscribe(loopCloser.HandleEvent)

	feedSvc := proactive.NewFeedService(cfg.DB)
	gatekeeper := proactive.NewAttentionGatekeeper(60 * time.Second)
	gatekeeper.SetFlushCallback(func(uid string, batch []proactive.CandidateAlert, digest string) {
		if cfg.NotifSvc != nil && digest != "" {
			_, _ = cfg.NotifSvc.SendPushToUser(uid, "Resumo do Vito", digest, "high", map[string]interface{}{"route": "feed"})
		}
	})
	if cfg.DB != nil {
		discoveryWorker := proactive.NewProactiveDiscoveryWorker(cfg.DB, feedSvc, gatekeeper, cfg.Senso)
		discoveryWorker.Start()
	}

	if cfg.BudgetSvc != nil {
		cfg.BudgetSvc.SetGatekeeperFunc(func(cand service.AttentionCandidate) (string, int, bool, bool) {
			now := cand.Now
			if now.IsZero() {
				now = time.Now().UTC()
			}
			kind := proactive.KindInformative
			switch cand.Urgency {
			case "critical":
				kind = proactive.KindRoutineCritical
			case "high":
				kind = proactive.KindApprovalDue
			case "normal":
				kind = proactive.KindReplyNeeded
			}
			inMeeting := false
			if cfg.EventRepo != nil && cand.UserID != "" {
				if evs, err := cfg.EventRepo.ListByUser(cand.UserID, now.Add(-1*time.Hour), now.Add(1*time.Hour)); err == nil {
					for _, ev := range evs {
						if !now.Before(ev.StartAt.UTC()) && now.Before(ev.EndAt.UTC()) {
							inMeeting = true
							break
						}
					}
				}
			}
			hr := now.In(time.FixedZone("BRT", -3*3600)).Hour()
			inQuiet := hr >= 22 || hr < 7
			var prefWeight float64
			var prefMuted bool
			if p, err := feedSvc.GetPreference(context.Background(), cand.UserID, cand.Category); err == nil && p != nil {
				prefWeight = p.Weight
				prefMuted = p.Muted
			}
			d := gatekeeper.Evaluate(proactive.CandidateAlert{
				UserID:            cand.UserID,
				Kind:              kind,
				Topic:             cand.Category,
				Title:             cand.Title,
				Body:              cand.Body,
				InMeetingNow:      inMeeting,
				InQuietHours:      inQuiet,
				PrefWeight:        prefWeight,
				PrefMuted:         prefMuted,
				CriticalAlarmFlag: cand.Category == "critical_alarm" || cand.Urgency == "critical",
				Now:               now,
			})
			if d.Route == proactive.RouteFeed && cand.UserID != "" {
				_, _ = feedSvc.CreateItem(context.Background(), proactive.FeedItem{
					UserID:       cand.UserID,
					Kind:         proactive.FeedKindRadar,
					Topic:        cand.Category,
					Title:        cand.Title,
					BodyMarkdown: cand.Body,
					Score:        d.Score,
					Provenance:   map[string]any{"source": cand.SourceWorker, "reason": d.Reason},
				})
			}
			return d.Route, d.Score, d.OverrideQuiet, d.CriticalAlarm
		})
	}

	whatsapp.SetOutboundEventHook(func(evtCtx context.Context, instanceName, remoteJID, messageID, text string) {
		uid := instanceName
		if cfg.WARepo != nil {
			if integ, err := cfg.WARepo.GetByInstanceName(evtCtx, instanceName); err == nil && integ != nil && integ.UserID != "" {
				uid = integ.UserID
			}
		}
		_ = eventBus.Publish(evtCtx, proactive.InboundEvent{
			ID:          messageID,
			UserID:      uid,
			Toolkit:     "whatsapp",
			Direction:   proactive.DirectionOutbound,
			ExternalRef: remoteJID,
			Fingerprint: proactive.WhatsAppReplyFingerprint(remoteJID),
			Text:        text,
		})
	})

	routines2Repo := routines.NewRoutines2Repo(cfg.DB)
	calendarBusyFn := func(_ context.Context, uid string, now time.Time) bool {
		if cfg.EventRepo == nil || uid == "" {
			return false
		}
		evs, err := cfg.EventRepo.ListByUser(uid, now.Add(-1*time.Hour), now.Add(1*time.Hour))
		if err != nil {
			return false
		}
		for _, ev := range evs {
			if !now.Before(ev.StartAt.UTC()) && now.Before(ev.EndAt.UTC()) {
				return true
			}
		}
		return false
	}
	eventDispatcher := routines.NewRoutineEventDispatcher(routines2Repo, cfg.BotRunner, calendarBusyFn)
	eventBus.Subscribe(func(evtCtx context.Context, ev proactive.InboundEvent) error {
		src := ev.Toolkit
		if src == "" {
			return nil
		}
		go func(e proactive.InboundEvent) {
			dispatchCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			defer cancel()
			_, _ = eventDispatcher.Dispatch(dispatchCtx, routines.RoutineEventInput{
				UserID:      e.UserID,
				EventSource: src,
				EventType:   e.Fingerprint,
				ExternalRef: e.ExternalRef,
				Text:        e.Text,
				Metadata:    map[string]any{"toolkit": e.Toolkit, "direction": string(e.Direction)},
				OccurredAt:  time.Now().UTC(),
			})
		}(ev)
		return nil
	})
	if cfg.ComposioHandler != nil {
		cfg.ComposioHandler.SetOnTrigger(func(evtCtx context.Context, evt composio.TriggerWebhookEvent) {
			uid, _ := evt.Data["user_id"].(string)
			if uid == "" {
				uid, _ = evt.Metadata["user_id"].(string)
			}
			slug, _ := evt.Metadata["trigger_slug"].(string)
			if slug == "" {
				slug = evt.Type
			}
			_ = eventBus.Publish(evtCtx, proactive.InboundEvent{
				UserID:      uid,
				Toolkit:     "composio",
				Direction:   proactive.DirectionInbound,
				ExternalRef: slug,
				Fingerprint: slug,
				Text:        evt.Type,
			})
		})
	}
	feedSvc.SetRoutinePromoter(func(pCtx context.Context, uid string, item proactive.FeedItem) (string, error) {
		rt, err := routines2Repo.UpsertRoutine(pCtx, routines.Routine2{
			UserID:          uid,
			Title:           item.Title,
			Category:        item.Topic,
			Enabled:         true,
			GoalText:        item.BodyMarkdown,
			ScheduleLabel:   "08:30",
			DeliveryChannel: "feed",
			OnlyOnChange:    true,
		})
		if err != nil {
			return "", err
		}
		return rt.ID, nil
	})

	userIDExtractor := func(r *http.Request) string {
		uid, _ := middleware.UserIDFromContext(r.Context())
		return uid
	}
	feedHandler := proactive.NewFeedHandler(feedSvc, userIDExtractor)
	routines2Handler := routines.NewRoutines2Handler(routines2Repo, userIDExtractor)
	connectedResolver := func(ctx context.Context, uid string) map[string]bool {
		connected := map[string]bool{
			"app":       true,
			"calendar":  true,
			"reminders": true,
			"vito":      true,
			"web":       true,
			"fin":       true,
			"utilities": true,
		}
		if strings.TrimSpace(os.Getenv("GOOGLE_MAPS_API_KEY")) != "" {
			connected["maps"] = true
		}
		if strings.TrimSpace(os.Getenv("BROWSER_CDP_URL")) != "" {
			connected["browser"] = true
		}
		if cfg.WARepo != nil {
			if integ, err := cfg.WARepo.GetByUserID(ctx, uid); err == nil && integ != nil && integ.Status == domain.WhatsAppStatusConnected {
				connected["whatsapp"] = true
			}
		}
		if cfg.HasTelegram {
			connected["telegram"] = true
		}
		if cfg.HasGmail {
			connected["gmail"] = true
		}
		return connected
	}
	routines2Handler.SetConnectedToolkitsResolver(connectedResolver)
	if cfg.DB != nil {
		routines2Handler.SetBotRepository(routines.NewBotRepository(cfg.DB))
	}
	if cfg.RoutineHandler != nil {
		cfg.RoutineHandler.SetRoutines2Repo(routines2Repo)
	}

	if cfg.TriggerWorker != nil {
		cfg.TriggerWorker.SetRoutines2Repo(routines2Repo)
		cfg.TriggerWorker.SetCalendarBusyChecker(func(_ context.Context, uid string, now time.Time) bool {
			if cfg.EventRepo == nil || uid == "" {
				return false
			}
			evs, err := cfg.EventRepo.ListByUser(uid, now.Add(-1*time.Hour), now.Add(1*time.Hour))
			if err != nil {
				return false
			}
			for _, ev := range evs {
				if !now.Before(ev.StartAt.UTC()) && now.Before(ev.EndAt.UTC()) {
					return true
				}
			}
			return false
		})
		cfg.TriggerWorker.SetAppConnectionChecker(funcAppConnectionChecker{fn: connectedResolver})
	}

	memOverviewSvc := service.NewMemoryOverviewService(cfg.DB)
	autoLogSvc := service.NewAutonomousLogService(cfg.DB)
	onboardSvc := service.NewOnboardingBootstrapService(cfg.DB)
	plano05Handler := handler.NewPlano05Handler(memOverviewSvc, autoLogSvc, onboardSvc, userIDExtractor)

	if cfg.SandboxToolset != nil {
		cfg.SandboxToolset.SetPlano05MemoryTools(
			func(ctx context.Context, userID string) (map[string]any, error) {
				ov, err := memOverviewSvc.GetOverview(ctx, userID)
				if err != nil {
					return nil, err
				}
				return map[string]any{
					"routing":     ov.Routing,
					"finance":     ov.Finance,
					"feed":        ov.Feed,
					"people":      ov.People,
					"total_count": ov.TotalCount,
				}, nil
			},
			func(ctx context.Context, userID, source, id string) error {
				return memOverviewSvc.DeleteItem(ctx, userID, source, id)
			},
			func(ctx context.Context, userID string) (map[string]any, error) {
				res, err := autoLogSvc.UndoLatest(ctx, userID)
				if err != nil {
					return nil, err
				}
				return map[string]any{
					"action_id":      res.ActionID,
					"action_type":    res.ActionType,
					"undone":         res.Undone,
					"already_undone": res.AlreadyUndone,
					"message":        res.Message,
				}, nil
			},
		)
	}

	return func(r chi.Router) {
		feedHandler.RegisterRoutes(r)
		r.Get("/feed/stream", blockSSE.ServeStream(userIDExtractor))
		routines2Handler.RegisterRoutes(r)
		plano05Handler.RegisterRoutes(r)
	}
}

type funcAppConnectionChecker struct {
	fn func(ctx context.Context, userID string) map[string]bool
}

func (f funcAppConnectionChecker) ConnectedApps(ctx context.Context, userID string) map[string]bool {
	if f.fn == nil {
		return map[string]bool{}
	}
	return f.fn(ctx, userID)
}
