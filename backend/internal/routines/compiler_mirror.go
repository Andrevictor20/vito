package routines

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func (h *Routines2Handler) Compile(w http.ResponseWriter, r *http.Request) {
	uid := h.uid(r)
	var req CompileRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeR2JSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	req.UserID = uid
	var connected map[string]bool
	if h.connectedResolver != nil {
		connected = h.connectedResolver(r.Context(), uid)
	}
	res, err := CompileRoutine(r.Context(), h.repo, req, connected)
	if err != nil {
		writeR2JSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if res.PersistedRoutine != nil && h.botRepo != nil {
		bot := buildBotFromCompiledRoutine(res.PersistedRoutine, req)
		if err := h.botRepo.Create(r.Context(), bot); err != nil {
			writeR2JSON(w, http.StatusInternalServerError, map[string]string{"error": "falha ao sincronizar rotina: " + err.Error()})
			return
		}
	}
	writeR2JSON(w, http.StatusOK, res)
}

func buildBotFromCompiledRoutine(rt *Routine2, req CompileRequest) *domain.Bot {
	now := time.Now().UTC()
	loc := brtLocation()

	freq := domain.FrequencyDailyMorning
	if strings.EqualFold(rt.ScheduleMode, "interval") && rt.IntervalMinutes > 0 && rt.IntervalMinutes <= 60 {
		freq = domain.FrequencyHourly
	}
	scheduledTime := ""
	if m := reScheduleHHMM.FindString(rt.ScheduleLabel); m != "" {
		scheduledTime = m
	}
	category := strings.TrimSpace(rt.Category)
	if category == "" || strings.EqualFold(category, "geral") {
		category = string(HeuristicClassifyCategory(rt.Title + " " + rt.GoalText))
	}
	days := strings.ToUpper(strings.TrimSpace(rt.ActiveDays))
	if days == "" {
		days = "DAILY"
	}
	nextCheck := CalculateNextCheck(scheduledTime, freq, now, loc)
	bot := &domain.Bot{
		ID:                rt.ID,
		UserID:            rt.UserID,
		Title:             rt.Title,
		Goal:              rt.GoalText,
		Query:             rt.GoalText,
		Category:          category,
		Status:            domain.TriggerStatusActive,
		Frequency:         freq,
		ScheduledTime:     scheduledTime,
		DaysOfWeek:        days,
		QuietOnlyOnChange: rt.OnlyOnChange,
		ConditionType:     rt.ConditionType,
		TargetValue:       rt.TargetValue,
		NextCheckAt:       &nextCheck,
		CreatedAt:         now,
		UpdatedAt:         now,
	}
	bot.Actions = upsertActionSlice(bot.Actions, "notify", domain.ActionPolicyAuto)
	hasWeb := false
	for _, rawTK := range req.BoundToolkits {
		tk := strings.ToLower(strings.TrimSpace(rawTK))
		if tk == "" || tk == "vito" || tk == "app" || tk == "reminders" {
			continue
		}
		if tk == "web" {
			hasWeb = true
			continue
		}
		mapped := mapToolkitToActionKey(tk)
		if specCat, exists := domain.ActionCatalog[mapped]; exists {
			bot.Actions = upsertActionSlice(bot.Actions, mapped, specCat.DefaultPolicy)
		} else {
			bot.Actions = upsertActionSlice(bot.Actions, "hub:"+tk, domain.ActionPolicyAuto)
		}
	}
	isHabitOnly := strings.EqualFold(strings.TrimSpace(rt.Archetype), "habit") && len(req.BoundToolkits) == 0
	if hasWeb || (!isHabitOnly && len(bot.Actions) <= 1) {
		bot.Actions = upsertActionSlice(bot.Actions, "search", domain.ActionCatalog["search"].DefaultPolicy)
	}
	return bot
}
