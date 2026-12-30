package routines

import (
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// VerificationVerdict consolida o veredito pós-execução de uma rotina.
type VerificationVerdict struct {
	Outcome        string         `json:"outcome"` // completed | no_change | partial_error | needs_auth | failed | waiting_approval
	Status         string         `json:"status"`  // completed | failed | waiting_approval
	HonestSummary  string         `json:"honest_summary"`
	MissingTools   []string       `json:"missing_tools,omitempty"`
	ToolsUsed      []string       `json:"tools_used,omitempty"`
	VerifiedItems  []string       `json:"verified_items,omitempty"`
	Proof          map[string]any `json:"proof"`
	ShouldOverride bool           `json:"should_override"`
}

// VerifyRoutineExecution audita o resultado de um turno ADK de rotina para garantir
// que falhas de tool, falta de OAuth ou respostas vazias nunca sejam mascaradas
// como "no_change" ou "Execução concluída.".
func VerifyRoutineExecution(
	rt *Routine2,
	bot *domain.Bot,
	res *BotRuntimeResult,
	rep *domain.BotRunReport,
) VerificationVerdict {
	v := VerificationVerdict{
		Outcome:       "completed",
		Status:        "completed",
		ToolsUsed:     []string{},
		VerifiedItems: []string{},
		Proof:         map[string]any{},
	}

	var dataToolsOK []string
	var toolErrors []string
	needsAuth := false

	if res != nil {
		for _, et := range res.ExecutedTools {
			name := strings.TrimSpace(et.Tool)
			if name == "" {
				name = strings.TrimSpace(et.Operation)
			}
			if name != "" {
				v.ToolsUsed = append(v.ToolsUsed, name)
			}
			statusLow := strings.ToLower(strings.TrimSpace(et.Status))
			opLow := strings.ToLower(strings.TrimSpace(et.Operation))
			isErr := statusLow == "error" || statusLow == "failed" ||
				strings.Contains(statusLow, "erro") ||
				strings.Contains(statusLow, "falha")
			if looksLikeAuthError(statusLow) || looksLikeAuthError(opLow) {
				needsAuth = true
			}
			if isErr {
				toolErrors = append(toolErrors, fmt.Sprintf("%s: %s", name, truncateVerifierStr(et.Status, 140)))
				continue
			}
			if !isNotifyOnlyTool(name) {
				dataToolsOK = append(dataToolsOK, name)
				detail := name
				if strings.TrimSpace(et.Operation) != "" {
					detail = name + "." + strings.TrimSpace(et.Operation)
				}
				v.VerifiedItems = append(v.VerifiedItems, truncateVerifierStr(detail, 160))
			}
		}
		if res.RequiresConfirmation {
			v.Outcome = "waiting_approval"
			v.Status = "waiting_approval"
		}
	}

	if rep != nil {
		for _, item := range rep.Verified {
			trimmed := strings.TrimSpace(item)
			if trimmed != "" {
				v.VerifiedItems = append(v.VerifiedItems, trimmed)
			}
		}
		if looksLikeAuthError(strings.ToLower(rep.Summary)) {
			needsAuth = true
		}
	}

	// Verifica dependência externa declarada em bot.Actions ou rt.CompiledSpec.
	requiresExternal := routineRequiresExternalData(rt, bot)
	rawSummary := ""
	if rep != nil {
		rawSummary = strings.TrimSpace(rep.Summary)
	}
	isEmptyOrGeneric := rawSummary == "" || rawSummary == "Execução concluída."

	if v.Outcome != "waiting_approval" {
		if needsAuth && len(dataToolsOK) == 0 {
			v.Outcome = "needs_auth"
			v.Status = "failed"
			v.HonestSummary = "A rotina precisa de reconexão de conta (OAuth) para acessar os dados solicitados."
			v.ShouldOverride = true
		} else if len(dataToolsOK) == 0 && len(toolErrors) > 0 {
			v.Outcome = "partial_error"
			v.Status = "failed"
			v.HonestSummary = fmt.Sprintf("Não foi possível consultar os dados: %s", strings.Join(toolErrors, "; "))
			v.ShouldOverride = true
		} else if requiresExternal && len(dataToolsOK) == 0 && isEmptyOrGeneric {
			v.Outcome = "failed"
			v.Status = "failed"
			v.HonestSummary = "A rotina não executou nenhuma consulta de dados externa e não retornou resultado verificável."
			v.ShouldOverride = true
		} else if isEmptyOrGeneric && len(v.VerifiedItems) > 0 {
			// Teto de chamadas LLM atingido ou resposta textual vazia, mas houve dados coletados.
			v.Outcome = "completed"
			v.Status = "completed"
			v.HonestSummary = "Dados verificados: " + strings.Join(v.VerifiedItems, " | ")
			v.ShouldOverride = true
		} else if isEmptyOrGeneric {
			v.Outcome = "no_change"
			v.Status = "completed"
			v.HonestSummary = botSilentSummary
			v.ShouldOverride = true
		} else {
			v.HonestSummary = rawSummary
		}
	} else {
		if rawSummary != "" {
			v.HonestSummary = rawSummary
		} else {
			v.HonestSummary = "Aguardando aprovação do usuário para continuar."
		}
	}

	if rep != nil && !rep.ShouldNotify && len(rep.Waiting) == 0 && !v.ShouldOverride && v.Outcome == "completed" {
		v.Outcome = "no_change"
	}

	// Constrói Proof estruturado obrigatório.
	modelUsed := ""
	tokensIn, tokensOut := 0, 0
	if res != nil {
		modelUsed = res.ModelUsed
		tokensIn = res.TokensIn
		tokensOut = res.TokensOut
	} else if rep != nil {
		modelUsed = rep.ModelUsed
	}
	v.Proof = map[string]any{
		"tools_used":     v.ToolsUsed,
		"verified_items": v.VerifiedItems,
		"model_used":     modelUsed,
		"tokens_in":      tokensIn,
		"tokens_out":     tokensOut,
	}
	if len(toolErrors) > 0 {
		v.Proof["tool_errors"] = toolErrors
	}
	return v
}

func routineRequiresExternalData(rt *Routine2, bot *domain.Bot) bool {
	if bot != nil {
		for _, a := range bot.Actions {
			if a.Policy == domain.ActionPolicyOff {
				continue
			}
			if !isNotifyOnlyTool(a.ActionKey) {
				return true
			}
		}
	}
	if rt != nil && rt.CompiledSpec != nil {
		if tks, ok := rt.CompiledSpec["bound_toolkits"].([]string); ok && len(tks) > 0 {
			return true
		}
		if raw, ok := rt.CompiledSpec["bound_toolkits"].([]any); ok && len(raw) > 0 {
			return true
		}
	}
	return false
}

func isNotifyOnlyTool(name string) bool {
	low := strings.ToLower(strings.TrimSpace(name))
	return low == "" || low == "notify" || low == "tgnotify"
}

func looksLikeAuthError(msg string) bool {
	return strings.Contains(msg, "oauth") ||
		strings.Contains(msg, "desconectad") ||
		strings.Contains(msg, "unauthorized") ||
		strings.Contains(msg, "token expir") ||
		strings.Contains(msg, "401")
}

func truncateVerifierStr(s string, max int) string {
	s = strings.TrimSpace(s)
	if len(s) <= max {
		return s
	}
	return s[:max] + "…"
}
