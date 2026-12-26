package finance

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func (t *FinanceToolset) execV2Op(ctx context.Context, userID, op string, rawParams json.RawMessage, isVoice bool) (*domain.ToolExecutionResult, error) {
	if t.adkV2 == nil {
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: "Reconciliador financeiro v2 não inicializado neste ambiente.",
		}, nil
	}
	now := time.Now().UTC()

	switch op {
	case "finance_get_pulse":
		res, err := t.adkV2.GetPulse(ctx, userID, now)
		if err != nil {
			return nil, err
		}
		summary := fmt.Sprintf(
			"Saldo livre real: %s (em conta %s, faturas abertas %s). Gasto no mês: %s, ritmo diário: %s.",
			formatCentsBRL(res.FreeBalanceCents),
			formatCentsBRL(res.TotalBankCents),
			formatCentsBRL(res.TotalOpenBillCents),
			formatCentsBRL(res.SpentMonthCents),
			formatCentsBRL(res.DailyPaceCents),
		)
		if isVoice {
			summary = fmt.Sprintf("Seu saldo livre estimado é %s, no ritmo de %s por dia.", formatCentsBRL(res.FreeBalanceCents), formatCentsBRL(res.DailyPaceCents))
		}
		return &domain.ToolExecutionResult{Status: "COMPLETED", Data: res, SummaryForLLM: summary}, nil

	case "finance_query":
		var f FinanceQueryFilters
		_ = json.Unmarshal(rawParams, &f)
		rows, err := t.adkV2.Query(ctx, userID, f)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          rows,
			SummaryForLLM: fmt.Sprintf("Consulta retornou %d agrupamentos financeiros (transferências internas e pagamentos de fatura excluídos).", len(rows)),
		}, nil

	case "finance_simulate_purchase":
		var req struct {
			AmountCents  int64  `json:"amount_cents"`
			Installments int    `json:"installments"`
			Store        string `json:"store"`
		}
		_ = json.Unmarshal(rawParams, &req)
		sim, err := t.adkV2.SimulatePurchase(ctx, userID, req.AmountCents, req.Installments, req.Store, now)
		if err != nil {
			return nil, err
		}
		fitTxt := "cabe com folga no saldo livre"
		if !sim.FitsComfortably {
			fitTxt = "aperta o saldo livre estimado"
		}
		return &domain.ToolExecutionResult{
			Status: "COMPLETED",
			Data:   sim,
			SummaryForLLM: fmt.Sprintf(
				"Compra de %s em %dx de %s: %s. Cartão recomendado: %s (%s).",
				formatCentsBRL(sim.AmountCents),
				sim.Installments,
				formatCentsBRL(sim.InstallmentAmountCents),
				fitTxt,
				sim.RecommendedCard,
				sim.RecommendedReason,
			),
		}, nil

	case "finance_get_obligations":
		var req struct {
			Days int `json:"days"`
		}
		_ = json.Unmarshal(rawParams, &req)
		obs, err := t.adkV2.GetObligations(ctx, userID, req.Days, now)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          obs,
			SummaryForLLM: fmt.Sprintf("%d obrigações previstas nos próximos dias (faturas, boletos e assinaturas deduplicados).", len(obs)),
		}, nil

	case "finance_explain_spike":
		var req struct {
			FromDate string `json:"from_date"`
			ToDate   string `json:"to_date"`
		}
		_ = json.Unmarshal(rawParams, &req)
		if req.FromDate == "" {
			req.FromDate = now.AddDate(0, 0, -30).Format(time.RFC3339)
		}
		if req.ToDate == "" {
			req.ToDate = now.Format(time.RFC3339)
		}
		spikes, err := t.adkV2.ExplainSpike(ctx, userID, req.FromDate, req.ToDate)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          spikes,
			SummaryForLLM: fmt.Sprintf("Identificados %d lançamentos acima do desvio-padrão no período.", len(spikes)),
		}, nil

	case "finance_upsert_rule":
		var req struct {
			MatchType     string `json:"match_type"`
			MatchValue    string `json:"match_value"`
			SetCategoryPT string `json:"category_pt"`
			SetFlowType   string `json:"flow_type"`
			IsRecurring   *bool  `json:"is_recurring"`
			Note          string `json:"note"`
		}
		_ = json.Unmarshal(rawParams, &req)
		id, recRes, err := t.adkV2.UpsertRule(ctx, userID, FinanceRule{
			MatchType:      req.MatchType,
			MatchValue:     req.MatchValue,
			SetCategoryPT:  req.SetCategoryPT,
			SetFlowType:    req.SetFlowType,
			SetIsRecurring: req.IsRecurring,
			Note:           req.Note,
		}, now)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          map[string]any{"rule_id": id, "reconciled": recRes},
			SummaryForLLM: fmt.Sprintf("Regra %s salva e aplicada retroativamente em %d transações.", id, recRes.Processed),
		}, nil

	default:
		return nil, fmt.Errorf("operação financeira v2 desconhecida: %s", op)
	}
}
