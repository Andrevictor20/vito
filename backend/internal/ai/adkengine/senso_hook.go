package adkengine

import (
	"fmt"
	"strings"
	"sync"

	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/domain"
)

var (
	sensoMu     sync.RWMutex
	activeSenso *minilaya.SensoEngine
)

// SetSensoEngine registra o motor neural proprietário Vito Senso v3 (MLP rasa + IDF + bigramas + multi-turno).
func SetSensoEngine(eng *minilaya.SensoEngine) {
	sensoMu.Lock()
	activeSenso = eng
	sensoMu.Unlock()
}

// GetSensoEngine retorna a instância ativa do Vito Senso v3 (ou nil se ausente).
func GetSensoEngine() *minilaya.SensoEngine {
	sensoMu.RLock()
	defer sensoMu.RUnlock()
	return activeSenso
}

// BuildSensoMultiTurnContext extrai os 8 sinais leves do turno anterior para o Vito Senso v3.
func BuildSensoMultiTurnContext(req domain.UnifiedAssistantRequest) minilaya.MultiTurnContext {
	var ctx minilaya.MultiTurnContext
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

// EvaluateAndFormatSensoV3 executa o Vito Senso v3 e formata diretrizes enxutas de alto sinal para o bloco volátil.
func EvaluateAndFormatSensoV3(req domain.UnifiedAssistantRequest) (minilaya.SensoDecision, string) {
	eng := GetSensoEngine()
	if eng == nil || !eng.Ready() {
		return minilaya.SensoDecision{}, ""
	}
	dec := eng.Evaluate(req.Message, req.Channel, BuildSensoMultiTurnContext(req))
	if !dec.Ready {
		return dec, ""
	}
	var notes []string
	if dec.NeedsWebSearch {
		notes = append(notes, "- Fato atual/externo detectado: consulte a busca web antes de responder com números ou notícias.")
	}
	if dec.MemoryWorthiness {
		notes = append(notes, "- Fato ou preferência durável detectada: considere registrar na memória pessoal e confirmar em 1 frase natural.")
	}
	if dec.FrustrationRepair {
		notes = append(notes, "- Sinal de correção/insatisfação: corte rodeios, reconheça o erro diretamente em 1 frase humana e corrija imediatamente.")
	}
	if dec.Calibration.PreferShortVoice {
		notes = append(notes, "- Canal de voz: priorize resposta ultra-curta e natural (1-2 frases).")
	}
	if dec.Calibration.StrictRiskGuard {
		notes = append(notes, "- Canal de mensageria: reforce confirmação explícita antes de ações externas ou financeiras.")
	}
	if len(notes) == 0 {
		return dec, ""
	}
	return dec, fmt.Sprintf("### VITO SENSO v3 (DECISÃO LOCAL · tier=%s)\n%s", dec.ModelTier, strings.Join(notes, "\n"))
}
