import type { FinanceAccount, FinanceConnection, FinanceSyncPayload } from '../types/finance';
import {
  getItem,
  listItems,
  PluggyError,
  pluggyFetchWithRetry,
  type PluggyHttpOptions,
  type PluggyItem,
} from './pluggyService';
import { fetchInvestmentsAndLoans } from './pluggyWealthSync';

/**
 * SyncEngine v2 (Edge-Sync Zero IP Leak):
 * - Dispara PATCH /items/{id} respeitando cooldown (2h auto / 15m manual) + polling exponencial
 * - Trata WAITING_USER_INPUT / LOGIN_ERROR / OUTDATED / UPDATING via PATCH /finance/connections/{id}/status
 * - Coleta incremental com overlap de 10 dias para capturar PENDING -> POSTED e estornos
 * - Auto-renova apiKey em 401 quando callback onRefreshApiKey é fornecido
 */
export type SyncMode = 'quick_sync' | 'bank_refresh' | 'manual' | 'force_bank';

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

interface RawRecord {
  [k: string]: unknown;
}

const AUTO_REFRESH_COOLDOWN_MS = 2 * 60 * 60 * 1000;
const MANUAL_REFRESH_COOLDOWN_MS = 60 * 60 * 1000;
const INCREMENTAL_OVERLAP_MS = 10 * 24 * 60 * 60 * 1000;
const POLL_DELAYS_MS = [2000, 3000, 5000, 8000, 10000, 12000];

const RECURRING_PATTERNS = [
  /\bnetflix\b/i, /\bspotify\b/i, /\bgoogle\s*(?:one|workspace|storage|play\s*pass)\b/i,
  /\bamazon\s*prime\b/i, /\bprime\s*video\b/i, /\bicloud\b/i, /\bapple\s*(?:one|music|tv\+|arcade)\b/i,
  /\bclaro\s*(?:residencial|internet|movel|tv|flex|controle|pos|fibra)\b/i,
  /\bvivo\s*(?:fibra|controle|pos|easy|total)\b/i,
  /\btim\s*(?:fibra|controle|pos|black|ultrafibra)\b/i,
  /\bdeezer\b/i, /\bhbo\s*max\b/i, /\bdisney\s*\+?/i, /\buber\s*pass\b/i,
  /\byoutube\s*(?:premium|music)\b/i, /\bchatgpt\s*plus\b/i, /\bopenai\b/i,
  /\bgympass\b/i, /\bwellhub\b/i, /\btotalpass\b/i, /\bsmart\s*fit\b/i,
  /\bassinatura\b/i, /\bmensalidade\b/i, /\bstreaming\b/i, /\bsem\s*parar\b/i, /\bveloe\b/i,
  /\bdropbox\b/i, /\bgithub\b/i, /\bnotion\b/i, /\bcursor\b/i,
  /\bglobo\s*play\b/i, /\bpremiere\b/i, /\btelecine\b/i, /\bparamount\s*\+?\b/i,
];

const NON_SUBSCRIPTION_PATTERNS = [
  /\bdrogaria\b/i, /\bfarm[aá]cia\b/i, /\bmercado\b/i, /\bsupermercado\b/i,
  /\bpadaria\b/i, /\brestaurante\b/i, /\blanchonete\b/i, /\bposto\b/i,
  /\bhortifruti\b/i, /\bpizzaria\b/i, /\bbarbearia\b/i, /\bsal[aã]o\b/i,
  /\bcompra\s+no\s+d[eé]bito\b/i, /\buber\s*\*?\s*trip\b/i, /\buberrides\b/i,
];

function isExplicitSubscription(desc: string, cleanMerchant?: string): boolean {
  const combined = `${desc} ${cleanMerchant || ''}`;
  if (NON_SUBSCRIPTION_PATTERNS.some((p) => p.test(combined))) {
    return false;
  }
  return RECURRING_PATTERNS.some((p) => p.test(desc) || (cleanMerchant ? p.test(cleanMerchant) : false));
}

