import { ApiClient } from '../../../services/api/client';

export type SpaceScope = 'personal' | 'business' | 'all';

export interface UpcomingCommitmentItem {
  kind: 'installment' | 'recurring_bill';
  label: string;
  amount_cents: number;
  detail?: string;
}

export interface UpcomingMonthBucket {
  month: string;
  installments_cents: number;
  recurring_bills_cents: number;
  total_committed_cents: number;
  delta_vs_current_cents: number;
  items: UpcomingCommitmentItem[];
}

export interface UpcomingMonthsResponse {
  scope: SpaceScope;
  current_month_cents: number;
  months: UpcomingMonthBucket[];
  total_projected_cents: number;
}

export interface PendingReviewItem {
  id: string;
  source: 'voice' | 'chat' | 'share_sheet' | 'android_notif';
  raw_description: string;
  merchant_clean: string;
  amount_cents: number;
  category_pt: string;
  occurred_at: string;
  account_hint?: string;
  space_scope: 'personal' | 'business';
  status: 'pending' | 'confirmed' | 'merged' | 'dismissed';
}

export interface FinanceGoalV3 {
  id: string;
  title: string;
  target_cents: number;
  current_cents: number;
  target_date?: string;
  color_token?: string;
  status: 'active' | 'completed' | 'archived';
  progress_pct: number;
  required_monthly_cents: number;
  projected_date?: string;
}

export interface EmergencyFundSuggestion {
  avg_essential_monthly_cents: number;
  suggested_target_cents: number;
  months_covered: number;
  message: string;
}

export interface BudgetAlertV3 {
  id: string;
  category_pt: string;
  monthly_limit_cents: number;
  warn_at_pct: number;
  enabled: boolean;
  spent_cents: number;
  progress_pct: number;
}

export interface RetrospectiveReport {
  period: string;
  scope: SpaceScope;
  income_cents: number;
  expense_cents: number;
  net_savings_cents: number;
  savings_rate_pct: number;
  tax_deductible_cents: number;
  prev_expense_cents: number;
  expense_delta_cents: number;
  top_categories: Array<{ category_pt: string; total_cents: number }>;
  headline: string;
}

export function formatBRLFromCents(cents: number, hidden = false): string {
  if (hidden) return 'R$ ••••,••';
  const value = (cents || 0) / 100;
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const client = new ApiClient();

export const financeV3Api = {
  getUpcomingMonths: (months = 6, scope: SpaceScope = 'all') =>
    client.request<UpcomingMonthsResponse>(
      `/api/v1/finance/upcoming-months?months=${months}&scope=${scope}`
    ),

  getBestCardToday: (amountCents = 0) =>
    client.request<{ account_id: string; institution: string; days_until_due: number; reason: string }>(
      `/api/v1/finance/cards/best-today-v3?amount_cents=${amountCents}`
    ),

  updateCardPrefs: (
    accountId: string,
    payload: { closing_day?: number; due_day?: number; is_third_party_card?: boolean },
  ) =>
    client.request<{ account_id: string; closing_day: number; due_day: number }>(
      `/api/v1/finance/cards/${encodeURIComponent(accountId)}/prefs`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),

  listReviewQueue: (status = 'pending') =>
    client.request<{ items: PendingReviewItem[] }>(`/api/v1/finance/review-queue?status=${status}`),

  resolveReview: (id: string, action: 'confirm' | 'dismiss', category_pt?: string) =>
    client.request<{ status: string }>(`/api/v1/finance/review-queue/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action, category_pt }),
    }),

  listBudgetAlerts: () =>
    client.request<{ alerts: BudgetAlertV3[] }>('/api/v1/finance/budget-alerts'),

  upsertBudgetAlert: (category_pt: string, monthly_limit_cents: number, warn_at_pct = 80) =>
    client.request<BudgetAlertV3>('/api/v1/finance/budget-alerts', {
      method: 'POST',
      body: JSON.stringify({ category_pt, monthly_limit_cents, warn_at_pct }),
    }),

  listGoals: () => client.request<{ goals: FinanceGoalV3[] }>('/api/v1/finance/goals'),

  createGoal: (payload: { title: string; target_cents: number; current_cents?: number; target_date?: string }) =>
    client.request<FinanceGoalV3>('/api/v1/finance/goals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteGoal: (id: string) =>
    client.request<{ status: string }>(`/api/v1/finance/goals/${id}`, { method: 'DELETE' }),

  getEmergencySuggestion: () =>
    client.request<EmergencyFundSuggestion>('/api/v1/finance/goals/emergency-suggestion'),

  getRetrospective: (period = '', scope: SpaceScope = 'all') =>
    client.request<RetrospectiveReport>(
      `/api/v1/finance/retrospective?period=${encodeURIComponent(period)}&scope=${scope}`
    ),
};
