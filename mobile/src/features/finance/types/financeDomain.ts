import type { SpendingLimitScope } from './finance';

export interface FinanceInvestment {
  id?: string;
  pluggy_investment_id: string;
  institution_name: string;
  name: string;
  asset_type: string;
  subtype?: string;
  balance: number;
  amount_original?: number;
  annual_rate?: number;
  liquidity_type?: string;
  due_date?: string;
}

export interface FinanceLoan {
  id?: string;
  pluggy_loan_id: string;
  institution_name: string;
  product_name: string;
  outstanding_balance: number;
  total_amount?: number;
  installment_amount?: number;
  interest_rate?: number;
  due_date?: string;
}

export interface FinanceNetWorthSnapshot {
  snapshot_month: string;
  bank_balance: number;
  cash_balance: number;
  investments_total: number;
  liabilities_total: number;
  net_worth: number;
  emergency_months: number;
}

export interface FinanceWealthSummary {
  net_worth: number;
  bank_balance: number;
  cash_balance: number;
  investments_total: number;
  liabilities_total: number;
  liquid_assets: number;
  avg_monthly_expenses_3m: number;
  emergency_fund_months: number;
  investments: FinanceInvestment[];
  loans: FinanceLoan[];
  allocation: Array<{ asset_type: string; total: number; percentage: number }>;
}

export interface FinanceTag {
  id?: string;
  name: string;
  color_token?: string;
  icon_key?: string;
  auto_start_date?: string;
  auto_end_date?: string;
  is_active?: boolean;
}

export interface FinanceLeaksReport {
  total_12m: number;
  months: number;
  groups: Array<{
    group: string;
    total: number;
    count: number;
    items: Array<{ id: string; title: string; group: string; amount: number; occurred_at: string; account_name?: string }>;
  }>;
  overlapping_subscriptions: Array<{
    category: string;
    monthly_total: number;
    services: Array<{ merchant_name?: string; name?: string; amount: number }>;
  }>;
}

export interface FinancePayableBill {
  id?: string;
  title: string;
  issuer_name?: string;
  amount: number;
  due_date: string;
  barcode_line?: string;
  pix_copy_paste?: string;
  category?: string;
  source?: string;
  status?: 'PENDING' | 'PAID' | 'OVERDUE' | 'DISMISSED' | string;
}

export interface FinanceTaxSummary {
  year: number;
  total_deductible: number;
  missing_receipts: number;
  categories: Array<{ category: string; total: number; count: number; missing_receipt_count: number }>;
  items: Array<{
    transaction_id: string;
    description: string;
    occurred_at: string;
    amount: number;
    tax_category: string;
    has_receipt: boolean;
    receipt_count: number;
  }>;
}

export interface FinanceCalendarSyncPrefs {
  user_id?: string;
  enabled: boolean;
  sync_card_due: boolean;
  sync_card_closing: boolean;
  sync_payable_bills: boolean;
  sync_recurring: boolean;
  sync_loans_investments: boolean;
  sync_wallet_recharge: boolean;
  push_to_external_calendar: boolean;
  hide_amounts_in_calendar: boolean;
  external_calendar_id?: string;
  reminder_days_before?: number[];
}

export interface BestCardTodayResponse {
  account_id: string;
  card_name: string;
  institution_name: string;
  days_until_due: number;
  available_limit: number;
  reason: string;
}

export interface PurchaseAdvisorResponse {
  verdict: 'SAFE' | 'CAUTION' | 'BREACH' | string;
  summary: string;
  safe_to_spend_before: number;
  safe_to_spend_after: number;
  monthly_installment: number;
  future_months_impact: number[];
  affected_limits: Array<{
    limit_id: string;
    title: string;
    current_percent: number;
    projected_percent: number;
    will_breach: boolean;
  }>;
  recommended_card?: BestCardTodayResponse;
}

export interface FinanceRaioXSummary {
  period: string;
  ref_month: string;
  income: number;
  expenses: number;
  net_savings: number;
  savings_rate_pct: number;
  limits_met: number;
  limits_breached: number;
  net_worth: number;
  leaks_total: number;
  recommended_action: string;
}

export interface FinanceLimitSuggestion {
  scope_type: SpendingLimitScope;
  title: string;
  category_filter?: string;
  account_id?: string;
  suggested_amount: number;
  baseline_spend: number;
  reason: string;
}

export interface FinanceTransactionFilter {
  q?: string;
  account_id?: string;
  category?: string;
  type?: 'DEBIT' | 'CREDIT' | '';
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}
