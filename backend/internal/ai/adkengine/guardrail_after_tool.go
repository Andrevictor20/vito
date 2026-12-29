package adkengine

import (
	"encoding/json"
	"strings"
	"time"

	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/tool"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
)

// AfterTool coleta ChatCards, SearchSources, marca Taint Tracking e grava AITrace no RingBuffer.
func (g *GuardrailPlugin) AfterTool(ctx agent.Context, t tool.Tool, args, result map[string]any, err error) (map[string]any, error) {
	if result == nil {
		return nil, nil
	}
	if status, _ := result["status"].(string); status == "AWAITING_USER_CONFIRMATION" {
		execCtx := buildToolExecutionContextFromAgent(ctx)
		return handleToolElicitationResult(ctx, g.confirmationGate, t, args, result, execCtx), nil
	}

	toolsetName, _ := result["toolset_name"].(string)
	if toolsetName == "" {
		toolsetName = t.Name()
	}
	operation, _ := result["operation"].(string)
	if operation == "" {
		operation = t.Name()
	}
	status, _ := result["status"].(string)
	if status == "" {
		if err != nil {
			status = "ERROR"
		} else {
			status = "COMPLETED"
		}
	}

	tainted, _ := result["marks_context_as_tainted"].(bool)
	taintSource, _ := result["taint_source_label"].(string)
	if !tainted {
		if inferredSource, ok := inferUntrustedTaintSource(toolsetName, operation); ok {
			tainted = true
			if taintSource == "" {
				taintSource = inferredSource
			}
		}
	}

	execCtx := buildToolExecutionContextFromAgent(ctx)
	if tainted {
		if g.scopeGuard != nil {
			g.scopeGuard.MarkTainted(ctx, execCtx.TurnID, taintSource)
		}
		if st := ctx.State(); st != nil {
			_ = st.Set("tainted_by_untrusted_input", true)
		}
	}

	if col := turnCollectorFromAgentContext(ctx); col != nil {
		var toolElapsedMs int64
		var hasToolStart bool
		col.Mu.Lock()
		if start, ok := col.ToolStarts[t.Name()]; ok {
			toolElapsedMs = time.Since(start).Milliseconds()
			delete(col.ToolStarts, t.Name())
			hasToolStart = true
		}
		if tainted {
			col.Tainted = true
		}
		col.ExecutedTools = append(col.ExecutedTools, domain.ExecutedTool{
			Tool:      toolsetName,
			Operation: operation,
			Status:    status,
		})
		if s, ok := result["summary_for_llm"].(string); ok && strings.TrimSpace(s) != "" {
			col.ToolSummaries = append(col.ToolSummaries, strings.TrimSpace(s))
		}
		if su, ok := result["summary_for_user"].(string); ok && strings.TrimSpace(su) != "" {
			col.ToolUserSummaries = append(col.ToolUserSummaries, strings.TrimSpace(su))
		}
		var hadCards bool
		if rawCards, ok := result["cards"]; ok && rawCards != nil {
			cards := decodeChatCards(rawCards)
			if len(cards) > 0 {
				hadCards = true
				col.AddCards(cards)
				waMsg, gmailMsg := extractMessageCards(cards)
				if waMsg != nil {
					col.WhatsAppMessage = waMsg
				}
				if gmailMsg != nil {
					col.GmailMessage = gmailMsg
				}
			}
		}
		if !hadCards {
			if card, ok := buildIntegrationFallbackCard(toolsetName, operation, status, result); ok {
				col.Cards = append(col.Cards, card)
			}
		}
		if rawSources, ok := result["sources"]; ok && rawSources != nil {
			if sources, ok := rawSources.([]domain.SearchSource); ok {
				col.Sources = append(col.Sources, sources...)
			}
		}
		if rawEntityData, ok := result["_entity_data"]; ok && rawEntityData != nil {
			actionOp, _ := result["_action_performed"].(string)
			if actionOp == "" {
				actionOp = operation
			}
			col.Entities.Merge(ExtractToolEntities(actionOp, rawEntityData))
		} else if actionOp, ok := result["_action_performed"].(string); ok && actionOp != "" {
			col.Entities.Merge(ExtractedToolEntities{ActionPerformed: actionOp})
		}
		col.Mu.Unlock()
		if hasToolStart {
			if meta := TurnExecutionMetaFromContext(ctx); meta != nil {
				meta.AddStageTiming("tools_ms", toolElapsedMs)
			}
		}
	}
	delete(result, "_entity_data")
	delete(result, "_action_performed")

	// Poda determinística de payloads JSON extensos de ferramentas externas antes de entrarem no histórico.
	if rawData, ok := result["data"]; ok && rawData != nil {
		if encoded, marshalErr := json.Marshal(rawData); marshalErr == nil && len(encoded) > 1200 {
			statusCode := 200
			if status == "ERROR" {
				statusCode = 500
			}
			after := ProcessAfterToolV2(toolsetName, statusCode, encoded)
			if len(after.PrunedJSON) > 0 && len(after.PrunedJSON) < len(encoded) {
				var pruned any
				if unmarshalErr := json.Unmarshal(after.PrunedJSON, &pruned); unmarshalErr == nil {
					result["data"] = pruned
				}
			}
		}
	}

	if g.traceRecorder != nil {
		meta := TurnExecutionMetaFromContext(ctx)
		provName, modName, credSrc, provKey, eff, fbReason := "", "", "server", "srv", "", ""
		var fbUsed bool
		if meta != nil {
			meta.Mu.Lock()
			provName = meta.ProviderUsed
			modName = meta.ModelUsed
			if meta.CredentialSource != "" {
				credSrc = meta.CredentialSource
			}
			if meta.ProviderKey != "" {
				provKey = meta.ProviderKey
			}
			eff = meta.Effort
			fbUsed = meta.FallbackUsed
			fbReason = meta.FallbackReason
			meta.Mu.Unlock()
		}
		g.traceRecorder.RecordAsync(ai.AITrace{
			UserID:            execCtx.UserID,
			ThreadID:          execCtx.ThreadID,
			TurnID:            execCtx.TurnID,
			Channel:           execCtx.Channel,
			AgentName:         ctx.AgentName(),
			TaskType:          ai.TaskToolUse,
			CredentialSource:  credSrc,
			ProviderKey:       provKey,
			Effort:            eff,
			ProviderName:      provName,
			ModelName:         modName,
			ToolsetCalled:     toolsetName,
			OperationCalled:   operation,
			FallbackTriggered: fbUsed,
			FallbackReason:    fbReason,
			TaintedTurn:       tainted,
			CreatedAt:         time.Now().UTC(),
		})
	}

	emitStepDone(ctx, t.Name(), args, result, err)

	return result, nil
}

