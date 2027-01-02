import type { FinanceConnection, FinanceConnectionStatusUpdate, FinanceSyncPayload } from '../types/finance';
import {
  listItems,
  PluggyError,
  type PluggyHttpOptions,
  type PluggyItem,
} from './pluggyService';
import { fetchInvestmentsAndLoans } from './pluggyWealthSync';
import { isGenericPluggyName, resolveConnectionInstitutionName } from '../utils/bankBrands';
import {
  extractDay,
  extractPluggyResults,
  inspectPluggyItemHealth,
  isExplicitSubscription,
  mapPluggyAccount,
  mapPluggyStatus,
  mapPluggyTransaction,
  type RawRecord,
} from './pluggyMappers';
import {
  AUTO_REFRESH_COOLDOWN_MS,
  computeIncrementalCutoff,
  fetchPluggyJson,
  INCREMENTAL_OVERLAP_MS,
  MANUAL_REFRESH_COOLDOWN_MS,
  POLL_DELAYS_MS,
  refreshAndPollItem,
  resolveNextTransactionsUrl,
  shouldTriggerBankRefresh,
  type PluggyCursorOptions,
  type SyncMode,
} from './pluggyCursorStore';

export {
  AUTO_REFRESH_COOLDOWN_MS,
  MANUAL_REFRESH_COOLDOWN_MS,
  INCREMENTAL_OVERLAP_MS,
  POLL_DELAYS_MS,
  computeIncrementalCutoff,
  resolveNextTransactionsUrl,
  fetchPluggyJson,
  shouldTriggerBankRefresh,
  refreshAndPollItem,
  extractDay,
  extractPluggyResults,
  inspectPluggyItemHealth,
  isExplicitSubscription,
  mapPluggyAccount,
  mapPluggyStatus,
  mapPluggyTransaction,
};
export type { SyncMode, PluggyCursorOptions, RawRecord };

/**
 * SyncEngine v2 (Edge-Sync Zero IP Leak):
 * - Dispara PATCH /items/{id} respeitando cooldown (2h auto / 15m manual) + polling exponencial
 * - Trata WAITING_USER_INPUT / LOGIN_ERROR / OUTDATED / UPDATING via PATCH /finance/connections/{id}/status
 * - Coleta incremental com overlap de 10 dias para capturar PENDING -> POSTED e estornos
 * - Auto-renova apiKey em 401 quando callback onRefreshApiKey é fornecido
 */

export interface PluggySyncResult {
  accountsCount: number;
  transactionsCount: number;
  itemId: string;
  institutionName: string;
  status: FinanceConnection['status'];
  needsReconnect?: boolean;
  skippedNoChange?: boolean;
  pendingFollowUp?: boolean;
  cooldownBlocked?: boolean;
  refreshFailed?: boolean;
  refreshError?: string;
  pluggyLastUpdatedAt?: string;
  nextAutoSyncAt?: string;
  errorMessage?: string;
}

export interface SyncPluggyItemOptions {
  mode?: SyncMode;
  connectionId?: string;
  lastSyncAt?: string;
  lastBankRefreshAt?: string;
  pluggyLastUpdatedAt?: string;
  isBackground?: boolean;
  clientUserId?: string;
  onRefreshApiKey?: () => Promise<string>;
  onUpdateStatusCallback?: (connectionId: string, update: import('../types/finance').FinanceConnectionStatusUpdate) => Promise<void>;
  onSyncCompleteCallback?: (payload: FinanceSyncPayload) => Promise<unknown>;
  httpOptions?: PluggyHttpOptions;
}

async function reportConnectionStatus(
  options: SyncPluggyItemOptions | undefined,
  update: FinanceConnectionStatusUpdate,
): Promise<void> {
  if (!options?.connectionId) return;
  if (options.onUpdateStatusCallback) {
    await options.onUpdateStatusCallback(options.connectionId, update).catch(() => {});
  } else {
    const { api } = require('../../../services/api') as typeof import('../../../services/api');
    await api.finance.updateConnectionStatus(options.connectionId, update).catch(() => {});
  }
}

