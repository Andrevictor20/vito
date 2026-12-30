package routines

import (
	"fmt"
	"strings"
	"time"
)

// ExecutionDecision representa o veredito das políticas antes de disparar uma rotina.
type ExecutionDecision struct {
	Allowed bool   `json:"allowed"`
	Outcome string `json:"outcome"` // "" se permitido, ou skipped_window | deferred_busy | budget_capped | stale_data
	Reason  string `json:"reason,omitempty"`
}

// EvaluateExecutionPolicy verifica janela ativa, snooze, conflito de agenda e orçamento diário.
func EvaluateExecutionPolicy(rt Routine2, now time.Time, runsToday int, busyInCalendar bool) ExecutionDecision {
	if !rt.Enabled {
		return ExecutionDecision{Allowed: false, Outcome: "skipped_window", Reason: "rotina pausada"}
	}
	if rt.SnoozedUntil != "" {
		if until, err := time.Parse(time.RFC3339, rt.SnoozedUntil); err == nil && now.Before(until) {
			return ExecutionDecision{Allowed: false, Outcome: "skipped_window", Reason: "em snooze até " + rt.SnoozedUntil}
		}
	}
	if !IsWithinActiveWindow(rt.ActiveHoursStart, rt.ActiveHoursEnd, rt.ActiveDays, now) {
		return ExecutionDecision{Allowed: false, Outcome: "skipped_window", Reason: "fora da janela ativa"}
	}
	if rt.MaxRunsPerDay > 0 && runsToday >= rt.MaxRunsPerDay {
		return ExecutionDecision{Allowed: false, Outcome: "budget_capped", Reason: fmt.Sprintf("limite diário atingido (%d/%d)", runsToday, rt.MaxRunsPerDay)}
	}
	if busyInCalendar && !rt.CriticalAlarm {
		switch rt.CalendarConflictPolicy {
		case "skip_if_busy":
			return ExecutionDecision{Allowed: false, Outcome: "skipped_window", Reason: "compromisso na agenda"}
		case "defer_until_free", "":
			return ExecutionDecision{Allowed: false, Outcome: "deferred_busy", Reason: "adiada até o fim da reunião"}
		}
	}
	return ExecutionDecision{Allowed: true}
}

// IsWithinActiveWindow valida dias válidos (daily | weekdays | weekends | csv) e horário (HH:MM).
func IsWithinActiveWindow(startHHMM, endHHMM, activeDays string, now time.Time) bool {
	if !isDayAllowed(activeDays, now.Weekday()) {
		return false
	}
	start := strings.TrimSpace(startHHMM)
	end := strings.TrimSpace(endHHMM)
	if start == "" || end == "" {
		return true
	}
	curMin := now.Hour()*60 + now.Minute()
	sMin, okS := parseHHMM(start)
	eMin, okE := parseHHMM(end)
	if !okS || !okE {
		return true
	}
	if sMin <= eMin {
		return curMin >= sMin && curMin <= eMin
	}
	return curMin >= sMin || curMin <= eMin
}

func isDayAllowed(activeDays string, wd time.Weekday) bool {
	norm := strings.ToLower(strings.TrimSpace(activeDays))
	switch norm {
	case "", "daily", "todos":
		return true
	case "weekdays", "uteis", "dias_uteis":
		return wd >= time.Monday && wd <= time.Friday
	case "weekends", "fins_de_semana":
		return wd == time.Saturday || wd == time.Sunday
	default:
		short := strings.ToLower(wd.String()[:3])
		pt := ptWeekdayToken(wd)
		for _, tok := range strings.Split(norm, ",") {
			t := strings.TrimSpace(tok)
			if t == short || t == pt || (wd == time.Saturday && t == "sáb") {
				return true
			}
		}
		return false
	}
}

func ptWeekdayToken(wd time.Weekday) string {
	switch wd {
	case time.Monday:
		return "seg"
	case time.Tuesday:
		return "ter"
	case time.Wednesday:
		return "qua"
	case time.Thursday:
		return "qui"
	case time.Friday:
		return "sex"
	case time.Saturday:
		return "sab"
	case time.Sunday:
		return "dom"
	default:
		return ""
	}
}

func parseHHMM(v string) (int, bool) {
	var h, m int
	if _, err := fmt.Sscanf(v, "%d:%d", &h, &m); err != nil {
		return 0, false
	}
	if h < 0 || h > 23 || m < 0 || m > 59 {
		return 0, false
	}
	return h*60 + m, true
}

// EvaluateStaleData garante que uma fonte atrasada/offline nunca seja mascarada como "no_change".
func EvaluateStaleData(lastUpdated time.Time, staleAfterHours int, now time.Time) (isStale bool, outcome string, message string) {
	if staleAfterHours <= 0 {
		staleAfterHours = 12
	}
	if lastUpdated.IsZero() {
		return true, "stale_data", "sem dados novos (fonte ainda não sincronizada)"
	}
	age := now.Sub(lastUpdated)
	if age > time.Duration(staleAfterHours)*time.Hour {
		hours := int(age.Hours())
		return true, "stale_data", fmt.Sprintf("sem dados novos há %dh", hours)
	}
	return false, "", ""
}

// FormatBudgetSummaryPTBR gera o resumo simples em português exibido na aba Configurar.
func FormatBudgetSummaryPTBR(rt Routine2) string {
	maxRuns := rt.MaxRunsPerDay
	if maxRuns <= 0 {
		maxRuns = 6
	}
	if rt.OnlyOnChange {
		return fmt.Sprintf("Roda até %dx/dia · só avisa se mudar", maxRuns)
	}
	return fmt.Sprintf("Roda até %dx/dia · sempre envia resumo", maxRuns)
}

// MeetingPrePack representa o cartão contextual gerado 30–45 min antes de uma reunião.
type MeetingPrePack struct {
	PersonName   string `json:"person_name"`
	MeetingTitle string `json:"meeting_title"`
	MinutesUntil int    `json:"minutes_until"`
	Title        string `json:"title"`
	Summary      string `json:"summary"`
	LastChannel  string `json:"last_channel,omitempty"`
}

// BuildMeetingPrePack gera o resumo automático quando uma reunião está entre 30 e 45 min.
func BuildMeetingPrePack(meetingTitle, personName, lastChannel, lastSnippet string, minutesUntil int) *MeetingPrePack {
	if minutesUntil < 0 || minutesUntil > 45 || strings.TrimSpace(personName) == "" {
		return nil
	}
	summary := fmt.Sprintf("Reunião '%s' em %d min.", strings.TrimSpace(meetingTitle), minutesUntil)
	if strings.TrimSpace(lastSnippet) != "" {
		summary += fmt.Sprintf(" Último contato (%s): %s", lastChannel, strings.TrimSpace(lastSnippet))
	}
	return &MeetingPrePack{
		PersonName:   personName,
		MeetingTitle: meetingTitle,
		MinutesUntil: minutesUntil,
		Title:        "Resumo antes da reunião com " + strings.TrimSpace(personName),
		Summary:      summary,
		LastChannel:  lastChannel,
	}
}
