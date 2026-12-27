package adkengine

import (
	"regexp"
	"strings"
)

var (
	reUUIDNoise = regexp.MustCompile(`\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b`)
	reRawSpaces = regexp.MustCompile(`\s+`)

	toolTermReplacer = strings.NewReplacer(
		"Safe-to-Spend", "disponível por dia",
		"safe-to-spend", "disponível por dia",
		"Safe to Spend", "disponível por dia",
		"COMPOSIO_MULTI_EXECUTE_TOOL", "ação em app conectado",
		"Taint Tracking", "verificação de segurança",
		"taint tracking", "verificação de segurança",
		"toolkit", "integração",
		" tasks ", " tarefas ",
		" task ", " tarefa ",
	)
)

// DistillToolOutputForLLM limpa UUIDs, excesso de espaço e jargões em inglês antes de expor ao LLM.
func DistillToolOutputForLLM(raw string, maxChars int) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	s = reUUIDNoise.ReplaceAllString(s, "")
	s = toolTermReplacer.Replace(" " + s + " ")
	s = strings.TrimSpace(reRawSpaces.ReplaceAllString(s, " "))
	if maxChars > 0 && len(s) > maxChars {
		return strings.TrimSpace(s[:maxChars]) + "…"
	}
	return s
}

// BuildRollingSummaryDirective orienta o LLM a priorizar fatos, decisões e pendências em conversas longas (> 8 turnos).
func BuildRollingSummaryDirective(turnCount int) string {
	if turnCount < 8 {
		return ""
	}
	return "### MEMÓRIA COMPACTADA DA CONVERSA\n- Conversa longa detectada: mantenha foco nos fatos concretos, decisões já tomadas e pendências em aberto dos turnos anteriores, sem repetir explicações antigas."
}
