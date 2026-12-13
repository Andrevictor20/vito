package adkengine

import (
	"fmt"
	"strings"
)

// MaxSilentToolRepairRetries define o máximo de retentativas silenciosas permitidas para auto-reparo de parâmetros.
const MaxSilentToolRepairRetries = 2

// ToolValidationResult resume a checagem estrutural dos argumentos antes de chamar a tool.
type ToolValidationResult struct {
	Valid         bool
	MissingFields []string
	Hint          string
}

// DisambiguationCandidate representa uma entidade candidata encontrada antes de agir.
type DisambiguationCandidate struct {
	ID     string
	Label  string
	Detail string
}

var requiredToolFields = map[string][]string{
	"create_event":         {"title", "start_time"},
	"delete_event":         {"event_id"},
	"create_todo":          {"title"},
	"complete_todo":        {"todo_id"},
	"delete_todo":          {"todo_id"},
	"send_message":         {"recipient", "message"},
	"send_email":           {"to", "subject", "body"},
	"read_page":            {"url"},
	"open":                 {"url"},
	"gdocs_create":         {"title"},
	"gsheets_update_range": {"spreadsheet_id", "range"},
	"calculate":            {"expression"},
	"weather":              {"location"},
}

// ValidateToolArgs valida parâmetros obrigatórios e evita execução com campos vazios ou omitidos.
func ValidateToolArgs(operation string, args map[string]any) ToolValidationResult {
	reqFields, ok := requiredToolFields[strings.TrimSpace(operation)]
	if !ok || len(reqFields) == 0 {
		return ToolValidationResult{Valid: true}
	}

	var missing []string
	for _, field := range reqFields {
		val, exists := args[field]
		if !exists || val == nil || strings.TrimSpace(fmt.Sprintf("%v", val)) == "" {
			missing = append(missing, field)
		}
	}
	if len(missing) == 0 {
		return ToolValidationResult{Valid: true}
	}

	return ToolValidationResult{
		Valid:         false,
		MissingFields: missing,
		Hint: fmt.Sprintf(
			"Parâmetros obrigatórios ausentes para '%s': %s. Corrija usando informações já fornecidas pelo usuário ou faça uma pergunta objetiva em português sem inventar valores.",
			operation,
			strings.Join(missing, ", "),
		),
	}
}

// BuildToolRepairResponse devolve erro estruturado ao modelo para auto-reparo silencioso (1–2 retries).
func BuildToolRepairResponse(operation string, res ToolValidationResult, attempt int) map[string]any {
	retryable := attempt <= MaxSilentToolRepairRetries
	return map[string]any{
		"status":          "VALIDATION_ERROR",
		"operation":       operation,
		"retryable":       retryable,
		"attempt":         attempt,
		"max_retries":     MaxSilentToolRepairRetries,
		"missing_fields":  res.MissingFields,
		"hint":            res.Hint,
		"summary_for_llm": res.Hint,
	}
}

// BuildDisambiguationPrompt gera pergunta curta com opções numeradas quando há múltiplos candidatos.
func BuildDisambiguationPrompt(entityType string, candidates []DisambiguationCandidate) (string, bool) {
	if len(candidates) < 2 {
		return "", false
	}
	limit := len(candidates)
	if limit > 5 {
		limit = 5
	}
	var sb strings.Builder
	sb.WriteString(fmt.Sprintf("Encontrei %d opções para %s. Qual delas você prefere?\n", limit, entityType))
	for i := 0; i < limit; i++ {
		c := candidates[i]
		if strings.TrimSpace(c.Detail) != "" {
			sb.WriteString(fmt.Sprintf("%d. %s (%s)\n", i+1, c.Label, c.Detail))
		} else {
			sb.WriteString(fmt.Sprintf("%d. %s\n", i+1, c.Label))
		}
	}
	return strings.TrimSpace(sb.String()), true
}