// inferUntrustedTaintSource identifica retornos de fontes externas não-confiáveis para Taint Tracking Sentinel.
func inferUntrustedTaintSource(toolsetName, operation string) (string, bool) {
	ts := strings.ToLower(strings.TrimSpace(toolsetName))
	op := strings.ToLower(strings.TrimSpace(operation))
	if strings.HasPrefix(ts, "browser_") || strings.HasPrefix(op, "browser_") || ts == "browser_automation" {
		return "browser:" + op, true
	}
	switch op {
	case "web_reader", "web_read_page", "web_search", "web_deep_research":
		return "web:" + op, true
	}
	switch ts {
	case "web_reader", "web_read_page", "web_search", "web_deep_research":
		return "web:" + ts, true
	case "whatsapp":
		if strings.Contains(op, "search_messages") || strings.Contains(op, "recent_chats") {
			return "whatsapp:" + op, true
		}
	case "gmail", "outlook":
		if !strings.Contains(op, "send") && !strings.Contains(op, "draft") {
			return ts + ":" + op, true
		}
	case "telegram", "slack":
		if strings.Contains(op, "read") || strings.Contains(op, "list") || strings.Contains(op, "search") || strings.Contains(op, "get") || strings.Contains(op, "history") || strings.Contains(op, "recent") {
			return ts + ":" + op, true
		}
	case "connected_apps_hub":
		if strings.Contains(op, "invoke_actions") {
			return "connected_apps_hub:invoke_actions", true
		}
	}
	if strings.Contains(op, "hub_invoke_actions") || strings.Contains(ts, "hub_invoke_actions") {
		return "connected_apps_hub:invoke_actions", true
	}
	return "", false
}
