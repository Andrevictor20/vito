package service

import (
	"fmt"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/brparse"
)

// ChannelSignal representa um sinal recente vindo de e-mail, WhatsApp ou extrato bancário.
type ChannelSignal struct {
	Channel   string    `json:"channel"` // "gmail" | "whatsapp" | "finance"
	SourceID  string    `json:"source_id"`
	Title     string    `json:"title"`
	Content   string    `json:"content"`
	Timestamp time.Time `json:"timestamp"`
}

// CorrelatedActionSuggestion descreve uma ação pronta para aprovação em 1 toque (MLY-17).
type CorrelatedActionSuggestion struct {
	Title            string         `json:"title"`
	Reason           string         `json:"reason"`
	SuggestedAction  string         `json:"suggested_action"`
	Payload          map[string]any `json:"payload"`
	Confidence       float32        `json:"confidence"`
	RequiresApproval bool           `json:"requires_approval"`
}

// CrossChannelCorrelator cruza sinais de e-mail, WhatsApp e agenda para propor ações prontas sob HITL.
type CrossChannelCorrelator struct{}

// NewCrossChannelCorrelator instancia o correlacionador multi-canal determinístico.
func NewCrossChannelCorrelator() *CrossChannelCorrelator {
	return &CrossChannelCorrelator{}
}

// CorrelateSignals analisa sinais de canais externos contra a agenda atual sem gastar chamadas de LLM.
func (c *CrossChannelCorrelator) CorrelateSignals(
	signals []ChannelSignal,
	existingEvents []domain.Event,
	now time.Time,
) []CorrelatedActionSuggestion {
	if len(signals) == 0 {
		return nil
	}
	if now.IsZero() {
		now = time.Now().UTC()
	}

	var suggestions []CorrelatedActionSuggestion
	seenBoletos := make(map[string]bool)
	seenTrackings := make(map[string]bool)

	for _, sig := range signals {
		fullText := strings.TrimSpace(sig.Title + "\n" + sig.Content)
		if fullText == "" {
			continue
		}

		// 1. Boletos recebidos via e-mail/WhatsApp com vencimento próximo sem lembrete na agenda
		for _, b := range brparse.ParseBoletos(fullText) {
			if seenBoletos[b.DigitableLine] {
				continue
			}
			seenBoletos[b.DigitableLine] = true

			if b.DueDate != nil && b.DueDate.Sub(now) > 10*24*time.Hour {
				continue
			}
			if hasRelatedAgendaItem(existingEvents, b.DueDate, "boleto", "pagamento", sig.Title) {
				continue
			}
			dueLabel := now.Add(24 * time.Hour).Format("2006-01-02")
			dueHuman := "em breve"
			if b.DueDate != nil {
				dueLabel = b.DueDate.Format("2006-01-02")
				dueHuman = "venc. " + b.DueDate.Format("02/01")
			}
			suggestions = append(suggestions, CorrelatedActionSuggestion{
				Title:           fmt.Sprintf("Agendar lembrete de pagamento do boleto (R$ %.2f, %s)", b.Amount, dueHuman),
				Reason:          fmt.Sprintf("Boleto %s detectado em %s (%s).", b.Type, sig.Channel, strings.TrimSpace(sig.Title)),
				SuggestedAction: "calendar_manager.create_event",
				Payload: map[string]any{
					"title":          fmt.Sprintf("Pagar boleto R$ %.2f", b.Amount),
					"due_date":       dueLabel,
					"amount":         b.Amount,
					"digitable_line": b.DigitableLine,
					"source_channel": sig.Channel,
				},
				Confidence:       0.94,
				RequiresApproval: true,
			})
		}

		// 2. Códigos de rastreamento recebidos em e-mail/WhatsApp -> tarefa de acompanhamento
		for _, tr := range brparse.ParseTrackingCodes(fullText) {
			if seenTrackings[tr.Code] {
				continue
			}
			seenTrackings[tr.Code] = true
			if hasRelatedAgendaItem(existingEvents, nil, tr.Code, "entrega", "rastreio") {
				continue
			}
			suggestions = append(suggestions, CorrelatedActionSuggestion{
				Title:           fmt.Sprintf("Acompanhar entrega %s (%s)", tr.Code, tr.Carrier),
				Reason:          fmt.Sprintf("Código de rastreio detectado em %s.", sig.Channel),
				SuggestedAction: "task_and_pending_manager.create_todo",
				Payload: map[string]any{
					"title":          fmt.Sprintf("Acompanhar encomenda %s (%s)", tr.Code, tr.Carrier),
					"tracking_code":  tr.Code,
					"carrier":        tr.Carrier,
					"source_channel": sig.Channel,
				},
				Confidence:       0.90,
				RequiresApproval: true,
			})
		}
	}

	return suggestions
}

func hasRelatedAgendaItem(events []domain.Event, targetDate *time.Time, keywords ...string) bool {
	for _, ev := range events {
		lowerTitle := strings.ToLower(ev.Title)
		matchedKw := false
		for _, kw := range keywords {
			k := strings.ToLower(strings.TrimSpace(kw))
			if k != "" && strings.Contains(lowerTitle, k) {
				matchedKw = true
				break
			}
		}
		if !matchedKw {
			continue
		}
		if targetDate == nil {
			return true
		}
		if ev.StartAt.Format("2006-01-02") == targetDate.Format("2006-01-02") {
			return true
		}
	}
	return false
}
