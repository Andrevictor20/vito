package domain

import "time"

// FinanceInvestment representa um ativo de investimento sincronizado via Edge-Sync (F4).
type FinanceInvestment struct {
	ID                 string    `json:"id"`
	UserID             string    `json:"user_id"`
	ConnectionID       string    `json:"connection_id,omitempty"`
	PluggyInvestmentID string    `json:"pluggy_investment_id"`
	InstitutionName    string    `json:"institution_name"`
	Name               string    `json:"name"`
	AssetType          string    `json:"asset_type"`
	Subtype            string    `json:"subtype,omitempty"`
	Balance            float64   `json:"balance"`
	AmountOriginal     *float64  `json:"amount_original,omitempty"`
	AnnualRate         *float64  `json:"annual_rate,omitempty"`
	LiquidityType      string    `json:"liquidity_type,omitempty"`
	DueDate            string    `json:"due_date,omitempty"`
	UpdatedAt          time.Time `json:"updated_at"`
}

// FinanceLoan representa um empréstimo ou financiamento (F4).
type FinanceLoan struct {
	ID                 string    `json:"id"`
	UserID             string    `json:"user_id"`
	ConnectionID       string    `json:"connection_id,omitempty"`
	PluggyLoanID       string    `json:"pluggy_loan_id"`
	InstitutionName    string    `json:"institution_name"`
	ProductName        string    `json:"product_name"`
	OutstandingBalance float64   `json:"outstanding_balance"`
	TotalAmount        *float64  `json:"total_amount,omitempty"`
	InstallmentAmount  *float64  `json:"installment_amount,omitempty"`
	InterestRate       *float64  `json:"interest_rate,omitempty"`
	DueDate            string    `json:"due_date,omitempty"`
	UpdatedAt          time.Time `json:"updated_at"`
}

// FinanceNetWorthSnapshot registra a foto mensal do patrimônio líquido (F4).
type FinanceNetWorthSnapshot struct {
	ID               string    `json:"id"`
	UserID           string    `json:"user_id"`
	SnapshotMonth    string    `json:"snapshot_month"`
	BankBalance      float64   `json:"bank_balance"`
	CashBalance      float64   `json:"cash_balance"`
	InvestmentsTotal float64   `json:"investments_total"`
	LiabilitiesTotal float64   `json:"liabilities_total"`
	NetWorth         float64   `json:"net_worth"`
	EmergencyMonths  float64   `json:"emergency_months"`
	CreatedAt        time.Time `json:"created_at"`
}

// FinanceWealthAllocation agrega saldo por classe de ativo.
type FinanceWealthAllocation struct {
	AssetType  string  `json:"asset_type"`
	Total      float64 `json:"total"`
	Percentage float64 `json:"percentage"`
}

// FinanceWealthSummary consolida patrimônio líquido e reserva de emergência (F4).
type FinanceWealthSummary struct {
	NetWorth             float64                   `json:"net_worth"`
	BankBalance          float64                   `json:"bank_balance"`
	CashBalance          float64                   `json:"cash_balance"`
	InvestmentsTotal     float64                   `json:"investments_total"`
	LiabilitiesTotal     float64                   `json:"liabilities_total"`
	LiquidAssets         float64                   `json:"liquid_assets"`
	AvgMonthlyExpenses3M float64                   `json:"avg_monthly_expenses_3m"`
	EmergencyFundMonths  float64                   `json:"emergency_fund_months"`
	Investments          []FinanceInvestment       `json:"investments"`
	Loans                []FinanceLoan             `json:"loans"`
	Allocation           []FinanceWealthAllocation `json:"allocation"`
}

// FinanceTag representa uma tag/projeto ou Modo Viagem com auto-tag por período (F5).
type FinanceTag struct {
	ID            string    `json:"id"`
	UserID        string    `json:"user_id"`
	Name          string    `json:"name"`
	ColorToken    string    `json:"color_token"`
	IconKey       string    `json:"icon_key,omitempty"`
	AutoStartDate string    `json:"auto_start_date,omitempty"`
	AutoEndDate   string    `json:"auto_end_date,omitempty"`
	IsActive      bool      `json:"is_active"`
	CreatedAt     time.Time `json:"created_at"`
}

// FinanceLeakItem representa uma cobrança individual detectada na auditoria de vazamentos (F6).
type FinanceLeakItem struct {
	ID          string  `json:"id"`
	Title       string  `json:"title"`
	Group       string  `json:"group"`
	Amount      float64 `json:"amount"`
	OccurredAt  string  `json:"occurred_at"`
	AccountName string  `json:"account_name,omitempty"`
}

// FinanceLeakGroup agrega vazamentos por categoria (Tarifas, Anuidades, Juros, IOF).
type FinanceLeakGroup struct {
	Group string            `json:"group"`
	Total float64           `json:"total"`
	Count int               `json:"count"`
	Items []FinanceLeakItem `json:"items"`
}

// FinanceOverlappingSubGroup identifica assinaturas sobrepostas na mesma categoria funcional (F6).
type FinanceOverlappingSubGroup struct {
	Category     string             `json:"category"`
	MonthlyTotal float64            `json:"monthly_total"`
	Services     []SubscriptionItem `json:"services"`
}

// FinanceLeaksReport consolida vazamentos silenciosos em 12M (F6).
type FinanceLeaksReport struct {
	Total12M                 float64                      `json:"total_12m"`
	Months                   int                          `json:"months"`
	Groups                   []FinanceLeakGroup           `json:"groups"`
	OverlappingSubscriptions []FinanceOverlappingSubGroup `json:"overlapping_subscriptions"`
}