const results = (j: RawRecord | RawRecord[] | null): RawRecord[] => {
  if (Array.isArray(j)) return j;
  const r = j?.results;
  return Array.isArray(r) ? (r as RawRecord[]) : [];
};

function extractDay(dateStr: unknown): number | undefined {
  if (!dateStr || typeof dateStr !== 'string') return undefined;
  const d = new Date(dateStr);
  const day = d.getUTCDate();
  return isNaN(day) || day < 1 || day > 31 ? undefined : day;
}

function mapPluggyStatus(rawStatus?: string): FinanceConnection['status'] {
  switch (rawStatus) {
    case 'WAITING_USER_INPUT':
      return 'WAITING_USER_INPUT';
    case 'LOGIN_ERROR':
      return 'LOGIN_ERROR';
    case 'OUTDATED':
      return 'OUTDATED';
    case 'UPDATING':
      return 'UPDATING';
    default:
      return 'UPDATED';
  }
}

async function fetchPluggyJson(
  url: string,
  state: { apiKey: string },
  options?: SyncPluggyItemOptions,
  init: RequestInit = {},
): Promise<RawRecord | RawRecord[] | null> {
  const exec = (key: string) =>
    pluggyFetchWithRetry(
      url,
      { ...init, headers: { 'X-API-KEY': key, 'Content-Type': 'application/json', ...(init.headers || {}) } },
      options?.httpOptions,
    );

  let resp = await exec(state.apiKey);
  if (resp.status === 401 && options?.onRefreshApiKey) {
    state.apiKey = await options.onRefreshApiKey();
    resp = await exec(state.apiKey);
  }
  if (!resp.ok) {
    let codeDesc: string | undefined;
    try {
      const errBody = (await resp.json()) as { codeDescription?: string; code?: string; message?: string };
      codeDesc = errBody?.codeDescription || errBody?.code || errBody?.message;
    } catch {
      // ignora corpo não JSON
    }
    if (resp.status === 409 || resp.status === 429) {
      throw new PluggyError(
        'rate_limited',
        `Pluggy em cooldown (HTTP ${resp.status}) em ${url.split('?')[0]}`,
        resp.status,
        codeDesc,
      );
    }
    throw new PluggyError('http', `Pluggy respondeu HTTP ${resp.status} em ${url.split('?')[0]}`, resp.status, codeDesc);
  }
  return (await resp.json()) as RawRecord | RawRecord[];
}

function shouldTriggerBankRefresh(mode: SyncMode, lastBankRefreshAt?: string, pluggyLastUpdatedAt?: string): boolean {
  if (mode === 'quick_sync') return false;
  if (mode === 'force_bank') return true;
  const referenceIso = lastBankRefreshAt || pluggyLastUpdatedAt;
  if (!referenceIso) return true;
  const lastMs = Date.parse(referenceIso);
  if (Number.isNaN(lastMs)) return true;
  const cooldown = mode === 'manual' ? MANUAL_REFRESH_COOLDOWN_MS : AUTO_REFRESH_COOLDOWN_MS;
  return Date.now() - lastMs >= cooldown;
}

