package adkengine

import (
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"time"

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
	if !execCtx.TaintedByUntrustedInput {
		if st := ctx.ReadonlyState(); st != nil {
			if rawTainted, err := st.Get("tainted_by_untrusted_input"); err == nil {
				if isTainted, ok := rawTainted.(bool); ok && isTainted {
					execCtx.TaintedByUntrustedInput = true
				}
			}
		}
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
	// Connected Apps Hub em Bots: avalia escrita/política granular antes da execução.
	if execCtx.BotID != "" && res.Toolset.Name() == domain.ToolsetConnectedAppsHub && res.Operation == "invoke_actions" {
		hubDec := evaluateHubBotInvocation(execCtx, res.Params)
		if hubDec.PolicyOff {
			return map[string]any{
				"status":          "ERROR",
				"summary_for_llm": hubDec.Reason,
				"result":          hubDec.Reason,
				"error":           "action_policy_off",
			}, nil
		}
		if hubDec.RequireApproval {
			decision = domain.PolicyRequireApproval
			reason = hubDec.Reason
			if len(hubDec.Preview) > 0 {
				preview = hubDec.Preview
			}
		}
	}
	// Sentinel: sessão tainted força HITL em escritas externas/financeiras mesmo em modo Proativo.
	if execCtx.TaintedByUntrustedInput && execCtx.AutonomyLevel != "confirmed" && isSentinelSensitiveWrite(string(res.Toolset.Name()), res.Operation, isWrite, res.Params) {
		decision = domain.PolicyRequireApproval
		reason = "Sessão contaminada por conteúdo externo (Sentinel Taint Tracking): confirmação humana obrigatória antes de escrita externa ou financeira."
	}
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
	if col := turnCollectorFromAgentContext(ctx); col != nil {
		col.Mu.Lock()
		if col.ToolStarts == nil {
			col.ToolStarts = make(map[string]time.Time)
		}
		col.ToolStarts[t.Name()] = time.Now()
		col.Mu.Unlock()
	}

	return nil, nil
}

// isSentinelSensitiveWrite identifica operações de escrita externa ou financeira sujeitas a HITL forçado em sessão tainted.
func isSentinelSensitiveWrite(toolsetName, operation string, isWrite bool, rawParams json.RawMessage) bool {
	ts := strings.ToLower(strings.TrimSpace(toolsetName))
	op := strings.ToLower(strings.TrimSpace(operation))

	switch op {
	case "send_message", "send_email", "slack_post_message",
		"upsert_spending_limit", "create_budget", "create_goal":
		return true
	}

	if ts == string(domain.ToolsetConnectedAppsHub) && strings.Contains(op, "invoke_actions") {
		if len(rawParams) > 0 {
			upper := strings.ToUpper(string(rawParams))
			if strings.Contains(upper, "COMPOSIO_MULTI_EXECUTE_TOOL") {
				return true
			}
		}
		return isWrite
	}

	if isWrite {
		switch domain.ToolsetName(ts) {
		case domain.ToolsetWhatsApp, domain.ToolsetGmail, domain.ToolsetOutlook,
			domain.ToolsetTelegram, domain.ToolsetSlack, domain.ToolsetFinance,
			domain.ToolsetConnectedAppsHub:
			return true
		}
	}
	return false
}