export async function syncPluggyItem(
  apiKey: string,
  itemId?: string,
  onProgress?: (completedCheckpoints: number) => void,
  options?: SyncPluggyItemOptions,
): Promise<PluggySyncResult> {
  const keyState = { apiKey };
  let resolved = itemId ? itemId.trim() : undefined;
  if (!resolved || resolved.startsWith('item_')) {
    try {
      const clientUserId = options?.clientUserId ?? '';
      let items: PluggyItem[] = [];
      if (clientUserId) items = await listItems(keyState.apiKey, clientUserId).catch(() => []);
      if (!items || items.length === 0) items = await listItems(keyState.apiKey).catch(() => []);
      resolved = items[0]?.id;
    } catch (e) {
      if (e instanceof PluggyError && (e.kind === 'list_items_disabled' || e.kind === 'http')) {
        resolved = undefined;
      } else {
        throw e;
      }
    }
  }
  if (!resolved) {
    return { accountsCount: 0, transactionsCount: 0, itemId: '', institutionName: '', status: 'UPDATED' };
  }

  onProgress?.(3);

  const { item: itemDetails, refreshedAt, cooldownBlocked, refreshFailed, refreshError } = await refreshAndPollItem(resolved, keyState, options);
  const health = inspectPluggyItemHealth(itemDetails);
  const instFallback = itemDetails?.connector?.name || '';

  if (!health.healthy) {
    await reportConnectionStatus(options, {
      status: health.mappedStatus,
      pluggy_execution_status: itemDetails?.executionStatus || itemDetails?.status,
      last_error_code: health.errorCode || health.mappedStatus,
      last_error_message: health.errorMessage || 'Reconexão necessária no Pluggy Passport.',
      last_bank_refresh_at: refreshedAt,
      pluggy_last_updated_at: itemDetails?.lastUpdatedAt,
      next_auto_sync_at: itemDetails?.nextAutoSyncAt,
      consent_expires_at: itemDetails?.consentExpiresAt,
    });
    return {
      accountsCount: 0,
      transactionsCount: 0,
      itemId: resolved,
      institutionName: instFallback,
      status: health.mappedStatus,
      needsReconnect: true,
      cooldownBlocked,
      pluggyLastUpdatedAt: itemDetails?.lastUpdatedAt,
      nextAutoSyncAt: itemDetails?.nextAutoSyncAt,
      errorMessage: health.errorMessage,
    };
  }

  const isUpdating = health.updating;
  if (isUpdating) {
    await reportConnectionStatus(options, {
      status: 'UPDATING',
      pluggy_execution_status: itemDetails?.executionStatus || 'UPDATING',
      pluggy_last_updated_at: itemDetails?.lastUpdatedAt,
      next_auto_sync_at: itemDetails?.nextAutoSyncAt,
    });
  }

  const accRaw = extractPluggyResults(
    await fetchPluggyJson(`https://api.pluggy.ai/accounts?itemId=${encodeURIComponent(resolved)}`, keyState, options),
  );

  if (accRaw.length === 0) {
    const emptyMsg = isUpdating
      ? 'O Pluggy Passport ainda está coletando as contas deste banco. Aguarde alguns segundos e sincronize novamente.'
      : 'Nenhuma conta ou cartão foi retornado para este Item ID no Pluggy Passport.';
    if (options?.connectionId && !isUpdating) {
      await reportConnectionStatus(options, {
        status: 'OUTDATED',
        pluggy_execution_status: itemDetails?.executionStatus || 'EMPTY_ACCOUNTS',
        last_error_code: 'NO_ACCOUNTS',
        last_error_message: emptyMsg,
      });
    }
    return {
      accountsCount: 0,
      transactionsCount: 0,
      itemId: resolved,
      institutionName: instFallback,
      status: isUpdating ? 'UPDATING' : 'OUTDATED',
      needsReconnect: !isUpdating,
      pendingFollowUp: isUpdating || undefined,
      cooldownBlocked,
      refreshFailed,
      refreshError,
      pluggyLastUpdatedAt: itemDetails?.lastUpdatedAt,
      nextAutoSyncAt: itemDetails?.nextAutoSyncAt,
      errorMessage: emptyMsg,
    };
  }

  const accounts: NonNullable<FinanceSyncPayload['accounts']> = [];
  for (const a of accRaw) {
    let latestBill: RawRecord | undefined;
    if (a.type === 'CREDIT') {
      try {
        const billsRaw = extractPluggyResults(
          await fetchPluggyJson(`https://api.pluggy.ai/bills?accountId=${encodeURIComponent(String(a.id))}`, keyState, options),
        );
        latestBill = billsRaw[0];
      } catch {
        // Fallback tolerante caso /bills não esteja disponível
      }
    }
    accounts.push(mapPluggyAccount(a, instFallback, latestBill));
  }

  const institutionName = resolveConnectionInstitutionName(instFallback, accounts);
  if (institutionName && !isGenericPluggyName(institutionName)) {
    for (const acc of accounts) {
      if (isGenericPluggyName(acc.institution_name)) {
        acc.institution_name = institutionName;
      }
    }
  }
  onProgress?.(4);

  const { cutoffMs, createdAtFromIso } = computeIncrementalCutoff(options?.mode, options?.lastSyncAt);
  const transactions: NonNullable<FinanceSyncPayload['transactions']> = [];

  for (const acc of accounts) {
    const pluggyAccountId = String(acc.pluggy_account_id);
    const baseTxUrl = `https://api.pluggy.ai/v2/transactions?accountId=${encodeURIComponent(pluggyAccountId)}&pageSize=500`;
    let nextUrl: string | null = createdAtFromIso
      ? `${baseTxUrl}&createdAtFrom=${encodeURIComponent(createdAtFromIso)}`
      : baseTxUrl;
    let pagesFetched = 0;

    while (nextUrl && pagesFetched < 50) {
      let pageData: RawRecord | RawRecord[] | null;
      try {
        pageData = await fetchPluggyJson(nextUrl, keyState, options);
      } catch (txErr) {
        if (pagesFetched === 0 && createdAtFromIso && txErr instanceof PluggyError && txErr.status === 400) {
          pageData = await fetchPluggyJson(baseTxUrl, keyState, options);
        } else {
          throw txErr;
        }
      }
      let txs = extractPluggyResults(pageData);
      if (pagesFetched === 0 && createdAtFromIso && txs.length === 0) {
        pageData = await fetchPluggyJson(baseTxUrl, keyState, options);
        txs = extractPluggyResults(pageData);
      }
      let allOlderThanCutoff = !Number.isNaN(cutoffMs) && txs.length > 0;

      for (const t of txs) {
        const occurredAtStr = String(t.date || new Date().toISOString());
        const occurredMs = Date.parse(occurredAtStr);
        if (!Number.isNaN(cutoffMs) && !Number.isNaN(occurredMs) && occurredMs >= cutoffMs) {
          allOlderThanCutoff = false;
        }
        transactions.push(mapPluggyTransaction(t, pluggyAccountId, acc.account_type, occurredAtStr));
      }

      if (allOlderThanCutoff && pagesFetched > 0) break;
      nextUrl = resolveNextTransactionsUrl(pageData);
      pagesFetched += 1;
    }
  }
  onProgress?.(5);

  const { investments, loans } = await fetchInvestmentsAndLoans(resolved, institutionName, (url) =>
    fetchPluggyJson(url, keyState, options),
  );

  const syncPayload: FinanceSyncPayload = {
    connection_id: options?.connectionId,
    pluggy_item_id: resolved,
    connector_id: itemDetails?.connector?.id ?? 200,
    institution_name: institutionName || 'Pluggy Passport',
    status: isUpdating ? 'UPDATING' : 'UPDATED',
    pluggy_execution_status: itemDetails?.executionStatus || (isUpdating ? 'UPDATING' : 'SUCCESS'),
    last_bank_refresh_at: isUpdating ? undefined : refreshedAt,
    pluggy_last_updated_at: itemDetails?.lastUpdatedAt,
    next_auto_sync_at: itemDetails?.nextAutoSyncAt,
    consent_expires_at: itemDetails?.consentExpiresAt,
    accounts,
    transactions,
    ...(investments.length > 0 ? { investments } : {}),
    ...(loans.length > 0 ? { loans } : {}),
  };
  if (options?.onSyncCompleteCallback) {
    await options.onSyncCompleteCallback(syncPayload);
  } else {
    const { api } = require('../../../services/api') as typeof import('../../../services/api');
    await api.finance.sync(syncPayload);
  }
  onProgress?.(6);

  return {
    accountsCount: accounts.length,
    transactionsCount: transactions.length,
    itemId: resolved,
    institutionName,
    status: isUpdating ? 'UPDATING' : 'UPDATED',
    pendingFollowUp: isUpdating || undefined,
    cooldownBlocked,
    refreshFailed,
    refreshError,
    pluggyLastUpdatedAt: itemDetails?.lastUpdatedAt,
    nextAutoSyncAt: itemDetails?.nextAutoSyncAt,
  };
}

/** Descobre e sincroniza todos os itens conectados na Pluggy durante o onboarding (multi-banco). */
export async function syncAllDiscoveredItems(
  apiKey: string,
  onProgress?: (completedCheckpoints: number) => void,
  options?: SyncPluggyItemOptions,
): Promise<PluggySyncResult[]> {
  let items: PluggyItem[] = [];
  try {
    const clientUserId = options?.clientUserId ?? '';
    if (clientUserId) items = await listItems(apiKey, clientUserId).catch(() => []);
    if (!items || items.length === 0) items = await listItems(apiKey).catch(() => []);
  } catch (e) {
    if (e instanceof PluggyError && (e.kind === 'list_items_disabled' || e.kind === 'http')) {
      return [];
    }
    throw e;
  }
  if (!items || items.length === 0) return [];

  const out: PluggySyncResult[] = [];
  for (const item of items) {
    if (!item?.id) continue;
    const res = await syncPluggyItem(apiKey, item.id, onProgress, options);
    out.push(res);
  }
  return out;
}