async function refreshAndPollItem(
  resolved: string,
  state: { apiKey: string },
  options?: SyncPluggyItemOptions,
): Promise<{
  item: PluggyItem | null;
  refreshedAt?: string;
  cooldownBlocked: boolean;
  refreshFailed: boolean;
  refreshError?: string;
}> {
  const mode = options?.mode ?? 'quick_sync';
  const sleepImpl = options?.httpOptions?.sleepImpl ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let refreshedAt: string | undefined;
  let cooldownBlocked = false;
  let refreshFailed = false;
  let refreshError: string | undefined;

  if (shouldTriggerBankRefresh(mode, options?.lastBankRefreshAt, options?.pluggyLastUpdatedAt)) {
    try {
      await fetchPluggyJson(`https://api.pluggy.ai/items/${encodeURIComponent(resolved)}`, state, options, {
        method: 'PATCH',
        body: JSON.stringify({}),
      });
      refreshedAt = new Date().toISOString();
    } catch (err) {
      if (err instanceof PluggyError && err.kind === 'rate_limited') {
        cooldownBlocked = true;
      } else {
        refreshFailed = true;
        refreshError =
          err instanceof PluggyError
            ? err.codeDescription || err.message
            : err instanceof Error
              ? err.message
              : 'Falha ao solicitar atualização ao banco.';
      }
      console.warn('[PluggySync] PATCH /items falhou:', resolved, err instanceof Error ? err.message : err);
    }
  }

  const maxBudgetMs = options?.isBackground ? 90_000 : 60_000;
  const startedAt = Date.now();
  let item = await getItem(state.apiKey, resolved, options?.httpOptions?.fetchImpl).catch(() => null);
  let pollIdx = 0;

  while (item?.status === 'UPDATING' && Date.now() - startedAt < maxBudgetMs) {
    const delay = POLL_DELAYS_MS[Math.min(pollIdx, POLL_DELAYS_MS.length - 1)];
    await sleepImpl(delay);
    pollIdx += 1;
    item = await getItem(state.apiKey, resolved, options?.httpOptions?.fetchImpl).catch(() => item);
  }

  return { item, refreshedAt, cooldownBlocked, refreshFailed, refreshError };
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
  const mappedStatus = mapPluggyStatus(itemDetails?.status);
  const instFallback = itemDetails?.connector?.name || '';

  if (mappedStatus === 'WAITING_USER_INPUT' || mappedStatus === 'LOGIN_ERROR' || mappedStatus === 'OUTDATED') {
    if (options?.connectionId) {
      const upd: import('../types/finance').FinanceConnectionStatusUpdate = {
        status: mappedStatus,
        pluggy_execution_status: itemDetails?.executionStatus || itemDetails?.status,
        last_error_code: String(itemDetails?.error?.code || mappedStatus),
        last_error_message: String(itemDetails?.error?.message || 'Reconexão necessária no banco.'),
        last_bank_refresh_at: refreshedAt,
        pluggy_last_updated_at: itemDetails?.lastUpdatedAt,
        next_auto_sync_at: itemDetails?.nextAutoSyncAt,
        consent_expires_at: itemDetails?.consentExpiresAt,
      };
      if (options.onUpdateStatusCallback) {
        await options.onUpdateStatusCallback(options.connectionId, upd).catch(() => {});
      } else {
        const { api } = require('../../../services/api') as typeof import('../../../services/api');
        await api.finance.updateConnectionStatus(options.connectionId, upd).catch(() => {});
      }
    }
    return {
      accountsCount: 0,
      transactionsCount: 0,
      itemId: resolved,
      institutionName: instFallback,
      status: mappedStatus,
      needsReconnect: true,
      cooldownBlocked,
      pluggyLastUpdatedAt: itemDetails?.lastUpdatedAt,
      nextAutoSyncAt: itemDetails?.nextAutoSyncAt,
    };
  }

  if (mappedStatus === 'UPDATING') {
    // Não queima last_bank_refresh_at enquanto ainda está UPDATING para não impedir follow-up.
    if (options?.connectionId) {
      const upd: import('../types/finance').FinanceConnectionStatusUpdate = {
        status: 'UPDATING',
        pluggy_execution_status: itemDetails?.executionStatus || 'UPDATING',
        pluggy_last_updated_at: itemDetails?.lastUpdatedAt,
        next_auto_sync_at: itemDetails?.nextAutoSyncAt,
      };
      if (options.onUpdateStatusCallback) {
        await options.onUpdateStatusCallback(options.connectionId, upd).catch(() => {});
      } else {
        const { api } = require('../../../services/api') as typeof import('../../../services/api');
        await api.finance.updateConnectionStatus(options.connectionId, upd).catch(() => {});
      }
    }
    return {
      accountsCount: 0,
      transactionsCount: 0,
      itemId: resolved,
      institutionName: instFallback,
      status: 'UPDATING',
      pendingFollowUp: true,
      cooldownBlocked,
      pluggyLastUpdatedAt: itemDetails?.lastUpdatedAt,
      nextAutoSyncAt: itemDetails?.nextAutoSyncAt,
    };
  }

  const accRaw = results(
    await fetchPluggyJson(`https://api.pluggy.ai/accounts?itemId=${encodeURIComponent(resolved)}`, keyState, options),
  );

  const accounts: NonNullable<FinanceSyncPayload['accounts']> = [];
  for (const a of accRaw) {
    const accType = a.type === 'CREDIT' ? ('CREDIT' as const) : ('BANK' as const);
    const creditData = (a.creditData || {}) as Record<string, unknown>;
    const creditLimit = typeof creditData.creditLimit === 'number' ? creditData.creditLimit : undefined;
    const availableCreditLimit = typeof creditData.availableCreditLimit === 'number' ? creditData.availableCreditLimit : undefined;
    let closingDay = extractDay(creditData.balanceCloseDate);
    let dueDay = extractDay(creditData.balanceDueDate);
    let minimumPayment = typeof creditData.minimumPayment === 'number' ? creditData.minimumPayment : undefined;

    if (accType === 'CREDIT') {
      try {
        const billsRaw = results(
          await fetchPluggyJson(`https://api.pluggy.ai/bills?accountId=${encodeURIComponent(String(a.id))}`, keyState, options),
        );
        if (billsRaw.length > 0) {
          const latestBill = billsRaw[0];
          if (!dueDay) dueDay = extractDay(latestBill.dueDate);
          if (!closingDay) closingDay = extractDay(latestBill.billClosingDate);
          if (typeof latestBill.minimumPaymentAmount === 'number' && !minimumPayment) {
            minimumPayment = latestBill.minimumPaymentAmount;
          }
        }
      } catch {
        // Fallback tolerante caso /bills não esteja disponível
      }
    }

    const rawConnector = String(instFallback || '').trim();
    const isGenericConnector = !rawConnector || /^meu\s*pluggy$/i.test(rawConnector);
    const accMarketing = String(a.marketingName || '').trim();
    const accRawName = String(a.name || '').trim();
    const derivedInst = !isGenericConnector
      ? rawConnector
      : accMarketing && accMarketing.toLowerCase() !== accRawName.toLowerCase()
        ? accMarketing
        : '';

    accounts.push({
      pluggy_account_id: String(a.id),
      institution_name: derivedInst || rawConnector || accMarketing || accRawName,
      account_type: accType,
      account_subtype: a.subtype as FinanceAccount['account_subtype'],
      name: String(a.name || (accType === 'CREDIT' ? 'Cartão de Crédito' : 'Conta Corrente')),
      balance: Number(a.balance || 0),
      credit_limit: creditLimit,
      available_credit_limit: availableCreditLimit,
      currency_code: String(a.currencyCode || 'BRL'),
      closing_day: closingDay,
      due_day: dueDay,
      minimum_payment: minimumPayment,
    });
  }

  const institutionName = accounts[0]?.institution_name || instFallback;
  onProgress?.(4);

  const useIncremental = options?.mode !== 'force_bank';
  const cutoffMs = useIncremental && options?.lastSyncAt ? Date.parse(options.lastSyncAt) - INCREMENTAL_OVERLAP_MS : NaN;
  const createdAtFromIso = !Number.isNaN(cutoffMs) ? new Date(cutoffMs).toISOString() : undefined;
  const transactions: NonNullable<FinanceSyncPayload['transactions']> = [];

  for (const acc of accounts) {
    const pluggyAccountId = String(acc.pluggy_account_id);
    const baseTxUrl = `https://api.pluggy.ai/v2/transactions?accountId=${encodeURIComponent(pluggyAccountId)}`;
    let nextUrl: string | null = createdAtFromIso
      ? `${baseTxUrl}&createdAtFrom=${encodeURIComponent(createdAtFromIso)}`
      : baseTxUrl;
    let pagesFetched = 0;

    while (nextUrl && pagesFetched < 10) {
      let pageData: RawRecord | RawRecord[] | null;
      try {
        pageData = await fetchPluggyJson(nextUrl, keyState, options);
      } catch (txErr) {
        if (
          pagesFetched === 0 &&
          createdAtFromIso &&
          txErr instanceof PluggyError &&
          txErr.status === 400
        ) {
          pageData = await fetchPluggyJson(baseTxUrl, keyState, options);
        } else {
          throw txErr;
        }
      }
      let txs = results(pageData);
      if (pagesFetched === 0 && createdAtFromIso && txs.length === 0) {
        pageData = await fetchPluggyJson(baseTxUrl, keyState, options);
        txs = results(pageData);
      }
      let allOlderThanCutoff = !Number.isNaN(cutoffMs) && txs.length > 0;

      for (const t of txs) {
        const occurredAtStr = String(t.date || new Date().toISOString());
        const occurredMs = Date.parse(occurredAtStr);
        if (!Number.isNaN(cutoffMs) && !Number.isNaN(occurredMs) && occurredMs >= cutoffMs) {
          allOlderThanCutoff = false;
        }

        const rawAmount = Math.abs(Number(t.amount || 0));
        const isDebit = t.type === 'DEBIT' || Number(t.amount || 0) < 0;
        const amount = isDebit ? -rawAmount : rawAmount;
        const transactionType = isDebit ? ('DEBIT' as const) : ('CREDIT' as const);

        const merchant = t.merchant as { name?: string } | undefined;
        const desc = String(t.description || 'Lançamento');
        const cleanMerchant = merchant?.name || (t.merchantName as string | undefined) || undefined;
        const isRecurring = Boolean(
          t.isRecurring ||
          isExplicitSubscription(desc, cleanMerchant),
        );

        const cardMeta = (t.creditCardMetadata || {}) as Record<string, unknown>;
        const installment = (t.installment || {}) as Record<string, unknown>;
        const installmentNumber = Number(cardMeta.installmentNumber ?? installment.number ?? 0) || undefined;
        const totalInstallments = Number(cardMeta.totalInstallments ?? installment.total ?? 0) || undefined;
        const mcc = Number(cardMeta.mcc) || undefined;
        const paymentType = (cardMeta.paymentType as string | undefined) || undefined;
        const txStatus = (t.status as string | undefined) || 'POSTED';

        transactions.push({
          pluggy_account_id: pluggyAccountId,
          pluggy_transaction_id: String(t.id),
          description: desc,
          clean_merchant_name: cleanMerchant,
          amount,
          transaction_type: transactionType,
          payment_method: (t.paymentMethod as string | undefined) || (acc.account_type === 'CREDIT' ? 'CREDIT_CARD' : undefined),
          category: String(t.category || 'Geral'),
          is_recurring: isRecurring,
          occurred_at: occurredAtStr,
          installment_number: installmentNumber,
          total_installments: totalInstallments,
          payment_type: paymentType,
          mcc,
          status: txStatus,
        });
      }

      const rawObj = pageData && typeof pageData === 'object' && !Array.isArray(pageData) ? (pageData as RawRecord) : null;
      const nextQuery = typeof rawObj?.next === 'string' ? rawObj.next.trim() : null;
      if (allOlderThanCutoff && pagesFetched > 0) break;
      nextUrl = nextQuery
        ? nextQuery.startsWith('http')
          ? nextQuery
          : `https://api.pluggy.ai/v2/transactions${nextQuery.startsWith('?') ? nextQuery : `?${nextQuery}`}`
        : null;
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
    institution_name: institutionName || 'Meu Pluggy',
    status: 'UPDATED',
    pluggy_execution_status: itemDetails?.executionStatus || 'SUCCESS',
    last_bank_refresh_at: refreshedAt,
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
    status: 'UPDATED',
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
