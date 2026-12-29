package finance

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func normalizeShortIssuer(raw string) string {
	s := strings.TrimSpace(raw)
	l := strings.ToLower(s)
	if s == "" || l == "meu pluggy" || l == "meupluggy" || l == "pluggy" {
		return ""
	}
	if strings.Contains(l, "nu pagamentos") || strings.Contains(l, "nubank") || l == "nu" {
		return "Nubank"
	}
	if strings.Contains(l, "banco inter") || l == "inter" || strings.HasPrefix(l, "inter ") || strings.Contains(l, " inter") {
		return "Inter"
	}
	return s
}

func formatCardWithIssuer(institution, name string) string {
	inst := normalizeShortIssuer(institution)
	n := strings.TrimSpace(name)
	if n == "" {
		if inst != "" {
			return inst
		}
		return "Cartão"
	}
	if inst == "" || strings.Contains(strings.ToLower(n), strings.ToLower(inst)) {
		return n
	}
	return inst + " " + n
}

func daysUntilNextCardDue(closingDay, dueDay int, now time.Time) int {
	loc := now.UTC()
	today := time.Date(loc.Year(), loc.Month(), loc.Day(), 0, 0, 0, 0, time.UTC)
	if dueDay <= 0 {
		dueDay = 10
	}

	// Se o fechamento já ocorreu neste mês, a compra de hoje cai só na fatura do mês seguinte
	billingMonth := loc
	if closingDay > 0 && loc.Day() >= closingDay {
		billingMonth = loc.AddDate(0, 1, 0)
	}
	if dueDay <= closingDay && closingDay > 0 {
		billingMonth = billingMonth.AddDate(0, 1, 0)
	}
	dueDate := time.Date(billingMonth.Year(), billingMonth.Month(), minInt(dueDay, daysInMonth(billingMonth.Year(), billingMonth.Month())), 0, 0, 0, 0, time.UTC)
	if !dueDate.After(today) {
		next := billingMonth.AddDate(0, 1, 0)
		dueDate = time.Date(next.Year(), next.Month(), minInt(dueDay, daysInMonth(next.Year(), next.Month())), 0, 0, 0, 0, time.UTC)
	}
	return int(dueDate.Sub(today).Hours() / 24)
}

// GetBestCardToday escolhe o cartão com maior prazo até o vencimento e folga de limite (F10).
func (s *FinanceService) GetBestCardToday(ctx context.Context, userID string, now time.Time) (*domain.BestCardTodayResponse, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	accounts, err := s.repo.ListAccounts(ctx, userID)
	if err != nil {
		return nil, err
	}

	var best *domain.BestCardTodayResponse
	bestScore := -1.0

	for _, acc := range accounts {
		if acc.AccountType != domain.AccountTypeCredit {
			continue
		}
		avail := 0.0
		if acc.AvailableCreditLimit != nil {
			avail = *acc.AvailableCreditLimit
		} else if acc.CreditLimit != nil {
			avail = math.Max(0, *acc.CreditLimit-math.Abs(acc.Balance))
		}
		closing := 0
		if acc.ClosingDay != nil {
			closing = *acc.ClosingDay
		}
		due := 10
		if acc.DueDay != nil && *acc.DueDay > 0 {
			due = *acc.DueDay
		}
		days := daysUntilNextCardDue(closing, due, now)
		score := float64(days)*10 + math.Min(avail/1000.0, 20)
		if acc.CreditLimit != nil && avail <= 0 {
			score -= 500
		}
		if score > bestScore {
			bestScore = score
			displayName := formatCardWithIssuer(acc.InstitutionName, acc.Name)
			reason := fmt.Sprintf("%s: %d dias para pagar", displayName, days)
			if avail > 0 {
				reason = fmt.Sprintf("%s: %d dias p/ pagar e R$ %.0f livres", displayName, days, avail)
			}
			best = &domain.BestCardTodayResponse{
				AccountID:       acc.ID,
				CardName:        displayName,
				InstitutionName: acc.InstitutionName,
				DaysUntilDue:    days,
				AvailableLimit:  math.Round(avail*100) / 100,
				Reason:          reason,
			}
		}
	}
	return best, nil
}

