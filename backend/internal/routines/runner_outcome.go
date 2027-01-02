package routines

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
)

func (r *RoutineRunner) handleRunFailure(ctx context.Context, bot *domain.Bot, runErr error) {
	bot.ConsecutiveFailures++
	bot.LastError = runErr.Error()
	bot.LastRunStatus = "failed"
	if bot.ConsecutiveFailures >= botFatigueThreshold {
		bot.Status = domain.TriggerStatusPaused
		if r.notifSvc != nil && bot.UserID != "" {
			_, _ = r.notifSvc.SendPushToUser(
				bot.UserID,
				fmt.Sprintf("Rotina pausada: %s", bot.Title),
				fmt.Sprintf("A rotina '%s' falhou %d vezes seguidas e foi pausada automaticamente.", bot.Title, bot.ConsecutiveFailures),
				"normal",
				map[string]any{"type": "BOT_PAUSED", "bot_id": bot.ID},
			)
		}
	}
	_ = r.botRepo.Update(ctx, bot)
}

func (r *RoutineRunner) recordRunOutcome(ctx context.Context, bot *domain.Bot, rep *domain.BotRunReport, manual, workerManaged bool, sources ...[]domain.SearchSource) {
	now := time.Now().UTC()
	isSilent := bot.QuietOnlyOnChange && !rep.ShouldNotify && len(rep.Waiting) == 0 && !manual
	if isSilent {
		rep.Summary = botSilentSummary
	}
	var srcList []domain.SearchSource
	if len(sources) > 0 {
		srcList = sources[0]
	}
	EnrichBotRunReportWithSources(bot, rep, nil, srcList)

	// O log silencioso é histórico honesto do runner (marcado como lido, sem
	// badge). No fluxo agendado, o log do relatório positivo é criado pelo
	// RoutineWorker — criá-lo aqui duplicaria o histórico.
	if r.triggerRepo != nil && (isSilent || !workerManaged) {
		payloadBytes, _ := json.Marshal(rep)
		_ = r.triggerRepo.CreateLog(&domain.TriggerLog{
			ID:          uuid.NewString(),
			TriggerID:   bot.ID,
			TriggeredAt: now,
			Message:     rep.Summary,
			Payload:     string(payloadBytes),
			IsRead:      isSilent,
		})
	}
	if isSilent {
		return
	}

	threadID := strings.TrimSpace(bot.ThreadID)
	if threadID == "" {
		threadID = "bot_" + bot.ID
	}
	if r.convRepo != nil {
		_, _ = r.convRepo.GetOrCreateThread(ctx, bot.UserID, "bot", threadID)
		_ = r.convRepo.AddTurn(ctx, repository.ConversationTurn{
			ID:         uuid.NewString(),
			ThreadID:   threadID,
			UserID:     bot.UserID,
			Channel:    "bot",
			Role:       "assistant",
			Origin:     "proactive_worker",
			WorkerType: "bot_routine",
			Content:    rep.Summary,
			ModelUsed:  rep.ModelUsed,
			CreatedAt:  now,
		})
	}

	// Execução gerenciada pelo worker: a entrega (log + push) é feita no
	// CheckAndEvaluateTriggers, com cooldown por radar e dedup de atenção.
	if workerManaged {
		return
	}

	if r.notifSvc != nil && bot.UserID != "" {
		deliver := true
		if r.attentionBudget != nil {
			deliver, _ = r.attentionBudget.ShouldDeliver(ctx, service.AttentionCandidate{
				UserID:       bot.UserID,
				SourceWorker: "bot_runner",
				Category:     "bots",
				Urgency:      "normal",
				DedupKey:     "bot:" + bot.ID + ":" + now.Format("2006-01-02-15"),
				Title:        bot.Title,
				Body:         rep.Summary,
				Now:          now,
			})
		}
		if deliver {
			_, _ = r.notifSvc.SendPushToUser(
				bot.UserID,
				bot.Title,
				rep.Summary,
				"default",
				map[string]any{
					"type":      "BOT_RUN",
					"bot_id":    bot.ID,
					"deep_link": "/bots/" + bot.ID + "/chat",
				},
			)
		}
	}
}

func (r *RoutineRunner) buildExecutionInputs(bot *domain.Bot) (
	skillsMD []string,
	allowedKeys []string,
	policies map[string]domain.ActionPolicy,
	connected []string,
	locked []string,
) {
	var connApps map[string]bool
	if r.appChecker != nil && bot != nil {
		connApps = r.appChecker(context.Background(), bot.UserID)
	}
	policies = make(map[string]domain.ActionPolicy, len(bot.Actions))
	for _, a := range bot.Actions {
		policies[a.ActionKey] = a.Policy
		if a.Policy == domain.ActionPolicyOff {
			continue
		}
		if spec, ok := domain.ActionCatalog[a.ActionKey]; ok && spec.AppKey != "" && connApps != nil {
			if isConnected, known := connApps[spec.AppKey]; known && !isConnected {
				locked = append(locked, fmt.Sprintf("%s (app '%s' desconectado)", a.ActionKey, spec.AppKey))
				continue
			}
		}
		allowedKeys = append(allowedKeys, a.ActionKey)
		connected = append(connected, fmt.Sprintf("%s (%s)", a.ActionKey, a.Policy))
	}
	if r.catalog != nil {
		for _, bs := range bot.Skills {
			if sk, ok := r.catalog.Skill(bs.SkillKey); ok {
				skillsMD = append(skillsMD, fmt.Sprintf("### %s\nQuando usar: %s\nPassos:\n- %s\nContrato: %s",
					sk.Name, sk.When, strings.Join(sk.Steps, "\n- "), sk.OutputContract))
			}
		}
	}
	return
}

func parseBotRunReport(res *BotRuntimeResult) *domain.BotRunReport {
	rep := &domain.BotRunReport{
		Verified: []string{},
		Did:      []string{},
		Waiting:  []string{},
		Cant:     []string{},
	}
	if res == nil {
		return rep
	}
	rep.ModelUsed = res.ModelUsed
	rep.PendingConfirmationIDs = res.PendingIDs
	if res.RequiresConfirmation && res.Text != "" {
		rep.Waiting = append(rep.Waiting, res.Text)
	}

	raw := strings.TrimSpace(res.Text)
	if strings.HasPrefix(raw, "{") {
		if err := json.Unmarshal([]byte(raw), rep); err == nil {
			rep.ModelUsed = res.ModelUsed
			if len(res.PendingIDs) > 0 && len(rep.PendingConfirmationIDs) == 0 {
				rep.PendingConfirmationIDs = res.PendingIDs
			}
			return rep
		}
	}
	rep.Summary = raw
	if rep.Summary == "" {
		var verified []string
		for _, et := range res.ExecutedTools {
			name := strings.TrimSpace(et.Tool)
			if name == "" {
				name = strings.TrimSpace(et.Operation)
			}
			if name != "" && !strings.EqualFold(et.Status, "error") && !strings.EqualFold(et.Status, "failed") {
				if strings.TrimSpace(et.Operation) != "" {
					name = name + "." + strings.TrimSpace(et.Operation)
				}
				verified = append(verified, name)
			}
		}
		if len(verified) > 0 {
			rep.Verified = append(rep.Verified, verified...)
			rep.Summary = "Dados verificados: " + strings.Join(verified, " | ")
		} else {
			rep.Summary = "Execução concluída."
		}
	}
	rep.ShouldNotify = len(rep.Waiting) > 0 || raw != "" || len(rep.Verified) > 0
	return rep
}
