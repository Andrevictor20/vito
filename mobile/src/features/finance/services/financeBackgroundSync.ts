import { dataSync } from '../../../services/dataSync';
import { runFinanceSync } from './financeSyncRunner';

export const FINANCE_BG_FETCH_TASK = 'VITO_FINANCE_BG_FETCH';

export type BackgroundSyncStatus = 'active' | 'unavailable' | 'disabled';

interface TaskManagerLike {
  isAvailableAsync: () => Promise<boolean>;
  isTaskDefined: (taskName: string) => boolean;
  defineTask: (taskName: string, executor: (body: { data?: Record<string, unknown>; error?: unknown }) => Promise<unknown> | void) => void;
}

interface BackgroundFetchLike {
  BackgroundFetchResult?: {
    NoData?: number;
    NewData?: number;
    Failed?: number;
  };
  registerTaskAsync: (
    taskName: string,
    options?: { minimumInterval?: number; stopOnTerminate?: boolean; startOnBoot?: boolean },
  ) => Promise<void>;
}

function loadTaskManager(): TaskManagerLike | null {
  try {
    return require('expo-task-manager') as TaskManagerLike;
  } catch {
    return null;
  }
}

function loadBackgroundFetch(): BackgroundFetchLike | null {
  try {
    return require('expo-background-fetch') as BackgroundFetchLike;
  } catch {
    return null;
  }
}

function ensureTasksDefined(): void {
  const tm = loadTaskManager();
  if (!tm || typeof tm.defineTask !== 'function') return;

  if (!tm.isTaskDefined?.(FINANCE_BG_FETCH_TASK)) {
    const bf = loadBackgroundFetch();
    tm.defineTask(FINANCE_BG_FETCH_TASK, async () => {
      try {
        const report = await runFinanceSync({ mode: 'quick_sync', isBackground: true });
        if (!report.skippedByLock && (report.totalAccounts > 0 || report.totalTransactions > 0)) {
          dataSync.notify('refresh_finance');
          dataSync.notify('refresh_events');
          return bf?.BackgroundFetchResult?.NewData ?? 2;
        }
        return bf?.BackgroundFetchResult?.NoData ?? 1;
      } catch {
        return bf?.BackgroundFetchResult?.Failed ?? 3;
      }
    });
  }
}

export async function getFinanceBackgroundSyncStatus(): Promise<BackgroundSyncStatus> {
  const tm = loadTaskManager();
  if (!tm || typeof tm.isAvailableAsync !== 'function') return 'unavailable';
  try {
    const available = await tm.isAvailableAsync();
    return available ? 'active' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function registerFinanceBackgroundTasks(): Promise<BackgroundSyncStatus> {
  const tm = loadTaskManager();
  if (!tm || typeof tm.isAvailableAsync !== 'function') return 'unavailable';

  try {
    const available = await tm.isAvailableAsync();
    if (!available) return 'unavailable';
  } catch {
    return 'unavailable';
  }

  ensureTasksDefined();

  const bf = loadBackgroundFetch();
  if (bf && typeof bf.registerTaskAsync === 'function') {
    await bf
      .registerTaskAsync(FINANCE_BG_FETCH_TASK, {
        minimumInterval: 15 * 60,
        stopOnTerminate: false,
        startOnBoot: true,
      })
      .catch(() => {});
  }

  return 'active';
}
