package domain

// BestCardTodayResponse indica o cartão mais vantajoso para compra hoje (F10).
type BestCardTodayResponse struct {
	AccountID       string  `json:"account_id"`
	CardName        string  `json:"card_name"`
	InstitutionName string  `json:"institution_name"`
	DaysUntilDue    int     `json:"days_until_due"`
	AvailableLimit  float64 `json:"available_limit"`
	Reason          string  `json:"reason"`
}

// PurchaseAdvisorRequest parametriza a simulação "Posso Comprar?" (F10).
type PurchaseAdvisorRequest struct {
	Amount       float64 `json:"amount"`
	Installments int     `json:"installments"`
	Category     string  `json:"category,omitempty"`
	AccountID    string  `json:"account_id,omitempty"`
}

// AffectedLimitImpact descreve como uma compra afeta um limite ativo.
type AffectedLimitImpact struct {
	LimitID          string  `json:"limit_id"`
	Title            string  `json:"title"`
	CurrentPercent   float64 `json:"current_percent"`
	ProjectedPercent float64 `json:"projected_percent"`
	WillBreach       bool    `json:"will_breach"`
}

// PurchaseAdvisorResponse traz o veredito determinístico pré-compra (F10).
type PurchaseAdvisorResponse struct {
	Verdict            string                 `json:"verdict"` // SAFE | CAUTION | BREACH
	Summary            string                 `json:"summary"`
	SafeToSpendBefore  float64                `json:"safe_to_spend_before"`
	SafeToSpendAfter   float64                `json:"safe_to_spend_after"`
	MonthlyInstallment float64                `json:"monthly_installment"`
	FutureMonthsImpact []float64              `json:"future_months_impact"`
	AffectedLimits     []AffectedLimitImpact  `json:"affected_limits"`
	RecommendedCard    *BestCardTodayResponse `json:"recommended_card,omitempty"`
}

// FinanceRaioXSummary resume a saúde financeira semanal/mensal para o Hub de Resumos (F11).
type FinanceRaioXSummary struct {
	Period            string  `json:"period"` // monthly | weekly
	RefMonth          string  `json:"ref_month"`
	Income            float64 `json:"income"`
	Expenses          float64 `json:"expenses"`
	NetSavings        float64 `json:"net_savings"`
	SavingsRatePct    float64 `json:"savings_rate_pct"`
	LimitsMet         int     `json:"limits_met"`
	LimitsBreached    int     `json:"limits_breached"`
	NetWorth          float64 `json:"net_worth"`
	LeaksTotal        float64 `json:"leaks_total"`
	RecommendedAction string  `json:"recommended_action"`
}
