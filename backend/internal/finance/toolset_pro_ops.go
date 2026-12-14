package finance

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

type financeProParams struct {
	AccountID    string  `json:"account_id"`
	Description  string  `json:"description"`
	Amount       float64 `json:"amount"`
	TxType       string  `json:"transaction_type"`
	Category     string  `json:"category"`
	ExpenseTxID  string  `json:"expense_tx_id"`
	CreditTxID   string  `json:"credit_tx_id"`
	Note         string  `json:"note"`
	TagName      string  `json:"tag_name"`
	StartDate    string  `json:"auto_start_date"`
	EndDate      string  `json:"auto_end_date"`
	Installments int     `json:"installments"`
	SyncNow      bool    `json:"sync_now"`
	PushExternal *bool   `json:"push_to_external_calendar"`
	HideAmounts  *bool   `json:"hide_amounts_in_calendar"`
}

func (t *FinanceToolset) proService() (*FinanceService, bool) {
	s, ok := t.svc.(*FinanceService)
	return s, ok && s != nil
}

func (t *FinanceToolset) execProOp(ctx context.Context, userID, op string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	svc, ok := t.proService()
	if !ok {
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: "Recurso Finance Pro indisponível nesta instância."}, nil
	}
	var p financeProParams
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &p)
	}

	switch op {
	case "record_manual_transaction":
		if p.AccountID == "" || p.Amount <= 0 || strings.TrimSpace(p.Description) == "" {
			accs, _ := svc.ListAccounts(ctx, userID)
			for _, a := range accs {
				if a.Source == "MANUAL" {
					p.AccountID = a.ID
					break
				}
			}
		}
		tx, err := svc.CreateManualTransaction(ctx, userID, domain.ManualTransactionInput{
			AccountID:       p.AccountID,
			Description:     p.Description,
			Amount:          p.Amount,
			TransactionType: p.TxType,
			Category:        p.Category,
		})
		if err != nil {
			return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: "Informe conta/carteira manual, descrição e valor positivo para registrar."}, nil
		}
		return &domain.ToolExecutionResult{
			Status:         "COMPLETED",
			SummaryForLLM:  fmt.Sprintf("Lançamento registrado: %s de R$ %.2f em %s.", sanitizeFinanceText(tx.Description), -tx.Amount, sanitizeFinanceText(tx.Category)),
			SummaryForUser: fmt.Sprintf("Lançamento registrado: **%s** de %s em %s.", sanitizeFinanceText(tx.Description), formatBRL(math.Abs(tx.Amount)), sanitizeFinanceText(tx.Category)),
			Data:           tx,
			Cards: []domain.ChatCard{{
				ID:          tx.ID,
				Type:        "finance",
				Title:       sanitizeFinanceText(tx.Description),
				Subtitle:    fmt.Sprintf("%s · %s", formatBRL(math.Abs(tx.Amount)), sanitizeFinanceText(tx.Category)),
				ActionLabel: "Ver finanças",
			}},
		}, nil

	case "link_reimbursement":
		link, err := svc.AddReimbursement(ctx, userID, p.ExpenseTxID, domain.FinanceReimbursementInput{
			CreditTxID:       p.CreditTxID,
			ReimbursedAmount: p.Amount,
			Note:             p.Note,
		})
		if err != nil {
			return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: "Não foi possível vincular o reembolso. Informe a despesa e o valor ou Pix recebido."}, nil
		}
		return &domain.ToolExecutionResult{
			Status:         "COMPLETED",
			SummaryForLLM:  fmt.Sprintf("Reembolso de R$ %.2f vinculado à despesa.", link.ReimbursedAmount),
			SummaryForUser: fmt.Sprintf("Reembolso de **%s** vinculado à despesa.", formatBRL(link.ReimbursedAmount)),
			Data:           link,
			Cards: []domain.ChatCard{{
				ID:          link.ID,
				Type:        "finance",
				Title:       "Reembolso vinculado",
				Subtitle:    formatBRL(link.ReimbursedAmount),
				ActionLabel: "Ver finanças",
			}},
		}, nil

	case "manage_finance_tags":
		if strings.TrimSpace(p.TagName) != "" {
			tag, err := svc.UpsertTag(ctx, userID, domain.FinanceTag{
				Name:          strings.TrimPrefix(strings.TrimSpace(p.TagName), "#"),
				AutoStartDate: p.StartDate,
				AutoEndDate:   p.EndDate,
				IsActive:      true,
			})
			if err != nil {
				return nil, err
			}
			return &domain.ToolExecutionResult{
				Status:        "COMPLETED",
				SummaryForLLM: fmt.Sprintf("Tag #%s salva (%s a %s).", tag.Name, tag.AutoStartDate, tag.AutoEndDate),
				Data:          tag,
				Cards: []domain.ChatCard{{
					ID:          tag.ID,
					Type:        "finance",
					Title:       "#" + tag.Name,
					Subtitle:    "Tag financeira salva",
					ActionLabel: "Ver finanças",
				}},
			}, nil
		}
		tags, err := svc.ListTags(ctx, userID)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Você possui %d tag(s) financeira(s) cadastrada(s).", len(tags)),
			Data:          tags,
		}, nil

	case "get_net_worth_and_investments":
		w, err := svc.GetWealthSummary(ctx, userID)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:         "COMPLETED",
			SummaryForLLM:  fmt.Sprintf("Patrimônio líquido: R$ %.2f | Investimentos: R$ %.2f | Passivos: R$ %.2f | Reserva: %.1f meses.", w.NetWorth, w.InvestmentsTotal, w.LiabilitiesTotal, w.EmergencyFundMonths),
			SummaryForUser: fmt.Sprintf("**Patrimônio**\n- **Patrimônio líquido:** %s\n- **Investimentos:** %s\n- **Passivos:** %s\n- **Reserva de emergência:** %.1f meses", formatBRL(w.NetWorth), formatBRL(w.InvestmentsTotal), formatBRL(w.LiabilitiesTotal), w.EmergencyFundMonths),
			Data:           w,
		}, nil

	case "evaluate_purchase_impact":
		res, err := svc.EvaluatePurchaseImpact(ctx, userID, domain.PurchaseAdvisorRequest{
			Amount:       p.Amount,
			Installments: p.Installments,
			Category:     p.Category,
			AccountID:    p.AccountID,
		}, time.Now().UTC())
		if err != nil {
			msg := "Informe o valor da compra para simular."
			return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg}, nil
		}
		extra := ""
		if res.RecommendedCard != nil {
			extra = " Melhor cartão hoje: " + res.RecommendedCard.Reason
		}
		return &domain.ToolExecutionResult{
			Status:         "COMPLETED",
			SummaryForLLM:  fmt.Sprintf("[%s] %s%s", res.Verdict, res.Summary, extra),
			SummaryForUser: strings.TrimSpace(res.Summary + extra),
			Data:           res,
		}, nil

	case "list_upcoming_payable_bills":
		bills, err := svc.ListPayableBills(ctx, userID, "PENDING")
		if err != nil {
			return nil, err
		}
		if len(bills) == 0 {
			msg := "Nenhum boleto pendente encontrado."
			return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg, Data: bills}, nil
		}
		lines := make([]string, 0, len(bills))
		userLines := make([]string, 0, len(bills))
		for _, b := range bills {
			lines = append(lines, fmt.Sprintf("- %s: R$ %.2f (vence %s)", sanitizeFinanceText(b.Title), b.Amount, b.DueDate))
			userLines = append(userLines, fmt.Sprintf("- **%s:** %s (vence %s)", sanitizeFinanceText(b.Title), formatBRL(b.Amount), b.DueDate))
		}
		return &domain.ToolExecutionResult{
			Status:         "COMPLETED",
			SummaryForLLM:  fmt.Sprintf("Boletos pendentes (%d):\n%s", len(bills), strings.Join(lines, "\n")),
			SummaryForUser: fmt.Sprintf("**Boletos pendentes (%d)**\n%s", len(bills), strings.Join(userLines, "\n")),
			Data:           bills,
		}, nil

	case "manage_finance_calendar":
		if p.PushExternal != nil || p.HideAmounts != nil {
			prefs, err := svc.GetCalendarSyncPrefs(ctx, userID)
			if err == nil && prefs != nil {
				if p.PushExternal != nil {
					prefs.PushToExternalCalendar = *p.PushExternal
				}
				if p.HideAmounts != nil {
					prefs.HideAmountsInCalendar = *p.HideAmounts
				}
				_, _ = svc.UpsertCalendarSyncPrefs(ctx, userID, *prefs)
			}
		}
		if p.SyncNow {
			_, _ = svc.SyncFinanceCalendarNow(ctx, userID)
		}
		from := time.Now().UTC().Truncate(24 * time.Hour)
		milestones, err := svc.BuildFinanceMilestones(ctx, userID, from, from.AddDate(0, 0, 30))
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Existem %d marco(s) financeiro(s) nos próximos 30 dias.", len(milestones)),
			Data:          milestones,
		}, nil
	}
	return nil, fmt.Errorf("operação pro desconhecida: %s", op)
}
