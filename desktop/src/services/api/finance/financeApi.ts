import { ApiClient } from '../client';

export interface DesktopFinanceSummary {
  connected_institutions_count: number;
  consolidated_balance: number;
  open_invoices_total: number;
  month_expenses: number;
  month_income: number;
  safe_to_spend_daily: number;
  days_remaining_in_month: number;
}

export interface DesktopFinanceTransaction {
  id: string;
  description: string;
  clean_merchant_name?: string;
  amount: number;
  transaction_type: 'DEBIT' | 'CREDIT';
  category: string;
  occurred_at: string;
}

export interface DesktopFinanceLimitRule {
  id?: string;
  scope_type: 'CARD' | 'CATEGORY' | 'SUBSCRIPTIONS' | 'MERCHANT' | 'GLOBAL_MONTHLY' | 'SAVINGS_GOAL';
  title: string;
  category_filter?: string;
  account_id?: string;
  merchant_pattern?: string;
  period_type?: string;
  target_amount: number;
  alert_thresholds?: number[];
  pace_alert_enabled?: boolean;
  notify_channels?: string[];
  is_active?: boolean;
}

export interface DesktopFinanceLimitStatus {
  rule: DesktopFinanceLimitRule;
  period_key: string;
  spent_amount: number;
  percent_used: number;
  remaining_amount: number;
  projected_amount: number;
  status_label: string;
}

export class FinanceApi {
  constructor(private client: ApiClient) {}

  async getSummary(): Promise<DesktopFinanceSummary> {
    return this.client.request<DesktopFinanceSummary>('/api/v1/finance/summary');
  }

  async searchTransactions(q = '', limit = 50, offset = 0): Promise<DesktopFinanceTransaction[]> {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (q.trim()) params.set('q', q.trim());
    const res = await this.client.request<DesktopFinanceTransaction[]>(`/api/v1/finance/transactions?${params.toString()}`);
    return Array.isArray(res) ? res : [];
  }

  async getLimits(): Promise<DesktopFinanceLimitStatus[]> {
    const res = await this.client.request<DesktopFinanceLimitStatus[]>('/api/v1/finance/limits');
    return Array.isArray(res) ? res : [];
  }

  async createLimit(rule: DesktopFinanceLimitRule): Promise<DesktopFinanceLimitStatus> {
    return this.client.request<DesktopFinanceLimitStatus>('/api/v1/finance/limits', {
      method: 'POST',
      body: JSON.stringify(rule),
    });
  }

  async muteLimit(id: string): Promise<void> {
    await this.client.request<void>(`/api/v1/finance/limits/${id}/mute`, { method: 'POST' });
  }

  async getWealthSummary(): Promise<{
    net_worth: number;
    investments_total: number;
    liabilities_total: number;
    emergency_fund_months: number;
  }> {
    return this.client.request('/api/v1/finance/wealth/summary');
  }

  async listPayableBills(): Promise<
    Array<{ id: string; title: string; amount: number; due_date: string; status: string; barcode_line?: string; pix_copy_paste?: string }>
  > {
    const res = await this.client.request<
      Array<{ id: string; title: string; amount: number; due_date: string; status: string; barcode_line?: string; pix_copy_paste?: string }>
    >('/api/v1/finance/bills-payable?status=ALL');
    return Array.isArray(res) ? res : [];
  }

  async markPayableBillPaid(id: string): Promise<void> {
    await this.client.request(`/api/v1/finance/bills-payable/${id}/mark-paid`, { method: 'POST', body: '{}' });
  }

  async getLeaksAudit(): Promise<{ total_12m: number; groups: Array<{ group: string; total: number; count: number }> }> {
    return this.client.request('/api/v1/finance/analytics/leaks?months=12');
  }

  async getTaxSummary(year: number): Promise<{ year: number; total_deductible: number; missing_receipts: number }> {
    return this.client.request(`/api/v1/finance/tax/summary?year=${year}`);
  }

  async evaluateCanIBuy(amount: number, installments: number, category?: string): Promise<{
    verdict: string;
    summary: string;
    safe_to_spend_before: number;
    safe_to_spend_after: number;
  }> {
    return this.client.request('/api/v1/finance/advisor/can-i-buy', {
      method: 'POST',
      body: JSON.stringify({ amount, installments, category: category || undefined }),
    });
  }

  async getFinanceRaioX(): Promise<{
    savings_rate_pct: number;
    net_savings: number;
    limits_met: number;
    limits_breached: number;
    recommended_action: string;
  }> {
    return this.client.request('/api/v1/finance/raiox?period=monthly');
  }

  async syncCalendarNow(): Promise<{ projected_count: number }> {
    return this.client.request<{ projected_count: number }>('/api/v1/finance/calendar-sync/now', {
      method: 'POST',
      body: '{}',
    });
  }

  async downloadTaxExportZip(year: number): Promise<Blob> {
    const token = this.client.getAccessToken();
    const res = await fetch(`${this.client.getBaseUrl()}/api/v1/finance/tax/export?year=${year}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Erro HTTP ${res.status}`);
    return res.blob();
  }
}
