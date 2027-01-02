import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { api as appApi } from '../../../services/api';
import { ApiClient } from '../../../services/api/client';
import { dataSync } from '../../../services/dataSync';
import { approveNegotiation } from '../../collaborations/services/collaborationsApi';
import { notificationsInboxStore } from '../../notifications/services/notificationsInboxStore';
import { getTaskBucket } from '../../tasks/utils/taskBuckets';
import { FeedApi } from '../services/feedApi';
import { FeedFeedbackState, FeedFilterKey, FeedItem, FeedPreference } from '../types/feed';
import { loadEnrichedNotificationsFeed } from '../utils/feedAggregationHelpers';

const isSyntheticId = (id: string) => id.startsWith('agg-');

export function useFeed(client: ApiClient, initialFilter: FeedFilterKey = 'para_voce') {
  const api = useMemo(() => new FeedApi(client), [client]);
  const [filter, setFilter] = useState<FeedFilterKey>(initialFilter);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [snoozedItems, setSnoozedItems] = useState<FeedItem[]>([]);
  const [preferences, setPreferences] = useState<FeedPreference[]>([]);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const syncUnread = useCallback((list: FeedItem[]) => {
    notificationsInboxStore.setUnreadCount(list.filter((it) => !it.read_at).length);
  }, []);

  const load = useCallback(async (targetFilter: FeedFilterKey) => {
    setLoading(true);
    try {
      const base = await api.fetchItems(targetFilter).catch(() => [] as FeedItem[]);
      const finalItems =
        targetFilter === 'para_voce' ? await loadEnrichedNotificationsFeed(base) : base;
      setItems(finalItems);
      syncUnread(finalItems);
    } finally {
      setLoading(false);
    }
  }, [api, syncUnread]);

  const loadPreferences = useCallback(async () => {
    const [prefs, snoozed] = await Promise.all([
      api.fetchPreferences().catch(() => [] as FeedPreference[]),
      api.fetchSnoozed().catch(() => [] as FeedItem[]),
    ]);
    setPreferences(prefs);
    setSnoozedItems(snoozed);
  }, [api]);

  useEffect(() => {
    void load(filter);
  }, [filter, load]);

  const handleCalibrate = useCallback(
    async (instruction: string) => {
      const trimmed = instruction.trim();
      if (!trimmed) return;
      const res = await api.calibrate(trimmed);
      setBanner(res.message);
      await Promise.all([load(filter), loadPreferences()]);
    },
    [api, filter, load, loadPreferences],
  );

  const handleFeedback = useCallback(
    async (id: string, state: FeedFeedbackState) => {
      if (!isSyntheticId(id)) {
        await api.sendFeedback(id, state).catch(() => {});
      }
      if (state === 'muted') {
        setItems((prev) => {
          const next = prev.filter((it) => it.id !== id);
          syncUnread(next);
          return next;
        });
        setBanner('Tópico silenciado no seu feed.');
      } else if (state === 'less_frequent') {
        setItems((prev) => prev.map((it) => (it.id === id ? { ...it, feedback_state: 'less_frequent' } : it)));
        setBanner('Vamos agrupar esse assunto no resumo diário.');
      } else {
        setItems((prev) => prev.map((it) => (it.id === id ? { ...it, feedback_state: state } : it)));
      }
    },
    [api, syncUnread],
  );

  const handleDismiss = useCallback(
    async (id: string) => {
      const target = items.find((it) => it.id === id);
      setItems((prev) => {
        const next = prev.filter((it) => it.id !== id);
        syncUnread(next);
        return next;
      });
      await notificationsInboxStore.dismissLocal(id);
      if (!isSyntheticId(id)) {
        await api.dismiss(id).catch(() => {});
      } else if (target?.provenance?._inboxId) {
        await appApi.inbox
          .performAction(String(target.provenance._inboxId), 'dismiss')
          .catch(() => {});
      }
      setBanner('Dispensado.');
    },
    [api, items, syncUnread],
  );

  const handleMarkAllRead = useCallback(async () => {
    const nowIso = new Date().toISOString();
    const ids = items.map((it) => it.id);
    setItems((prev) => prev.map((it) => ({ ...it, read_at: it.read_at || nowIso })));
    notificationsInboxStore.setUnreadCount(0);
    await notificationsInboxStore.markAllAsReadLocal(ids);
    await Promise.all([
      api.markAllRead().catch(() => {}),
      appApi.inbox.markAllRead().catch(() => {}),
    ]);
    dataSync.notify('refresh_notifications');
    setBanner('Tudo marcado como lido.');
  }, [api, items]);

  const handleMarkOneRead = useCallback(async (id: string) => {
    const target = items.find((it) => it.id === id);
    if (!target || target.read_at) return;
    const nowIso = new Date().toISOString();
    setItems((prev) => {
      const next = prev.map((it) => (it.id === id ? { ...it, read_at: it.read_at || nowIso } : it));
      syncUnread(next);
      return next;
    });
    await notificationsInboxStore.markAsReadLocal(id);
    if (!isSyntheticId(id)) {
      await api.markRead(id).catch(() => {});
    } else if (target.provenance?._inboxId) {
      await appApi.inbox.markRead(String(target.provenance._inboxId)).catch(() => {});
    }
  }, [api, items, syncUnread]);

  const handleSnooze = useCallback(async (id: string, duration: '24h' | 'until_monday') => {
    if (!isSyntheticId(id)) {
      await api.snooze(id, duration).catch(() => {});
    }
    setItems((prev) => {
      const next = prev.filter((it) => it.id !== id);
      syncUnread(next);
      return next;
    });
    setBanner(duration === '24h' ? 'Pausado por 24 horas.' : 'Pausado até segunda-feira.');
  }, [api, syncUnread]);

  const handleUnsnooze = useCallback(
    async (id: string) => {
      await api.unsnooze(id);
      setSnoozedItems((prev) => prev.filter((it) => it.id !== id));
      await load(filter);
      setBanner('Item reativado no feed.');
    },
    [api, filter, load],
  );

  const handlePromote = useCallback(async (id: string) => {
    if (!isSyntheticId(id)) {
      await api.promoteToRoutine(id).catch(() => {});
    }
    setBanner('Sugestão transformada em rotina.');
  }, [api]);

  const handleExecuteBlockAction = useCallback(
    async (
      item: FeedItem,
      keepVisible = false,
      overrides?: { subject?: string; body?: string; mode?: 'execute' | 'draft' | 'copy' },
    ) => {
      const kind = String(item.provenance?._entityKind || '');
      let successMsg = 'Ação concluída.';
      try {
        if (kind === 'gmail_reply') {
          const to = String(item.provenance?._emailTo || '').trim();
          const subject = overrides?.subject || String(item.provenance?._emailSubject || item.title);
          const body = overrides?.body || item.body_markdown;
          if (!to) return false;
          if (overrides?.mode === 'draft') {
            await appApi.gmail.createDraft({ to, subject, body });
            successMsg = 'Rascunho salvo no Gmail.';
          } else {
            await appApi.gmail.sendEmail({ to, subject, body });
            successMsg = 'E-mail enviado pelo Gmail.';
          }
        } else if (kind === 'payable_bill') {
          const billId = String(item.provenance?._billId || '').trim();
          const barcode = String(item.provenance?._barcodeLine || '').trim();
          if (overrides?.mode === 'copy') {
            if (!barcode) return false;
            await Clipboard.setStringAsync(barcode);
            setBanner('Código copiado para pagar no banco.');
            return true;
          }
          if (billId) await appApi.finance.markPayableBillPaid(billId);
          else if (barcode) await Clipboard.setStringAsync(barcode);
          dataSync.notify('refresh_finance');
          successMsg = billId ? 'Conta marcada como paga.' : 'Código copiado para pagamento.';
        } else if (kind === 'pending_item') {
          const pid = String(item.provenance?._pendingId || '');
          if (!pid) return false;
          await appApi.schedulePendingItem(pid, new Date().toISOString().slice(0, 10));
          dataSync.notify('refresh_pending');
          successMsg = 'Agendado para hoje.';
        } else if (kind === 'bot_pending') {
          const botId = String(item.provenance?._botId || '');
          const confId = String(item.provenance?._confirmationId || '');
          if (!botId || !confId) return false;
          await appApi.resolveBotPending(botId, confId, 'allow_once');
          dataSync.notify('refresh_bots');
        } else if (kind === 'negotiation') {
          const negId = String(item.provenance?._negId || '');
          if (!negId) return false;
          await approveNegotiation(negId, 'app');
          dataSync.notify('refresh_collaborations');
        } else if (kind === 'overdue_tasks') {
          const todos = await appApi.getTodos('pending');
          const now = Date.now();
          const overdue = todos.filter((t) => t.status !== 'completed' && getTaskBucket(t.due_date, now) === 'atr');
          const endToday = new Date();
          endToday.setHours(23, 59, 0, 0);
          await Promise.all(overdue.map((t) => appApi.updateTodo(t.id, { due_date: endToday.toISOString() })));
          dataSync.notify('refresh_todos');
        } else if (kind === 'inbox') {
          const inboxId = String(item.provenance?._inboxId || '');
          const action = String(item.provenance?._inboxAction || 'read');
          if (inboxId) await appApi.inbox.performAction(inboxId, action);
        } else if (item.action_block_id) {
          await api.executeBlockAction(item.action_block_id, 'confirm');
          if (!keepVisible) await api.dismiss(item.id).catch(() => {});
        } else {
          return false;
        }
        const nowIso = new Date().toISOString();
        setItems((prev) => {
          const next = keepVisible
            ? prev.map((it) => (it.id === item.id ? { ...it, read_at: it.read_at || nowIso } : it))
            : prev.filter((it) => it.id !== item.id);
          syncUnread(next);
          return next;
        });
        setBanner(successMsg);
        return true;
      } catch {
        return false;
      }
    },
    [api, syncUnread],
  );

  const handleDiscuss = useCallback(async (id: string) => {
    if (isSyntheticId(id)) {
      const target = items.find((it) => it.id === id);
      return {
        conversation_id: '',
        injected_prompt: target
          ? `Sobre "${target.title}": ${target.body_markdown}`
          : 'Me ajude com esta notificação.',
      };
    }
    void api.markRead(id).catch(() => {});
    return api.discuss(id);
  }, [api, items]);

  const handleToggleTopicMute = useCallback(
    async (topic: string, muted: boolean) => {
      await api.updatePreference(topic, muted ? -0.3 : 0.3, muted);
      await Promise.all([loadPreferences(), load(filter)]);
    },
    [api, filter, load, loadPreferences],
  );

  const unreadCount = useMemo(() => items.filter((it) => !it.read_at).length, [items]);

  return {
    filter,
    setFilter,
    items,
    snoozedItems,
    preferences,
    unreadCount,
    loading,
    banner,
    clearBanner: () => setBanner(null),
    reload: () => load(filter),
    loadPreferences,
    handleCalibrate,
    handleFeedback,
    handleDismiss,
    handleMarkAllRead,
    handleMarkOneRead,
    handleSnooze,
    handleUnsnooze,
    handlePromote,
    handleExecuteBlockAction,
    handleDiscuss,
    handleToggleTopicMute,
  };
}
