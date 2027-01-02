import { AppState, Platform, type AppStateStatus } from 'react-native';
import { api } from './api';
import { dataSync, type SyncEventType } from './dataSync';
import type { MainTabType } from '../utils/navigation/pagerNavigation';

const MIN_REVALIDATE_INTERVAL_MS = 10000;
const FOREGROUND_HEARTBEAT_MS = 60000;

export interface RealtimeSyncOptions {
  minIntervalMs?: number;
  heartbeatMs?: number;
  refreshNotifications?: () => Promise<unknown> | void;
}

/**
 * Gerenciador central de sincronização contínua (Stale-While-Revalidate).
 * - Dispara revalidação ao retornar do background, focar aba no browser ou reconectar rede.
 * - Mantém heartbeat silencioso em foreground apenas para o domínio da aba ativa + notificações.
 * - Pausa automaticamente quando em background ou sem sessão autenticada.
 */
export class RealtimeSyncManager {
  private started = false;
  private activeTab: MainTabType = 'chat';
  private isForeground = true;
  private lastSyncAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private cleanupFns: Array<() => void> = [];
  private minIntervalMs: number;
  private heartbeatMs: number;
  private refreshNotifications?: () => Promise<unknown> | void;

  constructor(options?: RealtimeSyncOptions) {
    this.minIntervalMs = options?.minIntervalMs ?? MIN_REVALIDATE_INTERVAL_MS;
    this.heartbeatMs = options?.heartbeatMs ?? FOREGROUND_HEARTBEAT_MS;
    this.refreshNotifications = options?.refreshNotifications;
  }

  configure(options: Partial<RealtimeSyncOptions>): void {
    if (options.minIntervalMs !== undefined) this.minIntervalMs = options.minIntervalMs;
    if (options.heartbeatMs !== undefined) this.heartbeatMs = options.heartbeatMs;
    if (options.refreshNotifications !== undefined) {
      this.refreshNotifications = options.refreshNotifications;
    }
  }

  setActiveTab(tab: MainTabType): void {
    this.activeTab = tab;
  }

  getActiveTab(): MainTabType {
    return this.activeTab;
  }

  private topicsForTab(tab: MainTabType): SyncEventType[] {
    switch (tab) {
      case 'calendar':
      case 'tasks':
        return ['refresh_events', 'refresh_todos', 'refresh_notifications'];
      case 'triggers':
        return ['refresh_triggers', 'refresh_bots', 'refresh_notifications'];
      case 'finance':
        return ['refresh_finance', 'refresh_notifications'];
      case 'booking':
        return ['refresh_bookings', 'refresh_events', 'refresh_notifications'];
      case 'chat':
      case 'profile':
      default:
        return ['refresh_notifications', 'refresh_pending'];
    }
  }

  triggerImmediateSync(explicitTopics?: SyncEventType[], force = false): boolean {
    if (!api.getToken()) return false;
    const now = Date.now();
    if (!force && now - this.lastSyncAt < this.minIntervalMs) {
      return false;
    }
    this.lastSyncAt = now;

    const topics = explicitTopics ?? this.topicsForTab(this.activeTab);
    for (const topic of topics) {
      dataSync.notify(topic);
    }
    if (this.refreshNotifications) {
      try {
        void this.refreshNotifications();
      } catch {
        // noop
      }
    }
    return true;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.isForeground = true;

    const appStateSub = AppState.addEventListener('change', (state: AppStateStatus) => {
      const nextFg = state === 'active';
      const becameFg = !this.isForeground && nextFg;
      this.isForeground = nextFg;
      if (becameFg) {
        this.triggerImmediateSync();
      }
    });
    this.cleanupFns.push(() => appStateSub.remove());

    if (Platform.OS === 'web' && typeof document !== 'undefined' && typeof window !== 'undefined') {
      const onVis = () => {
        const visible = document.visibilityState === 'visible';
        this.isForeground = visible;
        if (visible) this.triggerImmediateSync();
      };
      const onFocus = () => {
        this.isForeground = true;
        this.triggerImmediateSync();
      };
      const onOnline = () => {
        this.triggerImmediateSync(undefined, true);
      };
      document.addEventListener('visibilitychange', onVis);
      window.addEventListener('focus', onFocus);
      window.addEventListener('online', onOnline);
      this.cleanupFns.push(() => {
        document.removeEventListener('visibilitychange', onVis);
        window.removeEventListener('focus', onFocus);
        window.removeEventListener('online', onOnline);
      });
    }

    this.timer = setInterval(() => {
      if (!this.isForeground) return;
      this.triggerImmediateSync();
    }, this.heartbeatMs);
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    while (this.cleanupFns.length > 0) {
      const fn = this.cleanupFns.pop();
      try {
        fn?.();
      } catch {
        // noop
      }
    }
  }
}

export const realtimeSyncManager = new RealtimeSyncManager();
