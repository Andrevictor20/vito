package adkengine

import (
	"strings"

	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
)

// BuildSensoMultiTurnContext extrai os 8 sinais leves do turno anterior para o Vito Senso v5.
func BuildSensoMultiTurnContext(req domain.UnifiedAssistantRequest) senso.MultiTurnContext {
	var ctx senso.MultiTurnContext
	sc := strings.ToLower(req.FocusMode)
	if strings.Contains(sc, "@financas") || strings.Contains(sc, "finance") {
		ctx.ScreenLensFinance = 1
	}
	if strings.Contains(sc, "@planos") || strings.Contains(sc, "plans") || strings.Contains(sc, "calendar") {
		ctx.ScreenLensPlans = 1
	}
	if req.ConfirmPendingID != "" {
		ctx.HasPendingConfirm = 1
	}
	n := float32(len(req.History)) / 20.0
	if n > 1 {
		n = 1
	}
	ctx.TurnCountNorm = n

	if len(req.History) > 0 {
		last := strings.ToLower(req.History[len(req.History)-1].Content)
		if strings.Contains(last, "agenda") || strings.Contains(last, "reunião") || strings.Contains(last, "compromisso") {
			ctx.PrevDomainCalendar = 1
		}
		if strings.Contains(last, "saldo") || strings.Contains(last, "fatura") || strings.Contains(last, "r$") {
			ctx.PrevDomainFinance = 1
		}
		if strings.Contains(last, "tarefa") || strings.Contains(last, "pendência") {
			ctx.PrevDomainTasks = 1
		}
		if strings.Contains(last, "whatsapp") || strings.Contains(last, "e-mail") || strings.Contains(last, "mensagem") {
			ctx.PrevDomainComms = 1
		}
	}
	return ctx
}
