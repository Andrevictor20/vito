import { DeviceEventEmitter } from 'react-native';
import * as Notifications from 'expo-notifications';
import { dataSync } from '../../../services/dataSync';
import { runFinanceSync } from './financeSyncRunner';

export const FINANCE_BG_SYNC_TASK = 'VITO_FINANCE_BG_SYNC';
export const FINANCE_BG_FETCH_TASK = 'VITO_FINANCE_BG_FETCH';
export const WEBHOOK_TEST_ACK_EVENT = 'vito:webhook-test-ack';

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

function extractPushData(payload?: Record<string, unknown>): Record<string, unknown> {
  if (!payload) return {};
  const notif = payload.notification as { request?: { content?: { data?: Record<string, unknown> } } } | undefined;
  const nested = notif?.request?.content?.data;
  if (nested && typeof nested === 'object') return nested;
  const direct = payload.data;
  if (direct && typeof direct === 'object') return direct as Record<string, unknown>;
  return payload;
}

export async function handleFinancePushPayload(data: Record<string, unknown>): Promise<boolean> {
  if (data.type !== 'finance_pluggy_sync') return false;

  if (data.test === true) {
    DeviceEventEmitter.emit(WEBHOOK_TEST_ACK_EVENT, data);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Conexão em tempo real verificada',
        body: 'Seu aparelho recebeu o sinal de teste de Finanças com sucesso.',
        data: { type: 'finance_sync', test: true },
        ...(typeof Notifications.AndroidNotificationPriority !== 'undefined'
          ? { priority: Notifications.AndroidNotificationPriority.DEFAULT }
          : {}),
      },
      trigger: null,
    }).catch(() => {});
    return true;
  }

  const report = await runFinanceSync({ mode: 'quick_sync', isBackground: true }).catch(() => null);
  if (report && !report.skippedByLock && (report.totalAccounts > 0 || report.totalTransactions > 0)) {
    dataSync.notify('refresh_finance');
  }
  return Boolean(report && report.totalTransactions > 0);
}

function ensureTasksDefined(): void {
  const tm = loadTaskManager();
  if (!tm || typeof tm.defineTask !== 'function') return;

  if (!tm.isTaskDefined?.(FINANCE_BG_SYNC_TASK)) {
    tm.defineTask(FINANCE_BG_SYNC_TASK, async ({ data, error }) => {
      if (error) return;
      const pushData = extractPushData(data);
      await handleFinancePushPayload(pushData);
    });
  }

  if (!tm.isTaskDefined?.(FINANCE_BG_FETCH_TASK)) {
    const bf = loadBackgroundFetch();
    tm.defineTask(FINANCE_BG_FETCH_TASK, async () => {
      try {
        const report = await runFinanceSync({ mode: 'quick_sync', isBackground: true });
        if (!report.skippedByLock && (report.totalAccounts > 0 || report.totalTransactions > 0)) {
          dataSync.notify('refresh_finance');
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

  try {
    const regNotif = (Notifications as unknown as { registerTaskAsync?: (name: string) => Promise<void> }).registerTaskAsync;
    if (typeof regNotif === 'function') {
      await regNotif(FINANCE_BG_SYNC_TASK).catch(() => {});
    }
  } catch {
    // Best-effort registration
  }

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
