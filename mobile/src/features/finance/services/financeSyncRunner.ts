import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../../../services/api';
import * as byokStore from './byokStore';
import { clearPluggyApiKeyCache, getOrRefreshPluggyApiKey, listItems } from './pluggyService';
import { syncPluggyItem, type PluggySyncResult, type SyncMode } from './pluggySync';

const SYNC_LOCK_KEY = 'vito:finance:sync_lock_until';
const LOCK_TTL_MS = 120_000;
const MAX_CONCURRENCY = 2;
const FOLLOW_UP_DELAY_MS = 35_000;
const MAX_FOLLOW_UP_ATTEMPTS = 2;
const SYNC_NOTIF_ID = 'vito-finance-sync-summary';
const LAST_NOTIF_SIG_KEY = 'vito:finance:last_bg_notif_sig';
const LAST_NOTIF_AT_KEY = 'vito:finance:last_bg_notif_at';
const NOTIF_COOLDOWN_MS = 60 * 60 * 1000;

export interface SyncItemReport {
  connectionId: string;
  itemId: string;
  institutionName: string;
  ok: boolean;
  status: string;
  accountsCount: number;
  transactionsCount: number;
  needsReconnect?: boolean;
  pendingFollowUp?: boolean;
  cooldownBlocked?: boolean;
  refreshFailed?: boolean;
  refreshError?: string;
  error?: string;
}

export interface SyncRunReport {
  totalTransactions: number;
  newTransactionsCount: number;
  totalAccounts: number;
  items: SyncItemReport[];
  skippedByLock?: boolean;
  skipReason?: 'lock' | 'missing_keys' | 'no_connections' | 'no_matching_item';
  pendingFollowUp?: boolean;
}

export interface RunFinanceSyncOptions {
  mode?: SyncMode;
  connectionId?: string;
  isBackground?: boolean;
  userInitiated?: boolean;
  followUpAttempt?: number;
  onItemProgress?: (report: SyncItemReport) => void;
}

let inFlightPromise: Promise<SyncRunReport> | null = null;
let followUpTimer: ReturnType<typeof setTimeout> | null = null;

async function acquireStorageLock(forceOverride = false): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(SYNC_LOCK_KEY);
    if (!forceOverride && raw && Number(raw) > Date.now()) {
      return false;
    }
    await AsyncStorage.setItem(SYNC_LOCK_KEY, String(Date.now() + LOCK_TTL_MS));
    return true;
  } catch {
    return true;
  }
}

async function releaseStorageLock(): Promise<void> {
  try {
    await AsyncStorage.removeItem(SYNC_LOCK_KEY);
  } catch {
    // Ignore storage lock cleanup failure
  }
}

