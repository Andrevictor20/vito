package routines

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func isScheduledReminderOrBrief(t *domain.Trigger) bool {
	if t == nil {
		return false
	}
	ct := strings.ToLower(strings.TrimSpace(string(t.ConditionType)))
	if ct == "reminder" || ct == "scheduled" {
		return true
	}
	freq := strings.ToLower(strings.TrimSpace(string(t.Frequency)))
	if strings.Contains(freq, "min") || freq == "hourly" || freq == "daily" {
		title := strings.ToLower(t.Title)
		if strings.Contains(title, "água") || strings.Contains(title, "agua") ||
			strings.Contains(title, "hidrata") || strings.Contains(title, "lembrete") ||
			strings.Contains(title, "resumo") || strings.Contains(title, "controle de gastos") {
			return true
		}
	}
	return false
}

// evalSignal carrega o gate anti-spam + urgência do payload (Fases 0 e 2).
type evalSignal struct {
	hasGate    bool
	met        bool
	confidence int
	urgent     bool
	critical   bool
}

// parseEvalSignal interpreta o payload de avaliação.
// Sem campos de gate (legado/default), met=true e o comportamento atual é mantido.
func parseEvalSignal(payload string) evalSignal {
	sig := evalSignal{met: true}
	var raw struct {
		ConditionMet *bool  `json:"condition_met"`
		Confidence   *int   `json:"confidence"`
		Urgency      string `json:"urgency"`
		Category     string `json:"category"`
	}
	if err := json.Unmarshal([]byte(payload), &raw); err != nil {
		return sig
	}
	sig.critical = strings.EqualFold(strings.TrimSpace(raw.Category), "critical_alarm") ||
		strings.EqualFold(strings.TrimSpace(raw.Urgency), "critical")
	if raw.ConditionMet == nil && raw.Confidence == nil {
		if sig.critical {
			sig.urgent = true
		}
		return sig
	}
	sig.hasGate = true
	if raw.ConditionMet != nil {
		sig.met = *raw.ConditionMet
	}
	if raw.Confidence != nil {
		sig.confidence = *raw.Confidence
	}
	sig.urgent = sig.critical ||
		strings.EqualFold(strings.TrimSpace(raw.Urgency), "high") ||
		strings.EqualFold(strings.TrimSpace(raw.Urgency), "breaking")
	return sig
}

func (s evalSignal) allowsNotify() bool {
	if !s.hasGate {
		return true
	}
	if s.urgent {
		return true
	}
	if !s.met {
		return false
	}
	return s.confidence >= domain.MinTriggerConfidence
}

// DefaultTriggerEvaluator gera relatórios informativos e executivos para vigílias ativas.
type DefaultTriggerEvaluator struct{}

func (e *DefaultTriggerEvaluator) Evaluate(ctx context.Context, t *domain.Trigger) (string, string, error) {
	timeStr := time.Now().Format("02/01/2006 às 15:04")
	summary := fmt.Sprintf("Pesquisa inicial agendada para '%s' em %s.", t.Title, timeStr)
	payload := fmt.Sprintf(`{"status":"pending","query":"%s","data":"Aguardando sincronização de notícias em tempo real.","checked_at":"%s"}`, t.Query, time.Now().UTC().Format(time.RFC3339))
	return summary, payload, nil
}

func (e *DefaultTriggerEvaluator) TestEvaluate(ctx context.Context, t *domain.Trigger) (*domain.TriggerTestResult, error) {
	timeStr := time.Now().Format("02/01/2006 às 15:04")
	currentData := fmt.Sprintf("Consulta '%s' verificada em %s. Fontes monitoradas ativas.", t.Query, timeStr)
	summary := fmt.Sprintf("Simulação da vigília '%s': condições normais e estáveis no momento.", t.Title)
	simulatedNotif := fmt.Sprintf("Alerta Vito: Monitoramento de '%s' detectou alteração relevante!", t.Title)

	return &domain.TriggerTestResult{
		TriggerID:             t.ID,
		Title:                 t.Title,
		Query:                 t.Query,
		ConditionMet:          false,
		CurrentData:           currentData,
		Summary:               summary,
		SimulatedNotification: simulatedNotif,
		Confidence:            90,
		WhyRelevant:           "Avaliação padrão sem IA: monitoramento ativo e fontes disponíveis; nenhuma condição relevante detectada no momento.",
		TestedAt:              time.Now().UTC(),
	}, nil
}
