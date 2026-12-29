import { useState, useEffect, useCallback, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../../../services/api';
import { dataSync } from '../../../services/dataSync';
import {
  DEFAULT_APPS_CATALOG,
  DEFAULT_BOT_TEMPLATES,
  DEFAULT_SKILL_PACKAGES,
} from '../data/botsCatalogFallback';
import {
  ActionPolicy,
  Bot,
  BotAppInfo,
  BotTemplate,
  CreateBotPayload,
  PendingResolutionDecision,
  SkillPackage,
  UpdateBotPayload,
} from '../types/bots';
import { isAlwaysAskAction } from '../utils/botsHelpers';
import { normalizeBot } from '../utils/botsNormalizers';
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
          const botsRes = await api.listBots();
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
    fetchAll(true);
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
  };
};
