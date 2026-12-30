package routines

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func brtLocation() *time.Location {
	return time.FixedZone("BRT", -3*3600)
}

// CalculateUnifiedNextRun calcula o próximo disparo de uma Routine2 suportando
// interval (com respeito à janela ativa e dias válidos), cron simplificado e daily.
func CalculateUnifiedNextRun(rt Routine2, now time.Time, loc *time.Location) time.Time {
	if loc == nil {
		loc = brtLocation()
	}
	localNow := now.In(loc)

	switch strings.ToLower(strings.TrimSpace(rt.ScheduleMode)) {
	case "interval":
		if rt.IntervalMinutes > 0 {
			cand := localNow.Add(time.Duration(rt.IntervalMinutes) * time.Minute)
			return advanceToNextValidWindow(cand, rt.ActiveHoursStart, rt.ActiveHoursEnd, rt.ActiveDays, loc).UTC()
		}
	case "cron":
		if expr := strings.TrimSpace(rt.CronExpr); expr != "" {
			if cand, ok := nextCronRun(expr, localNow); ok {
				return advanceToNextValidWindow(cand, rt.ActiveHoursStart, rt.ActiveHoursEnd, rt.ActiveDays, loc).UTC()
			}
		}
	}

	// Default: daily usando ScheduleLabel (HH:MM) ou 08:30
	h, m := 8, 30
	if minOfDay, ok := parseHHMM(strings.TrimSpace(rt.ScheduleLabel)); ok {
		h, m = minOfDay/60, minOfDay%60
	}
	cand := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), h, m, 0, 0, loc)
	if !cand.After(localNow) {
		cand = cand.AddDate(0, 0, 1)
	}
	for i := 0; i < 8; i++ {
		if isDayAllowed(rt.ActiveDays, cand.Weekday()) {
			return cand.UTC()
		}
		cand = cand.AddDate(0, 0, 1)
	}
	return cand.UTC()
}

func advanceToNextValidWindow(cand time.Time, startHHMM, endHHMM, activeDays string, loc *time.Location) time.Time {
	local := cand.In(loc)
	if IsWithinActiveWindow(startHHMM, endHHMM, activeDays, local) {
		return local
	}
	sH, sM := 8, 0
	if sMin, ok := parseHHMM(strings.TrimSpace(startHHMM)); ok {
		sH, sM = sMin/60, sMin%60
	}
	for i := 0; i < 8; i++ {
		day := local.AddDate(0, 0, i)
		if !isDayAllowed(activeDays, day.Weekday()) {
			continue
		}
		winStart := time.Date(day.Year(), day.Month(), day.Day(), sH, sM, 0, 0, loc)
		if winStart.After(local) || (i == 0 && IsWithinActiveWindow(startHHMM, endHHMM, activeDays, local)) {
			return winStart
		}
	}
	return local
}

// nextCronRun suporta */N * * * *, 0 */N * * * e M H * * *.
func nextCronRun(expr string, localNow time.Time) (time.Time, bool) {
	parts := strings.Fields(expr)
	if len(parts) != 5 {
		return time.Time{}, false
	}
	minPart, hourPart := parts[0], parts[1]

	if strings.HasPrefix(minPart, "*/") && hourPart == "*" {
		step, err := strconv.Atoi(strings.TrimPrefix(minPart, "*/"))
		if err != nil || step <= 0 || step > 59 {
			return time.Time{}, false
		}
		return localNow.Add(time.Duration(step) * time.Minute), true
	}
	if minPart == "0" && strings.HasPrefix(hourPart, "*/") {
		step, err := strconv.Atoi(strings.TrimPrefix(hourPart, "*/"))
		if err != nil || step <= 0 || step > 23 {
			return time.Time{}, false
		}
		cand := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), localNow.Hour(), 0, 0, 0, localNow.Location())
		cand = cand.Add(time.Duration(step) * time.Hour)
		return cand, true
	}
	m, errM := strconv.Atoi(minPart)
	h, errH := strconv.Atoi(hourPart)
	if errM == nil && errH == nil && m >= 0 && m <= 59 && h >= 0 && h <= 23 {
		cand := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), h, m, 0, 0, localNow.Location())
		if !cand.After(localNow) {
			cand = cand.AddDate(0, 0, 1)
		}
		return cand, true
	}
	return time.Time{}, false
}

