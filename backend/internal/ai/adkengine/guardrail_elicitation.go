package adkengine

import (
	"context"
	"encoding/json"
	"log"
	"strings"

	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/tool"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service"
)

func isBlockedInWhatsAppPublicDirect(execCtx *domain.ToolExecutionContext, tsName domain.ToolsetName) bool {
	if execCtx == nil || !strings.EqualFold(strings.TrimSpace(execCtx.Channel), "whatsapp") {
		return false
	}
	if execCtx.WhatsAppPrivateScope {
		return false
	}
	switch tsName {
	case domain.ToolsetConnectedAppsHub,
		domain.ToolsetTelegram,
		domain.ToolsetNotion,
		domain.ToolsetLinear,
		domain.ToolsetSlack,
		domain.ToolsetMapsCommute,
		domain.ToolsetOutlook,
		domain.ToolsetTrello,
		domain.ToolsetGoogleWorkspace:
		return true
	default:
		return false
	}
}

func evaluateParameterAwareScope(
	ctx context.Context,
	scopeGuard domain.ScopeGuard,
	execCtx *domain.ToolExecutionContext,
	operation string,
	isWrite bool,
	rawParams json.RawMessage,
) (domain.PolicyDecision, string) {
	if scopeGuard == nil {
		return domain.PolicyAllow, ""
	}
	if pa, ok := scopeGuard.(domain.ParameterAwareScopeGuard); ok {
		return pa.EvaluateAction(ctx, execCtx, operation, isWrite, rawParams)
	}
	allowed, reason := scopeGuard.CanExecute(ctx, execCtx, operation, isWrite)
	if allowed {
		return domain.PolicyAllow, reason
	}
	return domain.PolicyRequireApproval, reason
}

// handleToolElicitationResult persiste uma elicitação mid-tool no SQLite quando a própria ferramenta
// retorna status AWAITING_USER_CONFIRMATION (ex.: faltam campos ou escrita via connected_apps_hub).
func handleToolElicitationResult(
	ctx agent.Context,
	gate *service.ConfirmationGateService,
	t tool.Tool,
	args, result map[string]any,
	execCtx *domain.ToolExecutionContext,
) map[string]any {
	if result == nil {
		return nil
	}
	toolsetName, _ := result["toolset_name"].(string)
	if toolsetName == "" {
		toolsetName = t.Name()
	}
	operation, _ := result["operation"].(string)
	if operation == "" {
		operation = t.Name()
	}
	inputSchemaJSON, _ := result["input_schema_json"].(string)
	summary, _ := result["summary_for_llm"].(string)
	if summary == "" {
		summary = "Preciso de mais alguns detalhes para continuar esta ação."
	}

	pendingID, _ := result["pending_confirmation_id"].(string)
	if pendingID == "" && gate != nil && execCtx != nil {
		argsBytes, _ := json.Marshal(args)
		previewBytes, _ := json.Marshal(map[string]any{
			"title":   summary,
			"summary": summary,
			"data":    result["_entity_data"],
		})
		p, err := gate.CreatePending(ctx, &service.CreatePendingRequest{
			UserID:          execCtx.UserID,
			ThreadID:        execCtx.ThreadID,
			Channel:         execCtx.Channel,
			ToolsetName:     toolsetName,
			Operation:       operation,
			ArgumentsJSON:   string(argsBytes),
			PreviewJSON:     string(previewBytes),
			InputSchemaJSON: inputSchemaJSON,
			TaintedContext:  execCtx.TaintedByUntrustedInput,
		})
		if err != nil {
			log.Printf("⚠️ [GuardrailPlugin] falha ao persistir elicitação (%s.%s): %v", toolsetName, operation, err)
		} else if p != nil {
			pendingID = p.ID
			result["pending_confirmation_id"] = pendingID
		}
	}

	var schemaMap map[string]any
	if inputSchemaJSON != "" {
		_ = json.Unmarshal([]byte(inputSchemaJSON), &schemaMap)
	}

	card := domain.ChatCard{
		ID:          pendingID,
		Type:        "confirm",
		Title:       "Confirmar ou completar ação",
		Subtitle:    summary,
		ActionLabel: "Confirmar",
		ActionValue: pendingID,
		Confirm:     true,
		Dismiss:     true,
		InputSchema: schemaMap,
	}

	if col := turnCollectorFromAgentContext(ctx); col != nil {
		col.Mu.Lock()
		col.RequiresConfirmation = true
		col.PendingConfirmationID = pendingID
		col.SuspendedPromptText = summary
		col.Cards = append(col.Cards, card)
		col.ExecutedTools = append(col.ExecutedTools, domain.ExecutedTool{
			Tool:      toolsetName,
			Operation: operation,
			Status:    "AWAITING_USER_CONFIRMATION",
		})
		col.Mu.Unlock()
	}

	if actions := ctx.Actions(); actions != nil {
		actions.SkipSummarization = true
	}
	return result
}
