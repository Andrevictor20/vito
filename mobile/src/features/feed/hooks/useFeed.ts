import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiClient } from '../../../services/api/client';
import { FeedApi } from '../services/feedApi';
import { FeedFeedbackState, FeedFilterKey, FeedItem, FeedPreference } from '../types/feed';

export function useFeed(client: ApiClient, initialFilter: FeedFilterKey = 'para_voce') {
  const api = useMemo(() => new FeedApi(client), [client]);
  const [filter, setFilter] = useState<FeedFilterKey>(initialFilter);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [snoozedItems, setSnoozedItems] = useState<FeedItem[]>([]);
  const [preferences, setPreferences] = useState<FeedPreference[]>([]);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const load = useCallback(async (targetFilter: FeedFilterKey) => {
    setLoading(true);
    try {
      const data = await api.fetchItems(targetFilter);
      setItems(data);
    } finally {
      setLoading(false);
    }
  }, [api]);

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
      await api.sendFeedback(id, state);
      if (state === 'muted') {
        setItems((prev) => prev.filter((it) => it.id !== id));
        setBanner('Tópico silenciado no seu feed.');
      } else if (state === 'less_frequent') {
        setItems((prev) => prev.map((it) => (it.id === id ? { ...it, feedback_state: 'less_frequent' } : it)));
        setBanner('Vamos agrupar esse assunto no resumo diário.');
      } else {
        setItems((prev) => prev.map((it) => (it.id === id ? { ...it, feedback_state: state } : it)));
      }
    },
    [api],
  );

  const handleDismiss = useCallback(
    async (id: string) => {
      setItems((prev) => prev.filter((it) => it.id !== id));
      await api.dismiss(id);
      setBanner('Marcado como feito.');
    },
    [api],
  );

  const handleMarkAllRead = useCallback(async () => {
    const nowIso = new Date().toISOString();
    setItems((prev) => prev.map((it) => ({ ...it, read_at: it.read_at || nowIso })));
    await api.markAllRead();
    setBanner('Tudo marcado como lido.');
  }, [api]);

  const handleSnooze = useCallback(async (id: string, duration: '24h' | 'until_monday') => {
    await api.snooze(id, duration);
    setItems((prev) => prev.filter((it) => it.id !== id));
    setBanner(duration === '24h' ? 'Pausado por 24 horas.' : 'Pausado até segunda-feira.');
  }, [api]);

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
    await api.promoteToRoutine(id);
    setBanner('Sugestão transformada em rotina.');
  }, [api]);

  const handleExecuteBlockAction = useCallback(
    async (item: FeedItem) => {
      if (!item.action_block_id) return false;
      try {
        await api.executeBlockAction(item.action_block_id, 'confirm');
        await api.dismiss(item.id);
        setItems((prev) => prev.filter((it) => it.id !== item.id));
        setBanner('Ação concluída.');
        return true;
      } catch {
        return false;
      }
    },
    [api],
  );

  const handleDiscuss = useCallback(async (id: string) => {
    void api.markRead(id).catch(() => {});
    return api.discuss(id);
  }, [api]);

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
    handleSnooze,
    handleUnsnooze,
    handlePromote,
    handleExecuteBlockAction,
    handleDiscuss,
    handleToggleTopicMute,
  };
}
