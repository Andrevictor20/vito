package adkengine

import "github.com/andrevmp/vito/backend/internal/domain"

func encodeToolExecutionResultMap(res *domain.ToolExecutionResult, toolsetName, operation string) map[string]any {
	out := map[string]any{
		"status":                   res.Status,
		"summary_for_llm":          res.SummaryForLLM,
		"result":                   res.SummaryForLLM,
		"toolset_name":             toolsetName,
		"operation":                operation,
		"marks_context_as_tainted": res.MarksContextAsTainted,
		"taint_source_label":       res.TaintSourceLabel,
	}
	if res.RequiresConfirmation {
		out["requires_confirmation"] = true
	}
	if res.PendingConfirmationID != "" {
		out["pending_confirmation_id"] = res.PendingConfirmationID
	}
	if res.InputSchemaJSON != "" {
		out["input_schema_json"] = res.InputSchemaJSON
	}
	if len(res.Cards) > 0 {
		out["cards"] = res.Cards
	}
	if len(res.Sources) > 0 {
		out["sources"] = res.Sources
	}
	if res.Data != nil {
		out["_entity_data"] = res.Data
	}
	if operation != "" {
		out["_action_performed"] = operation
	}
	return out
}
