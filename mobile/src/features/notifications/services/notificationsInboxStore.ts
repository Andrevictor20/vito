import { DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../../../services/api';
import type { InboxNotification } from './notificationsApi';
import { getTaskBucket } from '../../tasks/utils/taskBuckets';

type UnreadListener = (count: number) => void;

const LOCAL_READ_IDS_PREFIX = '@vito_notif_read_ids_';
const LOCAL_DISMISSED_IDS_PREFIX = '@vito_notif_dismissed_ids_';

async function readIdSet(key: string): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

async function writeIdSet(key: string, set: Set<string>): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(Array.from(set).slice(-300)));
  } catch {
    // noop
  }
}

class NotificationsInboxStore {
  private unreadCount = 0;
  private listeners = new Set<UnreadListener>();
  private currentUserId = 'anon';
  private localReadIds = new Set<string>();
  private localDismissedIds = new Set<string>();

  setUserScope(userId?: string | null): void {
    const next = (userId || '').trim() || 'anon';
    if (this.currentUserId !== next) {
      this.currentUserId = next;
      this.localReadIds = new Set();
      this.localDismissedIds = new Set();
      this.setUnreadCount(0);
    }
  }

  getUnreadCount(): number {
    return this.unreadCount;
  }

  subscribe(listener: UnreadListener): () => void {
    this.listeners.add(listener);
    listener(this.unreadCount);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setUnreadCount(count: number): void {
    const next = Math.max(0, count);
    if (this.unreadCount !== next) {
      this.unreadCount = next;
      this.listeners.forEach((l) => l(next));
      try {
        DeviceEventEmitter.emit('vito:notifications-unread', next);
      } catch {
        // Ambiente Node sem DeviceEventEmitter
      }
    }
  }

  async markAsReadLocal(id: string): Promise<void> {
    this.localReadIds.add(id);
    await writeIdSet(`${LOCAL_READ_IDS_PREFIX}${this.currentUserId}`, this.localReadIds);
  }

  async markAllAsReadLocal(ids: string[]): Promise<void> {
    ids.forEach((id) => this.localReadIds.add(id));
    await writeIdSet(`${LOCAL_READ_IDS_PREFIX}${this.currentUserId}`, this.localReadIds);
    this.setUnreadCount(0);
  }

  async dismissLocal(id: string): Promise<void> {
    this.localDismissedIds.add(id);
    this.localReadIds.add(id);
    await Promise.all([
      writeIdSet(`${LOCAL_DISMISSED_IDS_PREFIX}${this.currentUserId}`, this.localDismissedIds),
      writeIdSet(`${LOCAL_READ_IDS_PREFIX}${this.currentUserId}`, this.localReadIds),
    ]);
  }

  async hydrateLocalFlags(): Promise<{ readIds: Set<string>; dismissedIds: Set<string> }> {
    const [storedRead, storedDismissed] = await Promise.all([
      readIdSet(`${LOCAL_READ_IDS_PREFIX}${this.currentUserId}`),
      readIdSet(`${LOCAL_DISMISSED_IDS_PREFIX}${this.currentUserId}`),
    ]);
    storedRead.forEach((id) => this.localReadIds.add(id));
    storedDismissed.forEach((id) => this.localDismissedIds.add(id));
    return { readIds: this.localReadIds, dismissedIds: this.localDismissedIds };
  }

  async loadMergedNotifications(): Promise<InboxNotification[]> {
    const items: InboxNotification[] = [];
    const seenSourceKeys = new Set<string>();
    let apiResponded = false;

    const [storedRead, storedDismissed] = await Promise.all([
      readIdSet(`${LOCAL_READ_IDS_PREFIX}${this.currentUserId}`),
      readIdSet(`${LOCAL_DISMISSED_IDS_PREFIX}${this.currentUserId}`),
    ]);
    storedRead.forEach((id) => this.localReadIds.add(id));
    storedDismissed.forEach((id) => this.localDismissedIds.add(id));

    try {
      const remote = await api.inbox.listNotifications();
      apiResponded = true;
      for (const n of remote || []) {
        if (n.is_dismissed) continue;
        const sourceKey = n.source_id ? `${n.source_domain}:${n.source_id}` : n.id;
        if (seenSourceKeys.has(sourceKey)) continue;
        seenSourceKeys.add(sourceKey);
        items.push(n);
      }
    } catch {
      // Fallback silencioso para síntese local apenas quando o backend não responder
    }

    if (!apiResponded) {
      try {
        const [bots, todos, meetings] = await Promise.all([
          api.listBots().catch(() => []),
          api.getTodos('pending').catch(() => []),
          api.getMeetings().catch(() => []),
        ]);

        for (const bot of bots || []) {
          const pending = bot.pending?.[0];
          const id = `bot-${bot.id}`;
          if (pending && !seenSourceKeys.has(id) && !this.localDismissedIds.has(id)) {
            seenSourceKeys.add(id);
            items.push({
              id,
              group_key: 'Agora',
              type: 'aprovar',
              source_domain: 'bots',
              source_id: pending.confirmation_id || bot.id,
              bot_id: bot.id,
              bot_skin_json: bot.skin_json,
              title: bot.title,
              body: pending.summary || pending.title || 'Aprovação pendente',
              time_label: 'agora',
              is_unread: !this.localReadIds.has(id),
              actions: [
                { label: 'Recusar', action: 'bot_reject', value: bot.id },
                { label: 'Aprovar', action: 'bot_approve', value: bot.id, primary: true },
              ],
            });
          }
        }

        const now = Date.now();
        const overdueCount = (todos || []).filter(
          (t) => t.status !== 'completed' && getTaskBucket(t.due_date, now) === 'atr'
        ).length;
        if (overdueCount > 0 && !seenSourceKeys.has('tasks-atr') && !this.localDismissedIds.has('tasks-atr')) {
          seenSourceKeys.add('tasks-atr');
          items.push({
            id: 'tasks-atr',
            group_key: 'Hoje',
            type: 'alerta',
            source_domain: 'tasks',
            title: `${overdueCount} ${overdueCount === 1 ? 'tarefa atrasada' : 'tarefas atrasadas'}`,
            body: 'Posso reagendar tudo para hoje em um toque.',
            time_label: 'hoje',
            is_unread: !this.localReadIds.has('tasks-atr'),
            actions: [
              { label: 'Ver tarefas', action: 'go_tasks' },
              { label: 'Reagendar hoje', action: 'reschedule_overdue', primary: true },
            ],
          });
        }

        const activeMeeting = (meetings || []).find((m) => Array.isArray(m.slots) && m.slots.length > 0);
        if (activeMeeting && !seenSourceKeys.has(`bk-${activeMeeting.id}`)) {
          const votes = activeMeeting.participants?.length ?? 0;
          if (votes > 0) {
            items.push({
              id: `bk-${activeMeeting.id}`,
              group_key: 'Ontem',
              type: 'info',
              source_domain: 'booking',
              source_id: activeMeeting.id,
              title: `${activeMeeting.title} ${activeMeeting.status === 'confirmed' ? 'confirmada' : 'com votos'}`,
              body: `${votes} ${votes === 1 ? 'participante votou' : 'participantes votaram'}.`,
              time_label: activeMeeting.status === 'confirmed' ? 'ontem' : 'hoje',
              is_unread: false,
              actions: [{ label: 'Ver votação', action: 'go_booking', value: activeMeeting.id }],
            });
          }
        }
      } catch {
        // Mantém itens já carregados
      }
    }

    const unread = items.filter((i) => i.is_unread).length;
    this.setUnreadCount(unread);
    return items;
  }

  async refreshUnreadCount(): Promise<number> {
    const items = await this.loadMergedNotifications();
    return items.filter((i) => i.is_unread).length;
  }
}

export const notificationsInboxStore = new NotificationsInboxStore();
