package proactive

import (
	"fmt"
	"strings"
)

// RitualAction represents a 1-tap action attached to a proactive ritual card.
type RitualAction struct {
	Label      string         `json:"label"`
	ActionType string         `json:"action_type"`
	Payload    map[string]any `json:"payload,omitempty"`
}

// RitualCard is a compact briefing or review card designed for quick reading and 1-tap execution.
type RitualCard struct {
	Title   string         `json:"title"`
	Summary string         `json:"summary"`
	Actions []RitualAction `json:"actions,omitempty"`
}

// BuildMorningBriefing composes a concise 15–30s morning briefing containing only what needs attention today.
func BuildMorningBriefing(conflicts, dueBills, topPriorities []string) RitualCard {
	cleanConflicts := cleanItems(conflicts)
	cleanBills := cleanItems(dueBills)
	cleanPriorities := cleanItems(topPriorities)

	if len(cleanConflicts) == 0 && len(cleanBills) == 0 && len(cleanPriorities) == 0 {
		return RitualCard{
			Title:   "Briefing da manhã",
			Summary: "Tudo tranquilo por hoje: sem conflitos de agenda, contas vencendo ou prioridades urgentes.",
		}
	}

	var parts []string
	var actions []RitualAction

	if len(cleanConflicts) > 0 {
		parts = append(parts, formatCompactSection("Conflitos", cleanConflicts, 2))
		actions = append(actions, RitualAction{
			Label:      "Resolver conflitos",
			ActionType: "review_conflicts",
			Payload:    map[string]any{"items": cleanConflicts},
		})
	}
	if len(cleanBills) > 0 {
		parts = append(parts, formatCompactSection("Contas de hoje", cleanBills, 2))
		actions = append(actions, RitualAction{
			Label:      "Ver contas",
			ActionType: "review_bills",
			Payload:    map[string]any{"items": cleanBills},
		})
	}
	if len(cleanPriorities) > 0 {
		parts = append(parts, formatCompactSection("Prioridades", cleanPriorities, 3))
		actions = append(actions, RitualAction{
			Label:      "Focar agora",
			ActionType: "focus_priorities",
			Payload:    map[string]any{"items": cleanPriorities},
		})
	}

	return RitualCard{
		Title:   "Briefing da manhã",
		Summary: strings.Join(parts, " "),
		Actions: actions,
	}
}

// BuildWeeklyReview composes a weekly review card with 1-tap actions: Reagendar, Arquivar, Ajustar.
func BuildWeeklyReview(openTasks, unusualExpenses, nextWeekHighlights []string) RitualCard {
	cleanTasks := cleanItems(openTasks)
	cleanExpenses := cleanItems(unusualExpenses)
	cleanHighlights := cleanItems(nextWeekHighlights)

	var parts []string
	if len(cleanTasks) > 0 {
		parts = append(parts, formatCompactSection("Tarefas em aberto", cleanTasks, 3))
	}
	if len(cleanExpenses) > 0 {
		parts = append(parts, formatCompactSection("Gastos fora do padrão", cleanExpenses, 2))
	}
	if len(cleanHighlights) > 0 {
		parts = append(parts, formatCompactSection("Próxima semana", cleanHighlights, 3))
	}

	summary := "Semana encerrada em dia, sem pendências relevantes ou gastos fora do padrão."
	if len(parts) > 0 {
		summary = strings.Join(parts, " ")
	}

	actions := []RitualAction{
		{
			Label:      "Reagendar",
			ActionType: "reschedule",
			Payload:    map[string]any{"tasks": cleanTasks},
		},
		{
			Label:      "Arquivar",
			ActionType: "archive",
			Payload:    map[string]any{"tasks": cleanTasks},
		},
		{
			Label:      "Ajustar",
			ActionType: "adjust",
			Payload: map[string]any{
				"unusual_expenses":     cleanExpenses,
				"next_week_highlights": cleanHighlights,
			},
		},
	}

	return RitualCard{
		Title:   "Revisão semanal",
		Summary: summary,
		Actions: actions,
	}
}

// BuildMonthlyRetrospectiveCard compõe o card editorial mensal/anual do Plano 07 para o Feed do Vito.
func BuildMonthlyRetrospectiveCard(period, headline string, topCategories []string, savingsRatePct int) RitualCard {
	summary := strings.TrimSpace(headline)
	if len(topCategories) > 0 {
		summary += " " + formatCompactSection("Maiores gastos", cleanItems(topCategories), 3)
	}
	if savingsRatePct > 0 && !strings.Contains(summary, "%") {
		summary += fmt.Sprintf(" Taxa de poupança: %d%%.", savingsRatePct)
	}
	return RitualCard{
		Title:   fmt.Sprintf("Retrospectiva %s", strings.TrimSpace(period)),
		Summary: strings.TrimSpace(summary),
		Actions: []RitualAction{
			{Label: "Ver detalhes", ActionType: "open_finance_retrospective", Payload: map[string]any{"period": period}},
			{Label: "Ajustar metas", ActionType: "open_finance_goals", Payload: map[string]any{"period": period}},
		},
	}
}

func cleanItems(items []string) []string {
	out := make([]string, 0, len(items))
	for _, item := range items {
		trimmed := strings.TrimSpace(item)
		if trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func formatCompactSection(label string, items []string, maxPreview int) string {
	if len(items) == 0 {
		return ""
	}
	preview := items
	extra := 0
	if maxPreview > 0 && len(items) > maxPreview {
		preview = items[:maxPreview]
		extra = len(items) - maxPreview
	}
	joined := strings.Join(preview, ", ")
	if extra > 0 {
		return fmt.Sprintf("%s (%d): %s (+%d).", label, len(items), joined, extra)
	}
	return fmt.Sprintf("%s (%d): %s.", label, len(items), joined)
}
