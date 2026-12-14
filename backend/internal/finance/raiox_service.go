package finance

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// GetFinanceRaioX gera o fechamento determinístico mensal ou semanal para o Hub de Resumos (F11).
func (s *FinanceService) GetFinanceRaioX(ctx context.Context, userID, period, refMonth string, now time.Time) (*domain.FinanceRaioXSummary, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	if !strings.EqualFold(period, "weekly") {
		period = "monthly"
	} else {
		period = "weekly"
	}
	if strings.TrimSpace(refMonth) == "" {
		refMonth = now.UTC().Format("2006-01")
	}

	summary, err := s.repo.GetFinancialSummary(ctx, userID, now)
	if err != nil {
		return nil, err
	}

	inc := summary.MonthIncome
	exp := summary.MonthExpenses
	netSav := math.Round((inc-exp)*100) / 100
	savRate := 0.0
	if inc > 0 {
		savRate = math.Round((netSav/inc)*1000) / 10
	}

	raiox := &domain.FinanceRaioXSummary{
		Period:         period,
		RefMonth:       refMonth,
		Income:         inc,
		Expenses:       exp,
		NetSavings:     netSav,
		SavingsRatePct: savRate,
	}

	if s.db != nil {
		limRepo := NewFinanceLimitRepository(s.db)
		rules, lErr := limRepo.ListLimits(ctx, userID, "")
		if lErr == nil {
			for _, rule := range rules {
				if !rule.IsActive || rule.ScopeType == domain.LimitScopeSavingsGoal {
					continue
				}
				st, sErr := limRepo.ComputeLimitStatus(ctx, userID, rule, now)
				if sErr != nil {
					continue
				}
				if st.PercentUsed >= 100 {
					raiox.LimitsBreached++
				} else {
					raiox.LimitsMet++
				}
			}
		}
	}

	if s.proRepo != nil {
		if wealth, wErr := s.proRepo.GetWealthSummary(ctx, userID, now); wErr == nil && wealth != nil {
			raiox.NetWorth = wealth.NetWorth
		}
		if leaks, lkErr := s.proRepo.GetLeaksAudit(ctx, userID, 1); lkErr == nil && leaks != nil {
			raiox.LeaksTotal = leaks.Total12M
		}
	}

	switch {
	case raiox.LeaksTotal > 20:
		raiox.RecommendedAction = fmt.Sprintf("Revisar R$ %.2f em tarifas/juros ou assinaturas duplicadas deste ciclo.", raiox.LeaksTotal)
	case raiox.LimitsBreached > 0:
		raiox.RecommendedAction = fmt.Sprintf("Ajustar %d limite(s) ultrapassado(s) para recuperar fôlego no próximo mês.", raiox.LimitsBreached)
	case raiox.NetSavings > 0:
		raiox.RecommendedAction = fmt.Sprintf("Excelente: você poupou %.1f%% da renda (R$ %.2f). Direcione parte para sua reserva.", raiox.SavingsRatePct, raiox.NetSavings)
	default:
		raiox.RecommendedAction = "Mantenha os lançamentos em dia para acompanhar seu saldo livre e limites."
	}

	return raiox, nil
}
