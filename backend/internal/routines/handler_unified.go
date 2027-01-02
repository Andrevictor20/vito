package routines

import (
	"context"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// SetRoutines2Repo conecta a tabela unificada `routines` ao RoutineHandler.
func (h *RoutineHandler) SetRoutines2Repo(repo *Routines2Repo) {
	if h != nil {
		h.routines2Repo = repo
	}
}

func (h *RoutineHandler) resolveBotFromUnified(ctx context.Context, userID, id string) *domain.Bot {
	if h == nil || h.routines2Repo == nil || id == "" {
		return nil
	}
	rt, err := h.routines2Repo.GetRoutine(ctx, userID, id)
	if err != nil || rt == nil {
		return nil
	}
	if strings.TrimSpace(rt.LegacyTriggerID) != "" && h.botRepo != nil {
		if legacyBot, lErr := h.botRepo.GetByID(ctx, rt.LegacyTriggerID, userID); lErr == nil && legacyBot != nil {
			return legacyBot
		}
	}
	candidate := buildBotFromCompiledRoutine(rt, CompileRequest{})
	if h.botRepo != nil {
		_ = h.botRepo.Create(ctx, candidate)
	}
	return candidate
}

func (h *RoutineHandler) mergeUnifiedRoutinesIntoBots(ctx context.Context, userID string, existing []domain.Bot) []domain.Bot {
	if h == nil || h.routines2Repo == nil {
		return existing
	}
	unified, err := h.routines2Repo.ListRoutinesByUser(ctx, userID)
	if err != nil || len(unified) == 0 {
		return existing
	}
	seenIDs := make(map[string]bool, len(existing))
	for i := range existing {
		seenIDs[existing[i].ID] = true
	}
	out := existing
	for i := range unified {
		rt := &unified[i]
		if seenIDs[rt.ID] {
			continue
		}
		if strings.TrimSpace(rt.LegacyTriggerID) != "" && seenIDs[rt.LegacyTriggerID] {
			continue
		}
		bot := buildBotFromCompiledRoutine(rt, CompileRequest{})
		if !rt.Enabled {
			bot.Status = domain.TriggerStatusPaused
		}
		out = append(out, *bot)
		seenIDs[bot.ID] = true
	}
	return out
}

func (h *RoutineHandler) syncBotToUnifiedRoutine(ctx context.Context, bot *domain.Bot) {
	if h == nil || h.routines2Repo == nil || bot == nil {
		return
	}
	schedMode := "daily"
	intervalMinutes := 0
	if bot.Frequency == domain.FrequencyHourly {
		schedMode = "interval"
		intervalMinutes = 60
	}
	schedLabel := strings.TrimSpace(bot.ScheduledTime)
	if schedLabel == "" {
		if schedMode == "interval" {
			schedLabel = "A cada 1h"
		} else {
			schedLabel = "08:30"
		}
	}
	activeDays := strings.ToLower(strings.TrimSpace(bot.DaysOfWeek))
	if activeDays == "" {
		activeDays = "daily"
	}
	_, _ = h.routines2Repo.UpsertRoutine(ctx, Routine2{
		ID:              bot.ID,
		UserID:          bot.UserID,
		Title:           bot.Title,
		Category:        bot.Category,
		Enabled:         bot.Status == domain.TriggerStatusActive,
		GoalText:        bot.Goal,
		ScheduleLabel:   schedLabel,
		DeliveryChannel: "app",
		OnlyOnChange:    bot.QuietOnlyOnChange,
		ActiveDays:      activeDays,
		Archetype:       "agent_routine",
		ScheduleMode:    schedMode,
		IntervalMinutes: intervalMinutes,
		ConditionType:   bot.ConditionType,
		TargetValue:     bot.TargetValue,
	})
}

func (h *RoutineHandler) deleteUnifiedRoutine(ctx context.Context, userID, id string) {
	if h == nil || h.routines2Repo == nil || id == "" {
		return
	}
	_ = h.routines2Repo.DeleteRoutine(ctx, userID, id)
}
