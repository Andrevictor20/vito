package fastpath

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func (r *Router) handleFinanceRoute(
	ctx context.Context,
	execCtx *domain.ToolExecutionContext,
	route string,
	msg string,
) (*domain.UnifiedAssistantResponse, bool) {
	switch route {
	case "fast_finance_summary":
		paramsMap := map[string]any{"period": "current_month"}
		lower := strings.ToLower(msg)
		if strings.Contains(lower, "safe-to-spend") || strings.Contains(lower, "gastar livre") || strings.Contains(lower, "saldo livre") {
			paramsMap["period"] = "safe_to_spend"
		}
		if cat := inferFinanceCategory(lower); cat != "" {
			paramsMap["category"] = cat
		}
		params, _ := json.Marshal(paramsMap)
		res, ok := r.executeToolset(ctx, execCtx, domain.ToolsetFinance, "get_summary", params, false)
		if !ok {
			return nil, false
		}
		return buildFastResponse(domain.ToolsetFinance, "get_summary", res), true

	case "fast_finance_cards":
		res, ok := r.executeToolset(ctx, execCtx, domain.ToolsetFinance, "get_cards", []byte(`{}`), false)
		if !ok {
			return nil, false
		}
		return buildFastResponse(domain.ToolsetFinance, "get_cards", res), true

	case "fast_finance_limits":
		res, ok := r.executeToolset(ctx, execCtx, domain.ToolsetFinance, "get_spending_limits_status", []byte(`{}`), false)
		if !ok {
			return nil, false
		}
		return buildFastResponse(domain.ToolsetFinance, "get_spending_limits_status", res), true

	default:
		return nil, false
	}
}

func inferFinanceCategory(lower string) string {
	switch {
	case strings.Contains(lower, "ifood") || strings.Contains(lower, "alimenta") || strings.Contains(lower, "restaurante"):
		return "food"
	case strings.Contains(lower, "mercado"):
		return "groceries"
	case strings.Contains(lower, "uber") || strings.Contains(lower, "transporte"):
		return "transport"
	case strings.Contains(lower, "farmácia") || strings.Contains(lower, "farmacia"):
		return "health"
	case strings.Contains(lower, "assinatura"):
		return "subscriptions"
	case strings.Contains(lower, "lazer"):
		return "leisure"
	default:
		return ""
	}
}
