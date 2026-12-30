import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../../../services/api';
import { CreateBotInput, PendingDecision } from '../../../services/api/routinesApi';
import {
  ActionPolicy,
  Bot,
  BotActivityItem,
  BotAppStatus,
  BotChatMessage,
  BotMemory,
  BotTemplate,
  CompileRoutinePayload,
  SkillPackage,
} from '../types/routine';

const BOTS_CACHE_KEY = 'vito_bots_cache_v1';

export interface UndoToastState {
  message: string;
  onUndo: () => Promise<void>;
}

export function useRoutines() {
  const [bots, setBots] = useState<Bot[]>([]);
  const [templates, setTemplates] = useState<BotTemplate[]>([]);
  const [skills, setSkills] = useState<SkillPackage[]>([]);
  const [apps, setApps] = useState<BotAppStatus[]>([]);
  const [activity, setActivity] = useState<BotActivityItem[]>([]);

  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [selectedBot, setSelectedBot] = useState<Bot | null>(null);
  const [chatMessages, setChatMessages] = useState<BotChatMessage[]>([]);
  const [memories, setMemories] = useState<BotMemory[]>([]);

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  const [busyBotIds, setBusyBotIds] = useState<Record<string, boolean>>({});
  const [happyBotIds, setHappyBotIds] = useState<Record<string, boolean>>({});
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showUndoToast = useCallback((message: string, onUndo: () => Promise<void>) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoToast({ message, onUndo });
    undoTimerRef.current = setTimeout(() => {
      setUndoToast(null);
    }, 5000);
  }, []);

  const dismissUndoToast = useCallback(() => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoToast(null);
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [botsRes, routines2Res, tplRes, skillsRes, appsRes, activityRes] = await Promise.allSettled([
        api.routinesApi.getRoutines(),
        api.routinesApi.getRoutines2(),
        api.routinesApi.getCatalogTemplates(),
        api.routinesApi.getCatalogSkills(),
        api.routinesApi.getApps(),
        api.routinesApi.getActivity(20),
      ]);

      if (botsRes.status === 'rejected' && routines2Res.status === 'rejected') {
        throw botsRes.reason;
      }

      const legacyBots = botsRes.status === 'fulfilled' ? botsRes.value : [];
      const routines2 = routines2Res.status === 'fulfilled' ? routines2Res.value : [];
      const r2Map = new Map<string, Bot>(routines2.map((r) => [r.id, r]));
      const mergedMap = new Map<string, Bot>();
      for (const b of legacyBots) {
        const extra = r2Map.get(b.id);
        mergedMap.set(b.id, extra ? { ...b, ...extra } : b);
      }
      for (const r of routines2) {
        if (!mergedMap.has(r.id)) {
          mergedMap.set(r.id, r);
        }
      }
      const botsData = Array.from(mergedMap.values());
      const tplData = tplRes.status === 'fulfilled' ? tplRes.value : [];
      const skillsData = skillsRes.status === 'fulfilled' ? skillsRes.value : [];
      const appsData = appsRes.status === 'fulfilled' ? appsRes.value : [];
      const activityData = activityRes.status === 'fulfilled' ? activityRes.value : [];

      setBots(botsData);
      setTemplates(tplData);
      setSkills(skillsData);
      setApps(appsData);
      setActivity(activityData);
      setIsOffline(false);
      try {
        localStorage.setItem(BOTS_CACHE_KEY, JSON.stringify({ bots: botsData, templates: tplData, skills: skillsData, apps: appsData }));
      } catch {
        // Ignora erro de quota no storage
      }
    } catch (e) {
      const cached = localStorage.getItem(BOTS_CACHE_KEY);
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          setBots(parsed.bots || []);
          setTemplates(parsed.templates || []);
          setSkills(parsed.skills || []);
          setApps(parsed.apps || []);
          setIsOffline(true);
          setError(null);
        } catch {
          setError(e instanceof Error ? e.message : 'Não foi possível carregar seus bots.');
        }
      } else {
        setError(e instanceof Error ? e.message : 'Não foi possível carregar seus bots.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshBotDetail = useCallback(async (botId: string) => {
    if (!botId) return;
    setDetailLoading(true);
    try {
      const [botData, chatData, memData] = await Promise.all([
        api.routinesApi.getBot(botId),
        api.routinesApi.getBotChat(botId).catch(() => [] as BotChatMessage[]),
        api.routinesApi.getBotMemories(botId).catch(() => [] as BotMemory[]),
      ]);
      setSelectedBot(botData);
      setChatMessages(chatData);
      setMemories(memData);
      setBots((prev) => prev.map((b) => (b.id === botId ? { ...b, ...botData } : b)));
    } catch (e) {
      console.warn('[useBots] Falha ao carregar detalhe do bot:', e);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (selectedBotId) {
      refreshBotDetail(selectedBotId);
    } else {
      setSelectedBot(null);
      setChatMessages([]);
      setMemories([]);
    }
  }, [selectedBotId, refreshBotDetail]);

  const createBot = useCallback(async (input: CreateBotInput) => {
    const created = await api.routinesApi.createBot(input);
    setBots((prev) => [created, ...prev]);
    setSelectedBotId(created.id);
    return created;
  }, []);

  const updateBot = useCallback(async (id: string, updates: Partial<Bot>) => {
    const updated = await api.routinesApi.updateBot(id, updates);
    setBots((prev) => prev.map((b) => (b.id === id ? { ...b, ...updated } : b)));
    if (selectedBotId === id) {
      setSelectedBot((prev) => (prev ? { ...prev, ...updated } : updated));
    }
    return updated;
  }, [selectedBotId]);

  const toggleBot = useCallback(async (id: string, active: boolean) => {
    const updated = await api.routinesApi.toggleBot(id, active);
    setBots((prev) =>
      prev.map((b) => (b.id === id ? { ...b, ...updated, status: active ? 'active' : 'paused' } : b))
    );
    if (selectedBotId === id) {
      setSelectedBot((prev) =>
        prev ? { ...prev, ...updated, status: active ? 'active' : 'paused' } : null
      );
    }
  }, [selectedBotId]);

  const deleteBot = useCallback(async (id: string) => {
    await api.routinesApi.deleteBot(id);
    setBots((prev) => prev.filter((b) => b.id !== id));
    if (selectedBotId === id) {
      setSelectedBotId(null);
    }
  }, [selectedBotId]);

  const runBot = useCallback(async (id: string) => {
    setBusyBotIds((prev) => ({ ...prev, [id]: true }));
    try {
      const log = await api.routinesApi.runBot(id);
      setHappyBotIds((prev) => ({ ...prev, [id]: true }));
      setTimeout(() => {
        setHappyBotIds((prev) => ({ ...prev, [id]: false }));
      }, 2400);
      await fetchAll();
      if (selectedBotId === id) {
        await refreshBotDetail(id);
      }
      return log;
    } finally {
      setBusyBotIds((prev) => ({ ...prev, [id]: false }));
    }
  }, [fetchAll, refreshBotDetail, selectedBotId]);

  const sendBotChat = useCallback(async (id: string, message: string) => {
    const tempUserMsg: BotChatMessage = {
      id: `local-${Date.now()}`,
      role: 'user',
      content: message,
      created_at: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, tempUserMsg]);
    setBusyBotIds((prev) => ({ ...prev, [id]: true }));
    try {
      const reply = await api.routinesApi.sendBotChat(id, message);
      setChatMessages((prev) => [...prev, reply]);
      await refreshBotDetail(id);
      return reply;
    } finally {
      setBusyBotIds((prev) => ({ ...prev, [id]: false }));
    }
  }, [refreshBotDetail]);

  const addAction = useCallback(async (id: string, actionKey: string, policy?: ActionPolicy) => {
    await api.routinesApi.addBotAction(id, actionKey, policy);
    await refreshBotDetail(id);
    await fetchAll();
  }, [fetchAll, refreshBotDetail]);

  const updateActionPolicy = useCallback(async (
    id: string,
    actionKey: string,
    policy: ActionPolicy,
    alwaysAsk?: boolean
  ) => {
    await api.routinesApi.updateBotAction(id, actionKey, policy, alwaysAsk);
    await refreshBotDetail(id);
  }, [refreshBotDetail]);

  const removeAction = useCallback(async (id: string, actionKey: string) => {
    await api.routinesApi.removeBotAction(id, actionKey);
    await refreshBotDetail(id);
    await fetchAll();
  }, [fetchAll, refreshBotDetail]);

  const addSkill = useCallback(async (id: string, skillKey: string) => {
    await api.routinesApi.addBotSkill(id, skillKey);
    await refreshBotDetail(id);
    await fetchAll();
  }, [fetchAll, refreshBotDetail]);

  const removeSkill = useCallback(async (id: string, skillKey: string, skillName?: string) => {
    await api.routinesApi.removeBotSkill(id, skillKey);
    await refreshBotDetail(id);
    await fetchAll();
    showUndoToast(
      `Habilidade "${skillName || skillKey}" removida. As ações continuam ativas.`,
      async () => {
        await api.routinesApi.addBotSkill(id, skillKey);
        await refreshBotDetail(id);
        await fetchAll();
      }
    );
  }, [fetchAll, refreshBotDetail, showUndoToast]);

  const upgradeSkill = useCallback(async (id: string, skillKey: string) => {
    await api.routinesApi.upgradeBotSkill(id, skillKey);
    await refreshBotDetail(id);
    await fetchAll();
  }, [fetchAll, refreshBotDetail]);

  const addMemory = useCallback(async (id: string, content: string) => {
    const created = await api.routinesApi.addBotMemory(id, content);
    setMemories((prev) => [created, ...prev]);
    return created;
  }, []);

  const deleteMemory = useCallback(async (id: string, memId: string) => {
    await api.routinesApi.deleteBotMemory(id, memId);
    setMemories((prev) => prev.filter((m) => m.id !== memId));
  }, []);

  const resolvePending = useCallback(async (
    botId: string,
    confirmationId: string,
    decision: PendingDecision,
    actionKey?: string,
    alwaysAsk?: boolean
  ) => {
    await api.routinesApi.resolvePending(botId, confirmationId, decision, actionKey, alwaysAsk);
    await fetchAll();
    if (selectedBotId === botId) {
      await refreshBotDetail(botId);
    }
  }, [fetchAll, refreshBotDetail, selectedBotId]);

  const updateModel = useCallback(async (id: string, modelPref: string, effortPref?: string) => {
    await api.routinesApi.updateBotModel(id, modelPref, effortPref);
    await refreshBotDetail(id);
    await fetchAll();
  }, [fetchAll, refreshBotDetail]);

  const suggestApp = useCallback(async (name: string, reason: string) => {
    await api.routinesApi.suggestApp(name, reason);
  }, []);

  const habitTick = useCallback(async (
    id: string,
    action: 'increment' | 'done' | 'reset' = 'increment',
    delta = 1
  ) => {
    const res = await api.routinesApi.habitTick(id, action, delta);
    setBots((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b;
        const target = res.habit_target_today ?? b.habit_target_today ?? 1;
        const nextDone =
          res.habit_done_today ??
          (action === 'done' ? target : action === 'reset' ? 0 : (b.habit_done_today ?? 0) + delta);
        return {
          ...b,
          habit_done_today: nextDone,
          habit_target_today: target,
          streak_count: res.streak_count ?? b.streak_count,
        };
      })
    );
    if (selectedBotId === id) {
      setSelectedBot((prev) => {
        if (!prev) return prev;
        const target = res.habit_target_today ?? prev.habit_target_today ?? 1;
        const nextDone =
          res.habit_done_today ??
          (action === 'done' ? target : action === 'reset' ? 0 : (prev.habit_done_today ?? 0) + delta);
        return {
          ...prev,
          habit_done_today: nextDone,
          habit_target_today: target,
          streak_count: res.streak_count ?? prev.streak_count,
        };
      });
    }
    return res;
  }, [selectedBotId]);

  const adjustRoutine = useCallback(async (id: string, message: string) => {
    const res = await api.routinesApi.adjustRoutine(id, message);
    if (res.routine) {
      setBots((prev) => prev.map((b) => (b.id === id ? { ...b, ...res.routine } : b)));
      if (selectedBotId === id) {
        setSelectedBot((prev) => (prev ? { ...prev, ...res.routine } : res.routine || null));
      }
    } else {
      await refreshBotDetail(id);
    }
    return res;
  }, [refreshBotDetail, selectedBotId]);

  const compileRoutine = useCallback(async (payload: CompileRoutinePayload) => {
    const res = await api.routinesApi.compileRoutine(payload);
    if (payload.confirm_persist && res.routine) {
      setBots((prev) => [res.routine!, ...prev.filter((b) => b.id !== res.routine!.id)]);
      setSelectedBotId(res.routine.id);
    }
    return res;
  }, []);

  return {
    bots,
    templates,
    skills,
    apps,
    activity,
    selectedBotId,
    setSelectedBotId,
    selectedBot,
    chatMessages,
    memories,
    loading,
    detailLoading,
    error,
    isOffline,
    busyBotIds,
    happyBotIds,
    undoToast,
    dismissUndoToast,
    refresh: fetchAll,
    refreshBotDetail,
    createBot,
    updateBot,
    toggleBot,
    deleteBot,
    runBot,
    sendBotChat,
    addAction,
    updateActionPolicy,
    removeAction,
    addSkill,
    removeSkill,
    upgradeSkill,
    addMemory,
    deleteMemory,
    resolvePending,
    updateModel,
    suggestApp,
    habitTick,
    adjustRoutine,
    compileRoutine,
  };
}
