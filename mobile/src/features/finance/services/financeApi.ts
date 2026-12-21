import { ApiClient } from '../../../services/api/client';
import {
  FinancialSummary,
  FinanceAccount,
  FinanceConnection,
  FinanceConnectionStatusUpdate,
  FinanceTransaction,
  FinanceTransactionSplit,
  FinanceTransactionSplitItem,
  FinanceReimbursementLink,
  FinanceSyncPayload,
  FinanceLimitRule,
  FinanceLimitStatus,
  FinanceLimitSuggestion,
  ManualAccountInput,
  ManualTransactionInput,
  FinanceWealthSummary,
  FinanceNetWorthSnapshot,
  FinanceTag,
  FinanceLeaksReport,
  FinancePayableBill,
  FinanceTaxSummary,
  FinanceCalendarSyncPrefs,
  BestCardTodayResponse,
  PurchaseAdvisorResponse,
  FinanceRaioXSummary,
} from '../types/finance';

export interface ByokBackupPayload {
  ciphertext: string;
  nonce: string;
  key_version: number;
}

export interface ByokBackupRecord extends ByokBackupPayload {
  updated_at?: string;
}

export interface FinanceWebhookConfigResponse {
  enabled: boolean;
  health_status?: 'active' | 'manual_pending' | 'disabled';
  webhook_url: string;
  base_webhook_url: string;
  secret: string;
  header_name: string;
  pluggy_webhook_id: string;
  last_triggered_at?: string | null;
  recommended_events: string[];
}

export interface FinanceWebhookTestResponse {
  ok: boolean;
  webhook_url: string;
  enabled: boolean;
  health_status?: 'active' | 'manual_pending' | 'disabled';
  push_dispatched: number;
  tested_at: string;
}

export class FinanceApi {
  constructor(private client: ApiClient) {}

  /**
   * Obtém o resumo consolidado de finanças (Safe-to-Spend, saldos, faturas e alertas).
   */
  async getSummary(): Promise<FinancialSummary> {
    return this.client.request<FinancialSummary>('/api/v1/finance/summary');
  }

  /**
   * Lista as contas e cartões bancários sincronizados.
   */
  async getAccounts(): Promise<FinanceAccount[]> {
    const res = await this.client.request<FinanceAccount[]>('/api/v1/finance/accounts');
    return Array.isArray(res) ? res : [];
  }

  /**
   * Lista as transações financeiras sincronizadas (extrato e compras de cartão).
   */
  async getTransactions(limit = 50, offset = 0): Promise<FinanceTransaction[]> {
    const res = await this.client.request<FinanceTransaction[]>(`/api/v1/finance/transactions?limit=${limit}&offset=${offset}`);
    return Array.isArray(res) ? res : [];
  }

  /**
   * Lista as conexões ativas com instituições financeiras (Open Finance).
   */
  async getConnections(): Promise<FinanceConnection[]> {
    const res = await this.client.request<FinanceConnection[]>('/api/v1/finance/connections');
    return Array.isArray(res) ? res : [];
  }

