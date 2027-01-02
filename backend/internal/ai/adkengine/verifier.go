package adkengine

import (
	"context"
	"fmt"
	"strings"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// VerificationResult resume a checagem pós-execução antes de entregar a resposta final ao usuário.
type VerificationResult struct {
	Passed              bool     `json:"passed"`
	Discrepancies       []string `json:"discrepancies,omitempty"`
	CorrectedAnswer     string   `json:"corrected_answer,omitempty"`
	MissingWriteActions []string `json:"missing_write_actions,omitempty"`
}

type writeClaimRule struct {
	claimCues   []string
	writeOps    []string
	actionLabel string
}

var writeClaimRules = []writeClaimRule{
	{
		claimCues:   []string{"agendei", "evento criado", "marquei a reunião", "marquei o compromisso", "reunião agendada", "compromisso agendado"},
		writeOps:    []string{"create_event", "update_event", "create_booking_link"},
		actionLabel: "agendamento na agenda",
	},
	{
		claimCues:   []string{"criei a tarefa", "tarefa criada", "adicionei a tarefa", "concluí a tarefa", "tarefa concluída", "lembrete criado"},
		writeOps:    []string{"create_todo", "update_todo", "complete_todo", "util_quick_reminder"},
		actionLabel: "alteração de tarefa/lembrete",
	},
	{
		claimCues:   []string{"enviei a mensagem", "mensagem enviada", "enviei o whatsapp", "whatsapp enviado"},
		writeOps:    []string{"send_message"},
		actionLabel: "envio de mensagem",
	},
	{
		claimCues:   []string{"enviei o e-mail", "enviei o email", "e-mail enviado", "email enviado"},
		writeOps:    []string{"send_email", "create_draft"},
		actionLabel: "envio de e-mail",
	},
	{
		claimCues: []string{
			"criei o bot", "bot criado", "bot removido", "bot excluído",
			"criei a rotina", "rotina criada", "rotina configurada", "rotina de monitoramento",
			"configurada para rodar", "ativei a rotina", "rotina ativada",
			"rotina atualizada", "rotina removida", "rotina excluída", "rotina pausada",
		},
		writeOps:    []string{"create_bot", "create_trigger", "update_routine", "delete_bot", "delete_trigger"},
		actionLabel: "criação/alteração de rotina",
	},
	{
		claimCues:   []string{"exclui o", "excluí o", "removi o", "apaguei o", "item excluído", "evento cancelado"},
		writeOps:    []string{"delete_event", "delete_events_batch", "delete_todo", "delete_trigger"},
		actionLabel: "exclusão",
	},
}

// VerifyTurnOutcome audita a resposta final contra as ferramentas realmente executadas no turno (M6 / MLY-15).
func VerifyTurnOutcome(
	req domain.UnifiedAssistantRequest,
	plan *ExecutionPlan,
	executedTools []domain.ExecutedTool,
	requiresConf bool,
	finalAnswer string,
) VerificationResult {
	return VerifyTurnOutcomeWithEvidence(req, plan, executedTools, nil, requiresConf, finalAnswer)
}

// VerifyTurnOutcomeWithEvidence audita a resposta final usando as ferramentas executadas e as evidências (resumos) retornadas por elas.
func VerifyTurnOutcomeWithEvidence(
	req domain.UnifiedAssistantRequest,
	plan *ExecutionPlan,
	executedTools []domain.ExecutedTool,
	toolSummaries []string,
	requiresConf bool,
	finalAnswer string,
) VerificationResult {
	if requiresConf {
		return VerificationResult{Passed: true}
	}

	trimmed := strings.TrimSpace(finalAnswer)
	if trimmed == "" {
		return VerificationResult{Passed: true}
	}

	lowerAnswer := strings.ToLower(trimmed)
	completedOps := make(map[string]bool)
	var failedTools []string

	for _, et := range executedTools {
		op := strings.ToLower(strings.TrimSpace(et.Operation))
		status := strings.ToUpper(strings.TrimSpace(et.Status))
		if status == "COMPLETED" || status == "SUCCESS" || status == "OK" {
			if op != "" {
				completedOps[op] = true
			}
		}
	}

	for _, et := range executedTools {
		op := strings.ToLower(strings.TrimSpace(et.Operation))
		toolName := strings.ToLower(strings.TrimSpace(et.Tool))
		status := strings.ToUpper(strings.TrimSpace(et.Status))
		if status == "ERROR" || status == "FAILED" {
			if completedOps["invoke_actions"] && isVaultOnlyToolName(op, toolName) {
				continue
			}
			label := et.Operation
			if label == "" {
				label = et.Tool
			}
			failedTools = append(failedTools, label)
		}
	}

	var discrepancies []string
	var missingWrites []string

	for _, rule := range writeClaimRules {
		if !containsUnnegatedCue(lowerAnswer, rule.claimCues) {
			continue
		}
		matchedOp := false
		for _, op := range rule.writeOps {
			if completedOps[op] {
				matchedOp = true
				break
			}
		}
		if !matchedOp {
			missingWrites = append(missingWrites, rule.actionLabel)
			discrepancies = append(discrepancies, fmt.Sprintf("Resposta sugeriu %s, mas nenhuma ferramenta de escrita correspondente concluiu neste turno.", rule.actionLabel))
		}
	}

	if len(failedTools) > 0 {
		discrepancies = append(discrepancies, fmt.Sprintf("Ferramenta(s) com falha durante a execução: %s.", strings.Join(failedTools, ", ")))
	}

	if claimsMeetLink(lowerAnswer) && !hasRealMeetURLInTools(executedTools, toolSummaries) {
		discrepancies = append(discrepancies, "Resposta mencionou link do Google Meet, mas nenhuma ferramenta do turno retornou URL meet.google.com real.")
	}

	if isMostlyEnglish(lowerAnswer) {
		discrepancies = append(discrepancies, "Resposta gerada majoritariamente em inglês; o idioma obrigatório do Vito é Português (PT-BR).")
	}

	if plan != nil && plan.MultiStep && len(executedTools) == 0 && len(missingWrites) > 0 {
		discrepancies = append(discrepancies, "Plano multi-etapa exigia execução de ferramenta antes da confirmação.")
	}

	if len(discrepancies) == 0 {
		return VerificationResult{Passed: true}
	}

	var correction strings.Builder
	if len(missingWrites) > 0 {
		correction.WriteString("Aviso de verificação: nenhuma ação de ")
		correction.WriteString(strings.Join(missingWrites, ", "))
		correction.WriteString(" foi executada neste turno. ")
		correction.WriteString(trimmed)
	} else {
		correction.WriteString(trimmed)
	}
	if len(failedTools) > 0 {
		correction.WriteString(fmt.Sprintf("\n\n(Observação: a etapa `%s` retornou erro e não foi concluída.)", strings.Join(failedTools, ", ")))
	}

	return VerificationResult{
		Passed:              false,
		Discrepancies:       discrepancies,
		CorrectedAnswer:     strings.TrimSpace(correction.String()),
		MissingWriteActions: missingWrites,
	}
}

func isVaultOnlyToolName(op, toolName string) bool {
	for _, prefix := range []string{"trello_", "slack_", "linear_", "notion_", "outlook_"} {
		if strings.HasPrefix(op, prefix) || strings.HasPrefix(toolName, prefix) {
			return true
		}
	}
	return false
}

// SelfCorrectVerifiedAnswer tenta 1 reescrita factual curta via LLM quando o Verifier detecta
// discrepância ou falsa confirmação; se a reescrita ainda falhar ou o LLM indisponível, usa o fallback seguro.
func SelfCorrectVerifiedAnswer(
	ctx context.Context,
	llm model.LLM,
	req domain.UnifiedAssistantRequest,
	executedTools []domain.ExecutedTool,
	verRes VerificationResult,
	originalAnswer string,
) string {
	return SelfCorrectVerifiedAnswerWithEvidence(ctx, llm, req, executedTools, nil, verRes, originalAnswer)
}

// SelfCorrectVerifiedAnswerWithEvidence tenta 1 reescrita factual curta validando a nova resposta com as evidências das tools.
func SelfCorrectVerifiedAnswerWithEvidence(
	ctx context.Context,
	llm model.LLM,
	req domain.UnifiedAssistantRequest,
	executedTools []domain.ExecutedTool,
	toolSummaries []string,
	verRes VerificationResult,
	originalAnswer string,
) string {
	if verRes.Passed {
		return originalAnswer
	}
	fallback := strings.TrimSpace(verRes.CorrectedAnswer)
	if fallback == "" {
		fallback = strings.TrimSpace(originalAnswer)
	}
	if llm == nil || len(verRes.Discrepancies) == 0 {
		return fallback
	}

	var toolSummary []string
	for _, et := range executedTools {
		toolSummary = append(toolSummary, fmt.Sprintf("%s.%s=%s", et.Tool, et.Operation, et.Status))
	}
	toolsLine := "nenhuma ferramenta executada"
	if len(toolSummary) > 0 {
		toolsLine = strings.Join(toolSummary, ", ")
	}

	prompt := fmt.Sprintf(
		"Pedido original: %s\nFerramentas executadas: %s\nDiscrepâncias detectadas: %s\nResposta anterior: %s\n\nReescreva a resposta em português do Brasil de forma 100%% factual, SEM afirmar que concluiu ações não executadas e informando claramente o que falta ou falhou.",
		strings.TrimSpace(req.Message),
		toolsLine,
		strings.Join(verRes.Discrepancies, " | "),
		strings.TrimSpace(originalAnswer),
	)
	llmReq := &model.LLMRequest{
		Config: &genai.GenerateContentConfig{
			SystemInstruction: genai.NewContentFromText("Você é o verificador factual do Vito. Nunca confirme ações não executadas.", "system"),
		},
		Contents: []*genai.Content{
			genai.NewContentFromText(prompt, genai.RoleUser),
		},
	}

	var parts []string
	for resp, err := range llm.GenerateContent(ctx, llmReq, false) {
		if err != nil || resp == nil || resp.Content == nil {
			continue
		}
		for _, p := range resp.Content.Parts {
			if p != nil && !p.Thought && strings.TrimSpace(p.Text) != "" {
				parts = append(parts, strings.TrimSpace(p.Text))
			}
		}
	}
	candidate := strings.TrimSpace(strings.Join(parts, "\n"))
	if candidate == "" {
		return fallback
	}
	recheck := VerifyTurnOutcomeWithEvidence(req, nil, executedTools, toolSummaries, false, candidate)
	if !recheck.Passed {
		return fallback
	}
	return candidate
}

func claimsMeetLink(lower string) bool {
	return containsUnnegatedCue(lower, []string{
		"meet.google.com",
		"link do meet",
		"link gerado",
		"sala do google meet",
		"sala gerada",
		"sala criada",
		"meet gerada",
		"meet criado",
	})
}

func hasRealMeetURLInTools(_ []domain.ExecutedTool, toolSummaries []string) bool {
	for _, s := range toolSummaries {
		if strings.Contains(strings.ToLower(s), "meet.google.com/") {
			return true
		}
	}
	return false
}

func isMostlyEnglish(lower string) bool {
	words := strings.FieldsFunc(lower, func(r rune) bool {
		return (r < 'a' || r > 'z') && (r < 'à' || r > 'ÿ')
	})
	if len(words) < 6 {
		return false
	}
	enStops := map[string]bool{
		"the": true, "and": true, "you": true, "your": true, "have": true,
		"with": true, "that": true, "this": true, "from": true, "will": true,
		"would": true, "could": true, "should": true, "here": true, "please": true,
		"can": true, "for": true, "are": true, "is": true, "was": true,
	}
	ptStops := map[string]bool{
		"que": true, "para": true, "com": true, "uma": true, "por": true,
		"não": true, "nao": true, "você": true, "voce": true, "seu": true,
		"sua": true, "isso": true, "está": true, "esta": true, "foi": true,
		"mas": true, "como": true, "mais": true, "dos": true, "das": true,
	}
	enCount, ptCount := 0, 0
	for _, w := range words {
		if enStops[w] {
			enCount++
		}
		if ptStops[w] {
			ptCount++
		}
	}
	return enCount >= 3 && enCount > ptCount*2
}

func containsUnnegatedCue(lower string, cues []string) bool {
	negations := []string{"não ", "nao ", "nunca ", "jamais ", "sem "}
	for _, cue := range cues {
		idx := 0
		for {
			pos := strings.Index(lower[idx:], cue)
			if pos == -1 {
				break
			}
			absPos := idx + pos
			prefixStart := absPos - 16
			if prefixStart < 0 {
				prefixStart = 0
			}
			prefix := lower[prefixStart:absPos]
			negated := false
			for _, neg := range negations {
				if strings.Contains(prefix, neg) {
					negated = true
					break
				}
			}
			if !negated {
				return true
			}
			idx = absPos + len(cue)
		}
	}
	return false
}
