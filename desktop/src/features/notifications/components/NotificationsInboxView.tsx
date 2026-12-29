import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { api } from '@/services/api';
import { notificationsInboxStore } from '@/services/notificationsInboxStore';
import type {
  InboxNotification,
  InboxNotificationAction,
  InboxNotificationGroup,
} from '@/services/api/notifications/inboxNotificationsApi';
import { useUIStore } from '@/store/uiStore';
import { NotificationItemCard } from './NotificationItemCard';

const GROUP_ORDER: ReadonlyArray<InboxNotificationGroup> = ['Agora', 'Hoje', 'Ontem'];

export const NotificationsInboxView: React.FC = () => {
  const navigate = useNavigate();
  const setUnreadCount = useUIStore((s) => s.setUnreadCount);

  const [items, setItems] = useState<InboxNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await notificationsInboxStore.loadMergedNotifications();
      setItems(list);
      setUnreadCount(list.filter((n) => n.is_unread).length);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [setUnreadCount]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await api.inbox.markAllRead();
      setItems((prev) => prev.map((item) => ({ ...item, is_unread: false })));
      setUnreadCount(0);
    } catch {
      // mantém estado local se offline
    } finally {
      setMarkingAll(false);
    }
  };

  const handleAction = async (item: InboxNotification, action: InboxNotificationAction) => {
    const actionKey = action.action || action.id || 'read';
    if (actionKey === 'go_tasks') {
      navigate('/planos?tab=tarefas');
      return;
    }
    if (actionKey === 'go_booking') {
      navigate('/planos?tab=booking');
      return;
    }

    setBusyId(item.id);
    try {
      if ((actionKey === 'bot_approve' || actionKey === 'bot_reject') && item.source_id && item.bot_id) {
        const decision = actionKey === 'bot_approve' ? 'allow_once' : 'deny';
        await api.routinesApi
          .resolvePending(item.bot_id, item.source_id, decision)
          .catch(() => api.inbox.performAction(item.id, actionKey));
      } else {
        await api.inbox.performAction(item.id, actionKey);
      }

      setItems((prev) => {
        const next = prev.map((entry) =>
          entry.id === item.id ? { ...entry, is_unread: false } : entry
        );
        setUnreadCount(next.filter((n) => n.is_unread).length);
        return next;
      });
    } finally {
      setBusyId(null);
    }
  };

  const unreadTotal = items.filter((n) => n.is_unread).length;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[var(--bg-surface)]">
      <div className="px-6 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-4 shrink-0">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Notificações
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {unreadTotal > 0 ? `${unreadTotal} não lida(s)` : 'Tudo em dia'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="h-8 w-8 rounded-full border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            aria-label="Atualizar notificações"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => void handleMarkAllRead()}
            disabled={markingAll || unreadTotal === 0}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-40"
          >
            <CheckCheck size={14} />
            <span>Marcar todas como lidas</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
        {loading && items.length === 0 ? (
          <div className="max-w-2xl mx-auto space-y-3">
            {[1, 2, 3].map((k) => (
              <div
                key={k}
                className="h-20 rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] animate-pulse"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="max-w-md mx-auto py-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] text-[var(--text-primary)] mx-auto flex items-center justify-center">
              <Bell size={22} />
            </div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Tudo em dia!
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Novas aprovações de rotinas, tarefas atrasadas e votações aparecerão aqui.
            </p>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto space-y-6">
            {GROUP_ORDER.map((group) => {
              const groupItems = items.filter((i) => i.group_key === group);
              if (groupItems.length === 0) return null;
              return (
                <section key={group} className="space-y-2.5">
                  <h3 className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-secondary)] px-1">
                    {group}
                  </h3>
                  <div className="space-y-2.5">
                    {groupItems.map((item) => (
                      <NotificationItemCard
                        key={item.id}
                        item={item}
                        busy={busyId === item.id}
                        onAction={(it, act) => void handleAction(it, act)}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
