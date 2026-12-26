import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiClient } from '../../../services/api/client';
import { FeedApi } from '../services/feedApi';
import { FeedFilterKey, FeedItem, FeedPreference } from '../types/feed';

export function useFeed(client: ApiClient, initialFilter: FeedFilterKey = 'para_voce') {
  const api = useMemo(() => new FeedApi(client), [client]);
  const [filter, setFilter] = useState<FeedFilterKey>(initialFilter);
  const [items, setItems] = useState<FeedItem[]>([]);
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
    const prefs = await api.fetchPreferences();
    setPreferences(prefs);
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
    async (id: string, state: 'liked' | 'muted') => {
      await api.sendFeedback(id, state);
      if (state === 'muted') {
        setItems((prev) => prev.filter((it) => it.id !== id));
        setBanner('Vamos mostrar menos cards desse tipo.');
      } else {
        setItems((prev) => prev.map((it) => (it.id === id ? { ...it, feedback_state: 'liked' } : it)));
      }
    },
    [api],
  );

  const handleSnooze = useCallback(async (id: string, duration: '24h' | 'until_monday') => {
    await api.snooze(id, duration);
    setItems((prev) => prev.filter((it) => it.id !== id));
    setBanner(duration === '24h' ? 'Pausado por 24 horas.' : 'Pausado até segunda-feira.');
  }, [api]);

  const handlePromote = useCallback(async (id: string) => {
    await api.promoteToRoutine(id);
    setBanner('Sugestão transformada em Rotina 2.0.');
  }, [api]);

  const handleDiscuss = useCallback(async (id: string) => {
    return api.discuss(id);
  }, [api]);

  const handleToggleTopicMute = useCallback(
    async (topic: string, muted: boolean) => {
      await api.updatePreference(topic, muted ? -0.3 : 0.3, muted);
      await Promise.all([loadPreferences(), load(filter)]);
    },
    [api, filter, load, loadPreferences],
  );

  return {
    filter,
    setFilter,
    items,
    preferences,
    loading,
    banner,
    clearBanner: () => setBanner(null),
    reload: () => load(filter),
    loadPreferences,
    handleCalibrate,
    handleFeedback,
    handleSnooze,
    handlePromote,
    handleDiscuss,
    handleToggleTopicMute,
  };
}
