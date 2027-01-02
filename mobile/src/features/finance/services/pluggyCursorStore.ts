import {
  getItem,
  PluggyError,
  pluggyFetchWithRetry,
  type PluggyHttpOptions,
  type PluggyItem,
} from './pluggyService';
import type { RawRecord } from './pluggyMappers';

export type SyncMode = 'quick_sync' | 'bank_refresh' | 'manual' | 'force_bank';

export interface PluggyCursorOptions {
  mode?: SyncMode;
  lastSyncAt?: string;
  lastBankRefreshAt?: string;
  pluggyLastUpdatedAt?: string;
  isBackground?: boolean;
  onRefreshApiKey?: () => Promise<string>;
  httpOptions?: PluggyHttpOptions;
}

export const AUTO_REFRESH_COOLDOWN_MS = 2 * 60 * 60 * 1000;
export const MANUAL_REFRESH_COOLDOWN_MS = 60 * 60 * 1000;
export const INCREMENTAL_OVERLAP_MS = 10 * 24 * 60 * 60 * 1000;
export const POLL_DELAYS_MS = [2000, 3000, 5000, 8000, 10000, 12000];

export function computeIncrementalCutoff(mode?: SyncMode, lastSyncAt?: string): {
  cutoffMs: number;
  createdAtFromIso?: string;
} {
  const useIncremental = mode !== 'force_bank';
  const cutoffMs = useIncremental && lastSyncAt ? Date.parse(lastSyncAt) - INCREMENTAL_OVERLAP_MS : NaN;
  const createdAtFromIso = !Number.isNaN(cutoffMs) ? new Date(cutoffMs).toISOString() : undefined;
  return { cutoffMs, createdAtFromIso };
}

export function resolveNextTransactionsUrl(pageData: RawRecord | RawRecord[] | null): string | null {
  const rawObj =
    pageData && typeof pageData === 'object' && !Array.isArray(pageData) ? (pageData as RawRecord) : null;
  const nextQuery = typeof rawObj?.next === 'string' ? rawObj.next.trim() : null;
  if (!nextQuery) return null;
  if (nextQuery.startsWith('http')) return nextQuery;
  return `https://api.pluggy.ai/v2/transactions${nextQuery.startsWith('?') ? nextQuery : `?${nextQuery}`}`;
}

export async function fetchPluggyJson(
  url: string,
  state: { apiKey: string },
  options?: PluggyCursorOptions,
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

export function shouldTriggerBankRefresh(
  mode: SyncMode,
  lastBankRefreshAt?: string,
  pluggyLastUpdatedAt?: string,
): boolean {
  if (mode === 'quick_sync') return false;
  if (mode === 'force_bank') return true;
  const referenceIso = lastBankRefreshAt || pluggyLastUpdatedAt;
  if (!referenceIso) return true;
  const lastMs = Date.parse(referenceIso);
  if (Number.isNaN(lastMs)) return true;
  const cooldown = mode === 'manual' ? MANUAL_REFRESH_COOLDOWN_MS : AUTO_REFRESH_COOLDOWN_MS;
  return Date.now() - lastMs >= cooldown;
}

export async function refreshAndPollItem(
  resolved: string,
  state: { apiKey: string },
  options?: PluggyCursorOptions,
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
      if (
        err instanceof PluggyError &&
        (err.kind === 'rate_limited' || err.status === 403 || err.status === 400 || err.status === 405)
      ) {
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
  let item = await getItem(state.apiKey, resolved, options?.httpOptions?.fetchImpl, true);
  let pollIdx = 0;

  while (item?.status === 'UPDATING' && Date.now() - startedAt < maxBudgetMs) {
    const delay = POLL_DELAYS_MS[Math.min(pollIdx, POLL_DELAYS_MS.length - 1)];
    await sleepImpl(delay);
    pollIdx += 1;
    item = await getItem(state.apiKey, resolved, options?.httpOptions?.fetchImpl, false).catch(() => item);
  }

  return { item, refreshedAt, cooldownBlocked, refreshFailed, refreshError };
}