async function runWithConcurrency<T>(
  tasks: Array<() => Promise<T>>,
  limit: number,
): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = new Array(tasks.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < tasks.length) {
      const idx = cursor++;
      try {
        const value = await tasks[idx]();
        results[idx] = { status: 'fulfilled', value };
      } catch (reason) {
        results[idx] = { status: 'rejected', reason };
      }
    }
  }

  const workers = Array.from({ length: Math.min(limit, tasks.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * SyncCoordinator: mutex single-flight + isolamento por banco (Promise.allSettled, concorrência 2).
 */
export async function runFinanceSync(options: RunFinanceSyncOptions = {}): Promise<SyncRunReport> {
  if (inFlightPromise) {
    if (!options.userInitiated) {
      return inFlightPromise;
    }
    await inFlightPromise.catch(() => null);
  }

  inFlightPromise = (async (): Promise<SyncRunReport> => {
    const acquired = await acquireStorageLock(Boolean(options.userInitiated));
    if (!acquired) {
      return { totalTransactions: 0, newTransactionsCount: 0, totalAccounts: 0, items: [], skippedByLock: true, skipReason: 'lock' };
    }

    try {
      const keys = (await byokStore.getKeys()) ?? (await byokStore.restoreBackupKeys());
      if (!keys) {
        return { totalTransactions: 0, newTransactionsCount: 0, totalAccounts: 0, items: [], skipReason: 'missing_keys' };
      }

      const conns = await api.finance.getConnections().catch(() => []);
      const apiKey = await getOrRefreshPluggyApiKey(keys.clientId, keys.clientSecret);
      const clientUserId = await byokStore.getClientUserId().catch(() => '');

      type SyncTarget = {
        id: string;
        pluggy_item_id: string;
        institution_name: string;
        last_sync_at?: string;
        last_bank_refresh_at?: string;
        pluggy_last_updated_at?: string;
      };

      const validConns: SyncTarget[] = (Array.isArray(conns) ? conns : [])
        .filter((c) => {
          if (!c.pluggy_item_id) return false;
          if (options.connectionId && c.id !== options.connectionId) return false;
          return true;
        })
        .map((c) => ({
          id: c.id,
          pluggy_item_id: c.pluggy_item_id,
          institution_name: c.institution_name,
          last_sync_at: c.last_sync_at,
          last_bank_refresh_at: c.last_bank_refresh_at,
          pluggy_last_updated_at: c.pluggy_last_updated_at,
        }));

      if (!options.connectionId) {
        const knownItemIds = new Set(validConns.map((c) => c.pluggy_item_id.trim().toLowerCase()));
        const savedIds = await byokStore.getSavedItemIds().catch(() => []);
        for (const sid of savedIds) {
          const clean = sid.trim();
          if (clean && !knownItemIds.has(clean.toLowerCase())) {
            knownItemIds.add(clean.toLowerCase());
            validConns.push({
              id: '',
              pluggy_item_id: clean,
              institution_name: 'Pluggy Passport',
            });
          }
        }
        if (validConns.length === 0) {
          let discovered = clientUserId ? await listItems(apiKey, clientUserId).catch(() => []) : [];
          if (!discovered || discovered.length === 0) {
            discovered = await listItems(apiKey).catch(() => []);
          }
          for (const it of discovered || []) {
            if (it?.id && !knownItemIds.has(it.id.toLowerCase())) {
              knownItemIds.add(it.id.toLowerCase());
              validConns.push({
                id: '',
                pluggy_item_id: it.id,
                institution_name: it.connector?.name || 'Pluggy Passport',
              });
            }
          }
        }
      }

      if (validConns.length === 0) {
        return {
          totalTransactions: 0,
          newTransactionsCount: 0,
          totalAccounts: 0,
          items: [],
          skipReason: options.connectionId ? 'no_matching_item' : 'no_connections',
        };
      }

      const tasks = validConns.map((c) => async (): Promise<SyncItemReport> => {
        try {
          const res: PluggySyncResult = await syncPluggyItem(apiKey, c.pluggy_item_id, undefined, {
            mode: options.mode ?? 'manual',
            connectionId: c.id || undefined,
            lastSyncAt: c.last_sync_at,
            lastBankRefreshAt: c.last_bank_refresh_at,
            pluggyLastUpdatedAt: c.pluggy_last_updated_at,
            isBackground: options.isBackground,
            clientUserId,
            onRefreshApiKey: () => {
              clearPluggyApiKeyCache();
              return getOrRefreshPluggyApiKey(keys.clientId, keys.clientSecret, true);
            },
          });
          const itemReport: SyncItemReport = {
            connectionId: c.id,
            itemId: c.pluggy_item_id,
            institutionName: res.institutionName || c.institution_name,
            ok: !res.needsReconnect,
            status: res.status,
            accountsCount: res.accountsCount,
            transactionsCount: res.transactionsCount,
            needsReconnect: res.needsReconnect,
            pendingFollowUp: res.pendingFollowUp,
            cooldownBlocked: res.cooldownBlocked,
            refreshFailed: res.refreshFailed,
            refreshError: res.refreshError,
            error: res.errorMessage,
          };
          options.onItemProgress?.(itemReport);
          return itemReport;
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Erro desconhecido ao sincronizar';
          if (c.id) {
            await api.finance
              .updateConnectionStatus(c.id, {
                status: 'OUTDATED',
                last_error_code: 'SYNC_ERROR',
                last_error_message: errMsg,
              })
              .catch(() => {});
          }
          const itemReport: SyncItemReport = {
            connectionId: c.id,
            itemId: c.pluggy_item_id,
            institutionName: c.institution_name,
            ok: false,
            status: 'OUTDATED',
            accountsCount: 0,
            transactionsCount: 0,
            error: errMsg,
          };
          options.onItemProgress?.(itemReport);
          return itemReport;
        }
      });

      const settled = await runWithConcurrency(tasks, MAX_CONCURRENCY);
      const items: SyncItemReport[] = settled.map((s, idx) =>
        s.status === 'fulfilled'
          ? s.value
          : {
              connectionId: validConns[idx].id,
              itemId: validConns[idx].pluggy_item_id,
              institutionName: validConns[idx].institution_name,
              ok: false,
              status: 'OUTDATED',
              accountsCount: 0,
              transactionsCount: 0,
              error: s.reason instanceof Error ? s.reason.message : 'Falha isolada',
            },
      );

      const totalTransactions = items.reduce((acc, i) => acc + i.transactionsCount, 0);
      const totalAccounts = items.reduce((acc, i) => acc + i.accountsCount, 0);
      const newTransactionsCount = totalTransactions;
      const pendingFollowUp = items.some((i) => i.pendingFollowUp);
      const attempt = options.followUpAttempt ?? 0;

      if (options.isBackground && newTransactionsCount > 0) {
        try {
          let isAppActive = false;
          try {
            const { AppState } = require('react-native') as typeof import('react-native');
            isAppActive = AppState?.currentState === 'active';
          } catch {
            isAppActive = false;
          }
          if (!isAppActive) {
            const sig = items
              .map((i) => `${i.itemId}:${i.transactionsCount}`)
              .sort()
              .join('|');
            const [prevSig, prevAtRaw] = await Promise.all([
              AsyncStorage.getItem(LAST_NOTIF_SIG_KEY).catch(() => null),
              AsyncStorage.getItem(LAST_NOTIF_AT_KEY).catch(() => null),
            ]);
            const prevAt = prevAtRaw ? Number(prevAtRaw) : 0;
            const now = Date.now();
            const isDuplicateWithinCooldown =
              prevSig === sig && prevAt > 0 && now - prevAt < NOTIF_COOLDOWN_MS;

            if (!isDuplicateWithinCooldown) {
              const Notifications = require('expo-notifications') as typeof import('expo-notifications');
              const hideAmounts = (await AsyncStorage.getItem('vito:finance:privacy_hidden')) === '1';
              const bodyText = hideAmounts
                ? 'Novas movimentações foram sincronizadas com segurança.'
                : newTransactionsCount === 1
                  ? '1 nova movimentação sincronizada.'
                  : `${newTransactionsCount} novas movimentações sincronizadas.`;
              await Notifications.scheduleNotificationAsync({
                identifier: SYNC_NOTIF_ID,
                content: {
                  title: 'Finanças atualizadas',
                  body: bodyText,
                  data: { type: 'finance_sync' },
                },
                trigger: null,
              }).catch(() => {});
              await Promise.all([
                AsyncStorage.setItem(LAST_NOTIF_SIG_KEY, sig).catch(() => {}),
                AsyncStorage.setItem(LAST_NOTIF_AT_KEY, String(now)).catch(() => {}),
              ]);
            }
          }
        } catch {
          // Ambiente sem Notifications nativo (ex.: testes Node)
        }
      }

      if (pendingFollowUp && attempt < MAX_FOLLOW_UP_ATTEMPTS) {
        if (followUpTimer) clearTimeout(followUpTimer);
        followUpTimer = setTimeout(() => {
          followUpTimer = null;
          void runFinanceSync({
            mode: 'quick_sync',
            connectionId: options.connectionId,
            isBackground: true,
            followUpAttempt: attempt + 1,
          }).then((followReport) => {
            if (!followReport.skippedByLock && followReport.totalAccounts > 0) {
              const { dataSync } = require('../../../services/dataSync') as typeof import('../../../services/dataSync');
              dataSync.notify('refresh_finance');
            }
          });
        }, FOLLOW_UP_DELAY_MS);
      }

      return { totalTransactions, newTransactionsCount, totalAccounts, items, pendingFollowUp };
    } finally {
      await releaseStorageLock();
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}

/**
 * Retrocompatível: executa Edge-Sync para todas as conexões e retorna o total de transações processadas.
 */
export async function syncAllUserConnections(): Promise<number> {
  const report = await runFinanceSync({ mode: 'manual' });
  return report.totalTransactions;
}

/**
 * Dispara atualização forçada no banco (PATCH /items/{id}) para uma conexão específica ou todas.
 */
export async function forceBankRefresh(connectionId?: string): Promise<SyncRunReport> {
  return runFinanceSync({ mode: 'force_bank', connectionId });
}
