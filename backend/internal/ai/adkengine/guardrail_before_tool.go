package adkengine

import (
	"encoding/json"
	"fmt"
	"log"

	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/tool"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service"
)

// BeforeTool intercepta toda chamada de ferramenta aplicando ScopeGuard (Taint Tracking) e ConfirmationGate HITL.
func (g *GuardrailPlugin) BeforeTool(ctx agent.Context, t tool.Tool, args map[string]any) (map[string]any, error) {
	if g.bridge == nil {
		return nil, nil
	}

	res, ok := ResolveMacroOrAtomicCall(g.bridge, t.Name(), args)
	if !ok || res == nil {
		return nil, nil
	}

	var parsedArgs map[string]any
	if len(res.Params) > 0 {
		_ = json.Unmarshal(res.Params, &parsedArgs)
	}
	if valRes := ValidateToolArgs(res.Operation, parsedArgs); !valRes.Valid {
		attempt := 1
		if col := turnCollectorFromAgentContext(ctx); col != nil {
			col.Mu.Lock()
			if col.RepairAttempts == nil {
				col.RepairAttempts = make(map[string]int)
			}
			col.RepairAttempts[res.Operation]++
			attempt = col.RepairAttempts[res.Operation]
			col.Mu.Unlock()
		}
		return BuildToolRepairResponse(res.Operation, valRes, attempt), nil
	}

	execCtx := buildToolExecutionContextFromAgent(ctx)
	if isBlockedInWhatsAppPublicDirect(execCtx, res.Toolset.Name()) {
		msg := "Acesso negado: integrações pessoais e corporativas não podem ser acessadas em conversas WhatsApp com terceiros (WhatsAppPrivateScope=false)."
		return map[string]any{
			"status":          "ERROR",
			"summary_for_llm": msg,
			"result":          msg,
			"error":           "whatsapp_private_scope_required",
		}, nil
	}
	if col := turnCollectorFromAgentContext(ctx); col != nil {
		col.Mu.Lock()
		if col.Tainted {
			execCtx.TaintedByUntrustedInput = true
		}
		col.Mu.Unlock()
	}

	isWrite, _, preview := res.Toolset.IsWriteOperation(res.Operation, res.Params)

	// Política específica de Bot: 'off' retorna erro explicativo imediato ao modelo sem abrir HITL
	if execCtx.BotID != "" && len(execCtx.ActionPolicies) > 0 {
		spec, hasSpec := g.bridge.SpecForTool(t.Name())
		var pol domain.ActionPolicy
		hasPol := false
		if hasSpec {
			pol, hasPol = lookupActionPolicy(execCtx.ActionPolicies, spec.ActionKey)
		}
		if !hasPol {
			pol, hasPol = execCtx.ActionPolicies[res.Operation]
		}
		if hasPol && pol == domain.ActionPolicyOff {
			msg := fmt.Sprintf("A ação '%s' está desligada para este bot. Não é possível executá-la sem que o usuário a habilite nas Ações do bot.", res.Operation)
			return map[string]any{
				"status":          "ERROR",
				"summary_for_llm": msg,
				"result":          msg,
				"error":           "action_policy_off",
			}, nil
		}
	}

	decision, reason := evaluateParameterAwareScope(ctx, g.scopeGuard, execCtx, res.Operation, isWrite, res.Params)
	if decision == domain.PolicyDeny {
		msg := fmt.Sprintf("A ação '%s' foi bloqueada pela política de segurança: %s", res.Operation, reason)
		return map[string]any{
			"status":          "ERROR",
			"summary_for_llm": msg,
			"result":          msg,
			"error":           "action_policy_denied",
		}, nil
	}

	if decision != domain.PolicyAllow {
		if enricher, ok := res.Toolset.(domain.PreviewEnricher); ok {
			preview = enricher.EnrichPreview(ctx, execCtx, res.Operation, preview)
		}
		var pendingID string
		if g.confirmationGate != nil {
			previewBytes, _ := json.Marshal(preview)
			argsJSON := enrichPendingArgsWithBotID(res.Params, execCtx.BotID)
			p, err := g.confirmationGate.CreatePending(ctx, &service.CreatePendingRequest{
				UserID:         execCtx.UserID,
				ThreadID:       execCtx.ThreadID,
				Channel:        execCtx.Channel,
				ToolsetName:    string(res.Toolset.Name()),
				Operation:      res.Operation,
				ArgumentsJSON:  argsJSON,
				PreviewJSON:    string(previewBytes),
				TaintedContext: execCtx.TaintedByUntrustedInput,
			})
			if err != nil {
				log.Printf("⚠️ [GuardrailPlugin] falha ao criar pending_confirmation (%s.%s): %v", res.Toolset.Name(), res.Operation, err)
			} else if p != nil {
				pendingID = p.ID
			}
		}

		promptText, card, waMsg, gmMsg := FormatSuspendedAction(res.Operation, pendingID, reason, preview)
		if col := turnCollectorFromAgentContext(ctx); col != nil {
			col.Mu.Lock()
			col.RequiresConfirmation = true
			col.PendingConfirmationID = pendingID
			col.SuspendedPromptText = promptText
			col.Cards = append(col.Cards, card)
			col.ExecutedTools = append(col.ExecutedTools, domain.ExecutedTool{
				Tool:      string(res.Toolset.Name()),
				Operation: res.Operation,
				Status:    "AWAITING_USER_CONFIRMATION",
			})
			if waMsg != nil {
				col.WhatsAppMessage = waMsg
			}
			if gmMsg != nil {
				col.GmailMessage = gmMsg
			}
			col.Mu.Unlock()
		}

		if actions := ctx.Actions(); actions != nil {
			actions.SkipSummarization = true
		}

		return map[string]any{
			"status":                  "AWAITING_USER_CONFIRMATION",
			"summary_for_llm":         promptText,
			"result":                  promptText,
			"pending_confirmation_id": pendingID,
		}, nil
	}

	emitStepStart(ctx, t.Name(), args)

	return nil, nil
}
