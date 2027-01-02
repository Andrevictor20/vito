import { useState, useEffect, useCallback, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../../../services/api';
import { dataSync } from '../../../services/dataSync';
import { Routines2Api } from '../services/routinesApi';
import {
  DEFAULT_APPS_CATALOG,
  DEFAULT_BOT_TEMPLATES,
  DEFAULT_SKILL_PACKAGES,
} from '../data/routinesCatalogFallback';
import {
  ActionPolicy,
  Bot,
  BotAppInfo,
  BotTemplate,
  CreateBotPayload,
  PendingResolutionDecision,
  SkillPackage,
  UpdateBotPayload,
} from '../types/routines';
import { isAlwaysAskAction } from '../utils/routineHelpers';
import { mergeRoutineMeta, normalizeBot } from '../utils/routineNormalizers';
import {
  BotsSyncStatus,
  classifyBotsSyncError,
} from '../utils/routinesOnda1Helpers';

const BOTS_CACHE_PREFIX = '@vito_bots_cache_v1';

interface CachedBotsBundle {
  bots: Bot[];
  savedAt: string;
}

export const useBots = (userId?: string) => {
  const [bots, setBots] = useState<Bot[]>([]);
  const [templates, setTemplates] = useState<BotTemplate[]>(DEFAULT_BOT_TEMPLATES);
  const [skills, setSkills] = useState<SkillPackage[]>(DEFAULT_SKILL_PACKAGES);
  const [apps, setApps] = useState<BotAppInfo[]>(DEFAULT_APPS_CATALOG);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<BotsSyncStatus>('ok');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const hasCacheRef = useRef(false);

  const isOfflineCache = syncStatus === 'offline';

  const cacheKey = `${BOTS_CACHE_PREFIX}_${userId || 'anon'}`;

  const saveCache = useCallback(
    async (nextBots: Bot[]) => {
      try {
        const savedAt = new Date().toISOString();
        const bundle: CachedBotsBundle = {
          bots: nextBots,
          savedAt,
        };
        hasCacheRef.current = true;
        setLastSyncedAt(savedAt);
        await AsyncStorage.setItem(cacheKey, JSON.stringify(bundle));
      } catch {
        // Cache persist failure is non-fatal
      }
    },
    [cacheKey]
  );

  const loadCache = useCallback(async (): Promise<boolean> => {
    try {
      const raw = await AsyncStorage.getItem(cacheKey);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as CachedBotsBundle;
      if (Array.isArray(parsed.bots)) {
        hasCacheRef.current = true;
        setBots(parsed.bots.map(normalizeBot));
        if (parsed.savedAt) {
          setLastSyncedAt(parsed.savedAt);
        }
        return true;
      }
    } catch {
      // Ignore corrupt cache
    }
    return false;
  }, [cacheKey]);

  const fetchAll = useCallback(
    async (isRefresh = false) => {
      if (inFlightRef.current) {
        return inFlightRef.current;
      }

      const task = (async () => {
        if (isRefresh) {
          setRefreshing(true);
        }
        setError(null);

        // Catálogo é independente: falha nele nunca derruba listBots().
        void Promise.allSettled([
          api.getBotCatalogTemplates(),
          api.getBotCatalogSkills(),
          api.getBotApps(),
        ]).then(([tplRes, skillRes, appsRes]) => {
          if (tplRes.status === 'fulfilled') setTemplates(tplRes.value);
          if (skillRes.status === 'fulfilled') setSkills(skillRes.value);
          if (appsRes.status === 'fulfilled') setApps(appsRes.value);
        });

        try {
          const [botsSettled, routinesSettled] = await Promise.allSettled([
            api.listBots(),
            api.get<unknown>('/api/v1/routines'),
          ]);

          if (botsSettled.status !== 'fulfilled') {
            throw botsSettled.reason;
          }

          let botsRes = botsSettled.value;
          if (routinesSettled.status === 'fulfilled' && routinesSettled.value) {
            const payload = routinesSettled.value as
              | Record<string, unknown>[]
              | { routines?: Record<string, unknown>[] };
            const list = Array.isArray(payload)
              ? payload
              : Array.isArray(payload.routines)
                ? payload.routines
                : [];
            if (list.length > 0) {
              const byId = new Map<string, Record<string, unknown>>();
              for (const item of list) {
                if (item && typeof item.id === 'string') {
                  byId.set(item.id, item);
                }
              }
              const existingIds = new Set(botsRes.map((b) => b.id));
              botsRes = botsRes.map((b) => {
                const meta = byId.get(b.id);
                return meta ? mergeRoutineMeta(b, meta) : b;
              });
              for (const item of list) {
                if (item && typeof item.id === 'string' && !existingIds.has(item.id)) {
                  const base = normalizeBot({
                    id: item.id,
                    title: typeof item.title === 'string' ? item.title : 'Rotina',
                    goal: typeof item.goal_text === 'string' ? item.goal_text : '',
                    category: typeof item.category === 'string' ? item.category : 'geral',
                    status: item.enabled === false ? 'paused' : 'active',
                  });
                  botsRes.push(mergeRoutineMeta(base, item));
                  existingIds.add(item.id);
                }
              }
            }
          }

          setBots(botsRes);
          setSyncStatus('ok');
          setSyncWarning(null);
          await saveCache(botsRes);
        } catch (err) {
          const hasCache = hasCacheRef.current || (await loadCache());
          const status = classifyBotsSyncError(err);
          if (hasCache) {
            setSyncStatus(status);
            setSyncWarning(
              status === 'offline'
                ? 'Sem internet · exibindo cache local'
                : 'Não foi possível atualizar agora · exibindo dados salvos'
            );
            setError(null);
          } else {
            setSyncStatus(status);
            setSyncWarning(null);
            setError(
              err instanceof Error
                ? err.message
                : 'Não foi possível carregar suas rotinas agora.'
            );
          }
        } finally {
          setLoading(false);
          setRefreshing(false);
          inFlightRef.current = null;
        }
      })();

      inFlightRef.current = task;
      return task;
    },
    [loadCache, saveCache]
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      await loadCache();
      if (mounted) {
        await fetchAll(false);
      }
    })();

    const unsub1 = dataSync.subscribe('refresh_bots', () => fetchAll(true));
    const unsub2 = dataSync.subscribe('refresh_triggers', () => fetchAll(true));
    const unsub3 = dataSync.subscribe('refresh_all', () => fetchAll(true));
    return () => {
      mounted = false;
      unsub1();
      unsub2();
      unsub3();
    };
  }, [fetchAll, loadCache]);

  const onRefresh = useCallback(() => {
    return fetchAll(true);
  }, [fetchAll]);

  const createBot = useCallback(
    async (payload: CreateBotPayload): Promise<Bot> => {
      const created = await api.createBot(payload);
      setBots((prev) => {
        const next = [created, ...prev];
        void saveCache(next);
        return next;
      });
      return created;
    },
    [saveCache]
  );

  const updateBot = useCallback(
    async (id: string, payload: UpdateBotPayload): Promise<Bot> => {
      const updated = await api.updateBot(id, payload);
      setBots((prev) => {
        const next = prev.map((b) => (b.id === id ? updated : b));
        void saveCache(next);
        return next;
      });
      return updated;
    },
    [saveCache]
  );

  const toggleBot = useCallback(
    async (bot: Bot): Promise<Bot> => {
      const nextStatus = bot.status === 'active' ? 'paused' : 'active';
      setBots((prev) => prev.map((b) => (b.id === bot.id ? { ...b, status: nextStatus } : b)));
      try {
        const updated = await api.updateBot(bot.id, { status: nextStatus });
        setBots((prev) => {
          const next = prev.map((b) => (b.id === bot.id ? updated : b));
          void saveCache(next);
          return next;
        });
        return updated;
      } catch (err) {
        setBots((prev) => prev.map((b) => (b.id === bot.id ? bot : b)));
        throw err;
      }
    },
    [saveCache]
  );

  const deleteBot = useCallback(
    async (id: string): Promise<void> => {
      setBots((prev) => {
        const next = prev.filter((b) => b.id !== id);
        void saveCache(next);
        return next;
      });
      await api.deleteBot(id);
    },
    [saveCache]
  );

  const loadBotDetails = useCallback(async (id: string): Promise<Bot | null> => {
    try {
      const detailed = await api.getBot(id);
      setBots((prev) => prev.map((b) => (b.id === id ? detailed : b)));
      return detailed;
    } catch {
      return null;
    }
  }, []);

  const runBot = useCallback(
    async (id: string) => {
      const report = await api.runBot(id);
      await fetchAll(false);
      await loadBotDetails(id);
      return report;
    },
    [fetchAll, loadBotDetails]
  );

  const resolvePending = useCallback(
    async (
      botId: string,
      confirmationId: string,
      decision: PendingResolutionDecision,
      alwaysAsk?: boolean
    ) => {
      if (alwaysAsk && decision === 'always_allow') {
        throw new Error('Ação protegida não permite "Sempre permitir".');
      }
      await api.resolveBotPending(botId, confirmationId, decision, alwaysAsk);
      setBots((prev) =>
        prev.map((b) =>
          b.id === botId
            ? {
                ...b,
                pending: (b.pending ?? []).filter((p) => p.confirmation_id !== confirmationId),
              }
            : b
        )
      );
      fetchAll(false);
    },
    [fetchAll]
  );

  const updateActionPolicy = useCallback(
    async (botId: string, actionKey: string, policy: ActionPolicy, alwaysAsk?: boolean) => {
      if (isAlwaysAskAction(actionKey, alwaysAsk) && policy === 'auto') {
        throw new Error('Esta ação sempre exige aprovação antes de executar.');
      }
      const updated = await api.updateBotAction(botId, actionKey, policy, alwaysAsk);
      setBots((prev) => prev.map((b) => (b.id === botId ? updated : b)));
      return updated;
    },
    []
  );

  const addAction = useCallback(
    async (botId: string, actionKey: string, policy: ActionPolicy, alwaysAsk?: boolean) => {
      const updated = await api.addBotAction(botId, {
        action_key: actionKey,
        policy,
        always_ask: alwaysAsk,
      });
      setBots((prev) => prev.map((b) => (b.id === botId ? updated : b)));
      return updated;
    },
    []
  );

  const removeAction = useCallback(async (botId: string, actionKey: string) => {
    const updated = await api.removeBotAction(botId, actionKey);
    setBots((prev) => prev.map((b) => (b.id === botId ? updated : b)));
    return updated;
  }, []);

  const addSkill = useCallback(async (botId: string, skillKey: string) => {
    const updated = await api.addBotSkill(botId, skillKey);
    setBots((prev) => prev.map((b) => (b.id === botId ? updated : b)));
    return updated;
  }, []);

  const removeSkill = useCallback(async (botId: string, skillKey: string) => {
    const updated = await api.removeBotSkill(botId, skillKey);
    setBots((prev) => prev.map((b) => (b.id === botId ? updated : b)));
    return updated;
  }, []);

  const upgradeSkill = useCallback(async (botId: string, skillKey: string) => {
    const updated = await api.upgradeBotSkill(botId, skillKey);
    setBots((prev) => prev.map((b) => (b.id === botId ? updated : b)));
    return updated;
  }, []);

  const habitTick = useCallback(
    async (
      botId: string,
      action: 'increment' | 'complete' | 'reset' = 'increment',
      delta = 1
    ): Promise<void> => {
      setBots((prev) => {
        const next = prev.map((b) => {
          if (b.id !== botId) return b;
          const target = Math.max(1, b.habit_target_today ?? 1);
          const current = Math.max(0, b.habit_done_today ?? 0);
          const updatedDone =
            action === 'complete'
              ? target
              : action === 'reset'
                ? 0
                : Math.min(target, current + delta);
          const reached = updatedDone >= target && current < target;
          return {
            ...b,
            habit_done_today: updatedDone,
            habit_target_today: b.habit_target_today ?? target,
            streak_count: reached ? (b.streak_count ?? 0) + 1 : b.streak_count,
            last_run_at: new Date().toISOString(),
            last_line: `${updatedDone} de ${target} ${b.habit_unit ?? 'hoje'}`.trim(),
          };
        });
        void saveCache(next);
        return next;
      });
      try {
        await api.post(`/api/v1/routines/${encodeURIComponent(botId)}/habit-tick`, {
          action,
          delta,
        });
      } catch {
        // Mantém estado otimista no cache local se a rede falhar.
      }
    },
    [saveCache]
  );

  const adjustRoutine = useCallback(
    async (botId: string, message: string) => {
      const routines2 = new Routines2Api(api);
      const res = await routines2.sendAdjustment(botId, message);
      await fetchAll(true);
      return res;
    },
    [fetchAll]
  );

  return {
    bots,
    templates,
    skills,
    apps,
    loading,
    refreshing,
    error,
    isOfflineCache,
    syncStatus,
    lastSyncedAt,
    syncWarning,
    onRefresh,
    retry: () => {
      setLoading(true);
      fetchAll(false);
    },
    createBot,
    updateBot,
    toggleBot,
    deleteBot,
    runBot,
    loadBotDetails,
    resolvePending,
    updateActionPolicy,
    addAction,
    removeAction,
    addSkill,
    removeSkill,
    upgradeSkill,
    habitTick,
    adjustRoutine,
  };
};

export const useRoutines = useBots;