// EvaluatePurchaseImpact simula deterministicamente "Posso comprar?" antes da decisão (F10).
func (s *FinanceService) EvaluatePurchaseImpact(ctx context.Context, userID string, req domain.PurchaseAdvisorRequest, now time.Time) (*domain.PurchaseAdvisorResponse, error) {
	if req.Amount <= 0 {
		return nil, domain.ErrFinanceInvalidPayload
	}
	if now.IsZero() {
		now = time.Now().UTC()
	}
	installments := req.Installments
	if installments <= 0 {
		installments = 1
	}
	monthly := math.Round((req.Amount/float64(installments))*100) / 100

	summary, err := s.repo.GetFinancialSummary(ctx, userID, now)
	if err != nil {
		return nil, err
	}

	daysRem := math.Max(1, float64(summary.SafeToSpendDaysRemaining))
	afterLeftover := summary.ProjectedLeftover - monthly
	safeAfter := 0.0
	if afterLeftover > 0 {
		safeAfter = math.Round((afterLeftover/daysRem)*100) / 100
	}

	futureMonths := make([]float64, 0, minInt(installments, 6))
	for i := 0; i < minInt(installments, 6); i++ {
		futureMonths = append(futureMonths, monthly)
	}

	resp := &domain.PurchaseAdvisorResponse{
		Verdict:            "SAFE",
		SafeToSpendBefore:  summary.SafeToSpendDaily,
		SafeToSpendAfter:   safeAfter,
		MonthlyInstallment: monthly,
		FutureMonthsImpact: futureMonths,
		AffectedLimits:     []domain.AffectedLimitImpact{},
	}

	// Avaliar impacto nos limites ativos
	if s.db != nil {
		limRepo := NewFinanceLimitRepository(s.db)
		rules, lErr := limRepo.ListLimits(ctx, userID, "")
		if lErr == nil {
			catLower := strings.ToLower(strings.TrimSpace(req.Category))
			for _, rule := range rules {
				if !rule.IsActive || rule.ScopeType == domain.LimitScopeSavingsGoal || rule.TargetAmount <= 0 {
					continue
				}
				applies := rule.ScopeType == domain.LimitScopeGlobalMonthly ||
					(rule.ScopeType == domain.LimitScopeCard && (req.AccountID == "" || rule.AccountID == "" || rule.AccountID == req.AccountID)) ||
					(rule.ScopeType == domain.LimitScopeCategory && catLower != "" && strings.EqualFold(rule.CategoryFilter, catLower))
				if !applies {
					continue
				}
				st, sErr := limRepo.ComputeLimitStatus(ctx, userID, rule, now)
				if sErr != nil {
					continue
				}
				eff := st.EffectiveLimit
				if eff <= 0 {
					eff = rule.TargetAmount
				}
				projPct := math.Round(((st.SpentAmount+monthly)/eff)*1000) / 10
				breach := projPct >= 100
				if breach {
					resp.Verdict = "BREACH"
				} else if projPct >= 80 && resp.Verdict == "SAFE" {
					resp.Verdict = "CAUTION"
				}
				resp.AffectedLimits = append(resp.AffectedLimits, domain.AffectedLimitImpact{
					LimitID:          rule.ID,
					Title:            rule.Title,
					CurrentPercent:   math.Round(st.PercentUsed*10) / 10,
					ProjectedPercent: projPct,
					WillBreach:       breach,
				})
			}
		}
	}

	if afterLeftover < 0 {
		resp.Verdict = "BREACH"
	} else if resp.Verdict == "SAFE" && safeAfter < 25 && summary.SafeToSpendDaily >= 25 {
		resp.Verdict = "CAUTION"
	}

	bestCard, _ := s.GetBestCardToday(ctx, userID, now)
	resp.RecommendedCard = bestCard

	switch resp.Verdict {
	case "BREACH":
		resp.Summary = fmt.Sprintf("Atenção: parcela de %s compromete seu limite ou orçamento livre do mês.", formatBRL(monthly))
	case "CAUTION":
		resp.Summary = fmt.Sprintf("Pode comprar com atenção: parcela de %s reduz seu saldo livre diário para %s/dia.", formatBRL(monthly), formatBRL(safeAfter))
	default:
		resp.Summary = fmt.Sprintf("Pode ir: cabe no orçamento, deixando %s/dia livres até o fim do mês.", formatBRL(safeAfter))
	}

	return resp, nil
}