  /**
   * Atualiza status operacional e telemetria de uma conexão bancária (SyncEngine v2).
   */
  async updateConnectionStatus(connectionId: string, data: FinanceConnectionStatusUpdate): Promise<void> {
    await this.client.request<void>(`/api/v1/finance/connections/${connectionId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  /**
   * Exclui uma conexão bancária e desassocia contas no backend.
   */
  async deleteConnection(connectionId: string): Promise<void> {
    await this.client.request<void>(`/api/v1/finance/connections/${connectionId}`, {
      method: 'DELETE',
    });
  }

  /**
   * Edge-Sync: Envia payload consolidado de contas e transações coletadas no dispositivo.
   */
  async sync(payload: FinanceSyncPayload): Promise<{ processed_accounts: number; processed_transactions: number }> {
    return this.client.request<{ processed_accounts: number; processed_transactions: number }>('/api/v1/finance/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /**
   * Salva blob cifrado no cliente com as chaves BYOK do usuário (`PUT /finance/byok-backup`).
   */
  async saveByokBackup(payload: ByokBackupPayload): Promise<{ status?: string; updated_at?: string }> {
    return this.client.request<{ status?: string; updated_at?: string }>('/api/v1/finance/byok-backup', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  /**
   * Recupera o blob cifrado das chaves BYOK (`GET /finance/byok-backup`). Retorna null se inexistente.
   */
  async getByokBackup(): Promise<ByokBackupRecord | null> {
    try {
      return await this.client.request<ByokBackupRecord>('/api/v1/finance/byok-backup');
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      if (status === 404) return null;
      throw err;
    }
  }

  /**
   * Remove o backup cifrado das chaves BYOK no servidor (`DELETE /finance/byok-backup`).
   */
  async deleteByokBackup(): Promise<void> {
    await this.client.request<void>('/api/v1/finance/byok-backup', {
      method: 'DELETE',
    });
  }

  async getLimits(scope?: string): Promise<FinanceLimitStatus[]> {
    const qs = scope ? `?scope=${encodeURIComponent(scope)}` : '';
    const res = await this.client.request<FinanceLimitStatus[]>(`/api/v1/finance/limits${qs}`);
    return Array.isArray(res) ? res : [];
  }

  async createLimit(rule: FinanceLimitRule): Promise<FinanceLimitStatus> {
    return this.client.request<FinanceLimitStatus>('/api/v1/finance/limits', {
      method: 'POST',
      body: JSON.stringify(rule),
    });
  }

  async getLimitSuggestions(): Promise<FinanceLimitSuggestion[]> {
    const res = await this.client.request<FinanceLimitSuggestion[]>('/api/v1/finance/limits/suggestions');
    return Array.isArray(res) ? res : [];
  }

  async searchTransactions(params: { hide_transfers?: boolean; limit?: number; offset?: number } = {}): Promise<FinanceTransaction[]> {
    const q = new URLSearchParams();
    if (params.hide_transfers) q.set('hide_transfers', 'true');
    if (params.limit) q.set('limit', String(params.limit));
    if (params.offset) q.set('offset', String(params.offset));
    const qs = q.toString() ? `?${q.toString()}` : '';
    const res = await this.client.request<FinanceTransaction[]>(`/api/v1/finance/transactions${qs}`);
    return Array.isArray(res) ? res : [];
  }

  async patchTransaction(
    txId: string,
    payload: {
      category?: string;
      apply_to_merchant?: boolean;
      exclude_from_totals?: boolean;
      is_internal_transfer?: boolean;
      tax_deductible_category?: string;
    },
  ): Promise<{ updated: boolean; id: string }> {
    return this.client.request<{ updated: boolean; id: string }>(`/api/v1/finance/transactions/${txId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  async getTransactionSplits(txId: string): Promise<FinanceTransactionSplit[]> {
    const res = await this.client.request<FinanceTransactionSplit[]>(`/api/v1/finance/transactions/${txId}/splits`);
    return Array.isArray(res) ? res : [];
  }

  async putTransactionSplits(txId: string, splits: FinanceTransactionSplitItem[]): Promise<FinanceTransactionSplit[]> {
    return this.client.request<FinanceTransactionSplit[]>(`/api/v1/finance/transactions/${txId}/splits`, {
      method: 'PUT',
      body: JSON.stringify({ splits }),
    });
  }

  async listReimbursements(txId: string): Promise<FinanceReimbursementLink[]> {
    const res = await this.client.request<FinanceReimbursementLink[]>(`/api/v1/finance/transactions/${txId}/reimbursements`);
    return Array.isArray(res) ? res : [];
  }

  async getReimbursementCandidates(txId: string): Promise<FinanceTransaction[]> {
    const res = await this.client.request<FinanceTransaction[]>(`/api/v1/finance/transactions/${txId}/reimbursement-candidates`);
    return Array.isArray(res) ? res : [];
  }

  async linkReimbursement(
    txId: string,
    payload: { credit_tx_id?: string; reimbursed_amount: number; note?: string },
  ): Promise<FinanceReimbursementLink> {
    return this.client.request<FinanceReimbursementLink>(`/api/v1/finance/transactions/${txId}/reimbursements`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async unlinkReimbursement(txId: string, linkId: string): Promise<void> {
    await this.client.request<void>(`/api/v1/finance/transactions/${txId}/reimbursements/${linkId}`, {
      method: 'DELETE',
    });
  }

  async upsertManualAccount(input: ManualAccountInput): Promise<FinanceAccount> {
    if (input.id) {
      return this.client.request<FinanceAccount>(`/api/v1/finance/manual-accounts/${input.id}`, {
        method: 'PUT',
        body: JSON.stringify(input),
      });
    }
    return this.client.request<FinanceAccount>('/api/v1/finance/manual-accounts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async deleteManualAccount(accountId: string): Promise<void> {
    await this.client.request<void>(`/api/v1/finance/manual-accounts/${accountId}`, { method: 'DELETE' });
  }

  async createManualTransaction(input: ManualTransactionInput): Promise<FinanceTransaction> {
    return this.client.request<FinanceTransaction>('/api/v1/finance/manual-transactions', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async deleteManualTransaction(txId: string): Promise<void> {
    await this.client.request<void>(`/api/v1/finance/manual-transactions/${txId}`, { method: 'DELETE' });
  }

  async getWealthSummary(): Promise<FinanceWealthSummary> {
    return this.client.request<FinanceWealthSummary>('/api/v1/finance/wealth/summary');
  }

  async getWealthHistory(months = 12): Promise<FinanceNetWorthSnapshot[]> {
    const res = await this.client.request<FinanceNetWorthSnapshot[]>(`/api/v1/finance/wealth/history?months=${months}`);
    return Array.isArray(res) ? res : [];
  }

  async getLeaksAudit(months = 12): Promise<FinanceLeaksReport> {
    return this.client.request<FinanceLeaksReport>(`/api/v1/finance/analytics/leaks?months=${months}`);
  }

  async listTags(): Promise<FinanceTag[]> {
    const res = await this.client.request<FinanceTag[]>('/api/v1/finance/tags');
    return Array.isArray(res) ? res : [];
  }

  async upsertTag(tag: FinanceTag): Promise<FinanceTag> {
    if (tag.id) {
      return this.client.request<FinanceTag>(`/api/v1/finance/tags/${tag.id}`, { method: 'PUT', body: JSON.stringify(tag) });
    }
    return this.client.request<FinanceTag>('/api/v1/finance/tags', { method: 'POST', body: JSON.stringify(tag) });
  }

  async deleteTag(tagId: string): Promise<void> {
    await this.client.request<void>(`/api/v1/finance/tags/${tagId}`, { method: 'DELETE' });
  }

  async getTransactionTags(txId: string): Promise<FinanceTag[]> {
    const res = await this.client.request<FinanceTag[]>(`/api/v1/finance/transactions/${txId}/tags`);
    return Array.isArray(res) ? res : [];
  }

  async setTransactionTags(txId: string, tagIds: string[]): Promise<void> {
    await this.client.request<void>(`/api/v1/finance/transactions/${txId}/tags`, {
      method: 'PUT',
      body: JSON.stringify({ tag_ids: tagIds }),
    });
  }

  async listPayableBills(status?: string): Promise<FinancePayableBill[]> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await this.client.request<FinancePayableBill[]>(`/api/v1/finance/bills-payable${qs}`);
    return Array.isArray(res) ? res : [];
  }

  async upsertPayableBill(bill: FinancePayableBill): Promise<FinancePayableBill> {
    if (bill.id) {
      return this.client.request<FinancePayableBill>(`/api/v1/finance/bills-payable/${bill.id}`, {
        method: 'PUT',
        body: JSON.stringify(bill),
      });
    }
    return this.client.request<FinancePayableBill>('/api/v1/finance/bills-payable', {
      method: 'POST',
      body: JSON.stringify(bill),
    });
  }

  async markPayableBillPaid(billId: string): Promise<void> {
    await this.client.request<void>(`/api/v1/finance/bills-payable/${billId}/mark-paid`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async getTaxSummary(year: number): Promise<FinanceTaxSummary> {
    return this.client.request<FinanceTaxSummary>(`/api/v1/finance/tax/summary?year=${year}`);
  }

  async getCalendarSyncPrefs(): Promise<FinanceCalendarSyncPrefs> {
    return this.client.request<FinanceCalendarSyncPrefs>('/api/v1/finance/calendar/sync-prefs');
  }

  async updateCalendarSyncPrefs(prefs: FinanceCalendarSyncPrefs): Promise<FinanceCalendarSyncPrefs> {
    return this.client.request<FinanceCalendarSyncPrefs>('/api/v1/finance/calendar/sync-prefs', {
      method: 'PUT',
      body: JSON.stringify(prefs),
    });
  }

  async syncCalendarNow(): Promise<{ projected_count: number }> {
    return this.client.request<{ projected_count: number }>('/api/v1/finance/calendar/sync-now', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async getBestCardToday(): Promise<BestCardTodayResponse | null> {
    try {
      return await this.client.request<BestCardTodayResponse>('/api/v1/finance/cards/best-today');
    } catch {
      return null;
    }
  }

  async evaluateCanIBuy(payload: {
    amount: number;
    installments?: number;
    category?: string;
    account_id?: string;
  }): Promise<PurchaseAdvisorResponse> {
    return this.client.request<PurchaseAdvisorResponse>('/api/v1/finance/advisor/can-i-buy', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getFinanceRaioX(period: 'monthly' | 'weekly' = 'monthly'): Promise<FinanceRaioXSummary | null> {
    try {
      return await this.client.request<FinanceRaioXSummary>(`/api/v1/finance/raiox?period=${period}`);
    } catch {
      return null;
    }
  }

  async getWebhookConfig(): Promise<FinanceWebhookConfigResponse> {
    return this.client.request<FinanceWebhookConfigResponse>('/api/v1/finance/webhook-config');
  }

  async updateWebhookConfig(payload: {
    enabled: boolean;
    pluggy_webhook_id?: string;
  }): Promise<FinanceWebhookConfigResponse> {
    return this.client.request<FinanceWebhookConfigResponse>('/api/v1/finance/webhook-config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async rotateWebhookSecret(): Promise<FinanceWebhookConfigResponse> {
    return this.client.request<FinanceWebhookConfigResponse>('/api/v1/finance/webhook-config/rotate', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async testWebhookConfig(): Promise<FinanceWebhookTestResponse> {
    return this.client.request<FinanceWebhookTestResponse>('/api/v1/finance/webhook-config/test', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async uploadTransactionReceipt(
    txId: string,
    payload: { mime_type: string; data_base64: string },
  ): Promise<{ id: string }> {
    return this.client.request<{ id: string }>(`/api/v1/finance/transactions/${txId}/receipts`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  getTaxExportUrl(year: number): string {
    return `${this.client.getBaseUrl()}/api/v1/finance/tax/export?year=${year}`;
  }
}