// ExecuteHabitRoutine executa uma rotina do arquétipo "habit" de forma 100% determinística (0 tokens).
func ExecuteHabitRoutine(
	ctx context.Context,
	repo *Routines2Repo,
	triggerRepo domain.TriggerRepository,
	notifSvc PushDispatcher,
	rt Routine2,
	now time.Time,
	busyInCalendar bool,
) (time.Time, string, error) {
	loc := brtLocation()
	localNow := now.In(loc)
	todayBRT := localNow.Format("2006-01-02")

	runsToday := 0
	if repo != nil {
		runsToday, _ = repo.CountRunsToday(ctx, rt.ID, now)
	}
	decision := EvaluateExecutionPolicy(rt, localNow, runsToday, busyInCalendar)
	if !decision.Allowed {
		nextRun := CalculateUnifiedNextRun(rt, now, loc)
		if decision.Outcome == "deferred_busy" {
			nextRun = now.Add(15 * time.Minute).UTC()
		}
		if repo != nil {
			_, _ = repo.RecordRun(ctx, RoutineRun{
				RoutineID: rt.ID,
				Outcome:   decision.Outcome,
				Summary:   decision.Reason,
				Status:    "skipped",
				RanAt:     now.UTC().Format(time.RFC3339),
			})
			rt.NextRunAt = nextRun.Format(time.RFC3339)
			_, _ = repo.UpsertRoutine(ctx, rt)
		}
		return nextRun, decision.Outcome, nil
	}

	// Reseta progresso diário na virada de dia BRT
	if rt.HabitProgressDate != todayBRT {
		rt.HabitProgressToday = 0
		rt.HabitProgressDate = todayBRT
	}

	nextRun := CalculateUnifiedNextRun(rt, now, loc)
	rt.NextRunAt = nextRun.Format(time.RFC3339)

	// Já atingiu a meta diária -> no_change sem enviar push
	if rt.HabitTarget > 0 && rt.HabitProgressToday >= rt.HabitTarget {
		summary := fmt.Sprintf("%s: meta diária concluída (%d de %d).", rt.Title, rt.HabitProgressToday, rt.HabitTarget)
		if repo != nil {
			_, _ = repo.RecordRun(ctx, RoutineRun{
				RoutineID: rt.ID,
				Outcome:   "no_change",
				Summary:   summary,
				Status:    "completed",
				RanAt:     now.UTC().Format(time.RFC3339),
			})
			_, _ = repo.UpsertRoutine(ctx, rt)
		}
		return nextRun, "no_change", nil
	}

	body := strings.TrimSpace(rt.GoalText)
	if rt.HabitTarget > 0 {
		body = fmt.Sprintf("%s: %d de %d hoje", rt.Title, rt.HabitProgressToday, rt.HabitTarget)
	} else if body == "" {
		body = "Hora do seu hábito: " + rt.Title
	}

	if notifSvc != nil && rt.UserID != "" {
		pushData := map[string]interface{}{
			"type":      "HABIT_PROMPT",
			"routineId": rt.ID,
			"progress":  rt.HabitProgressToday,
			"target":    rt.HabitTarget,
		}
		_, _ = notifSvc.SendPushToUser(rt.UserID, rt.Title, body, "default", pushData)
	}
	if repo != nil {
		_, _ = repo.RecordRun(ctx, RoutineRun{
			RoutineID: rt.ID,
			Outcome:   "habit_prompted",
			Summary:   body,
			Status:    "completed",
			RanAt:     now.UTC().Format(time.RFC3339),
		})
		_, _ = repo.UpsertRoutine(ctx, rt)
	}
	if triggerRepo != nil && rt.LegacyTriggerID != "" {
		_ = triggerRepo.UpdateRunResult(rt.LegacyTriggerID, body, "active", "habit_prompted", now.UTC(), &nextRun)
	}
	return nextRun, "habit_prompted", nil
}

// loadOrSeedRoutine2 carrega a Routine2 vinculada ao trigger legado ou semeia sob demanda.
func (w *RoutineWorker) loadOrSeedRoutine2(ctx context.Context, userID, triggerID string) *Routine2 {
	if w.routines2Repo == nil || triggerID == "" {
		return nil
	}
	rt, err := w.routines2Repo.GetRoutine(ctx, userID, triggerID)
	if err == nil && rt != nil {
		return rt
	}
	rt, err = w.routines2Repo.SeedFromLegacyTrigger(ctx, userID, triggerID)
	if err != nil {
		return nil
	}
	return rt
}

// missingBoundToolkits verifica se algum toolkit exigido em compiled_spec.bound_toolkits está desconectado.
func (w *RoutineWorker) missingBoundToolkits(ctx context.Context, userID string, rt *Routine2) []string {
	if w.appChecker == nil || rt == nil || rt.CompiledSpec == nil {
		return nil
	}
	raw, ok := rt.CompiledSpec["bound_toolkits"]
	if !ok || raw == nil {
		return nil
	}
	var required []string
	switch list := raw.(type) {
	case []string:
		required = list
	case []any:
		for _, item := range list {
			if s, ok := item.(string); ok && strings.TrimSpace(s) != "" {
				required = append(required, s)
			}
		}
	}
	if len(required) == 0 {
		return nil
	}
	connected := w.appChecker.ConnectedApps(ctx, userID)
	var missing []string
	for _, tk := range required {
		if !connected[strings.ToLower(strings.TrimSpace(tk))] {
			missing = append(missing, tk)
		}
	}
	return missing
}

// evaluateDueRoutines2 avalia rotinas devidas em routines2Repo que não tenham trigger legado vencido.
func (w *RoutineWorker) evaluateDueRoutines2(now time.Time, seen map[string]bool) int {
	if w.routines2Repo == nil {
		return 0
	}
	ctx, cancel := context.WithTimeout(context.Background(), TriggerEvalTimeout)
	defer cancel()
	due, err := w.routines2Repo.ListDueRoutines(ctx, now)
	if err != nil {
		return 0
	}
	count := 0
	for _, rt := range due {
		if seen[rt.ID] || (rt.LegacyTriggerID != "" && seen[rt.LegacyTriggerID]) {
			continue
		}
		if rt.Archetype == "habit" {
			busy := w.calendarBusyChecker != nil && w.calendarBusyChecker(ctx, rt.UserID, now)
			if _, outcome, err := ExecuteHabitRoutine(ctx, w.routines2Repo, w.triggerRepo, w.notifSvc, rt, now, busy); err == nil && outcome == "habit_prompted" {
				count++
			}
		}
	}
	return count
}
