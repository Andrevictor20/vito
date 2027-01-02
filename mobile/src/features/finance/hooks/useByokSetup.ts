import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  buildLimitRuleFromSuggestion,
  ByokStep,
  initialStep,
  isShortcutMode,
  mergeClipboardSuggestion,
} from '../utils/byokFlow';
import {
  canValidate,
  extractPassportItemIds,
  extractPluggyKeyCandidates,
  extractUuids,
  hasIdenticalKeys,
  isPluggyUuid,
  normalizeKey,
} from '../utils/pluggyKeys';
import { authenticate, PluggyError } from '../services/pluggyService';
import { type PluggySyncResult } from '../services/pluggySync';
import { api } from '../../../services/api';
import type { FinanceLimitSuggestion } from '../types/finance';
import * as store from '../services/byokStore';
import {
  authenticateWithSwapFallback,
  classifyByokSyncOutcome,
  extractUniqueBankNames,
  formatByokError,
  openExternalUrlSafe,
  readFilteredClipboardKeys,
  spliceItemIds,
  syncPassportItemIds,
  syncSavedConnections,
} from './byokSetupHelpers';

export const PASSPORT_URL = 'https://passport.pluggy.ai';

export type ByokAuthStatus = 'idle' | 'validating' | 'validated' | 'error' | 'offline';
export type ByokSyncPhase = 'idle' | 'running' | 'waiting_auth' | 'done' | 'error';

interface Options {
  visible: boolean;
  isDark: boolean;
  onSynced?: (r: PluggySyncResult) => void;
}

/** Orquestra o onboarding BYOK exclusivamente via Pluggy Passport (Client ID + Secret + Item IDs). */
export function useByokSetup({ visible, onSynced }: Options) {
  const [ready, setReady] = useState(false);
  const [step, setStepState] = useState<ByokStep>('tutorial');
  const [shortcut, setShortcut] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [itemIds, setItemIds] = useState<string[]>(['']);
  const [validated, setValidated] = useState(false);
  const [authStatus, setAuthStatus] = useState<ByokAuthStatus>('idle');
  const [validationNote, setValidationNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [partialWarning, setPartialWarning] = useState('');
  const [clipboardUuids, setClipboardUuids] = useState<string[]>([]);
  const [syncPhase, setSyncPhase] = useState<ByokSyncPhase>('idle');
  const [syncCompletedCount, setSyncCompletedCount] = useState(0);
  const [syncedBanks, setSyncedBanks] = useState<string[]>([]);
  const [limitSuggestions, setLimitSuggestions] = useState<FinanceLimitSuggestion[]>([]);

  const stepRef = useRef<ByokStep>('tutorial');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPendingTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearPendingTimer(), [clearPendingTimer]);

  const goTo = useCallback((s: ByokStep) => {
    stepRef.current = s;
    setStepState(s);
    setError('');
    void store.setStep(s);
  }, []);

  useEffect(() => {
    if (!visible) {
      clearPendingTimer();
      setSyncPhase('idle');
      setClientId('');
      setClientSecret('');
      setItemIds(['']);
      setClipboardUuids([]);
      setLimitSuggestions([]);
      setPartialWarning('');
      setReady(false);
      return;
    }
    let alive = true;
    (async () => {
      let keys = await store.getKeys();
      if (!keys) keys = await store.restoreBackupKeys();
      const [saved, seen, savedItems] = await Promise.all([
        store.getStep(),
        store.isTutorialSeen(),
        store.getSavedItemIds(),
      ]);
      if (!alive) return;
      const p = { hasKeys: !!keys, tutorialSeen: seen, step: saved };
      setValidated(!!keys);
      setAuthStatus(keys ? 'validated' : 'idle');
      setClientId(keys?.clientId ?? '');
      setClientSecret(keys?.clientSecret ?? '');
      setItemIds(savedItems.length > 0 ? savedItems : ['']);
      setShortcut(isShortcutMode(p));
      const s = initialStep(p);
      stepRef.current = s;
      setStepState(s);
      setSyncPhase('idle');
      setPartialWarning('');
      setReady(true);
    })();
    return () => { alive = false; };
  }, [visible, clearPendingTimer]);

  useEffect(() => {
    if (!visible) return;
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        void readFilteredClipboardKeys(clientId, clientSecret).then(setClipboardUuids);
      }
    });
    return () => sub.remove();
  }, [visible, clientId, clientSecret]);

  const finishTutorial = useCallback(async () => {
    await store.markTutorialSeen();
    const keys = await store.getKeys();
    if (keys && stepRef.current === 'done') {
      setShortcut(true);
      goTo('done');
      return;
    }
    goTo(keys ? '2' : '1');
  }, [goTo]);

  const validateKeys = useCallback(
    async (overrideId?: string, overrideSecret?: string): Promise<boolean> => {
      const id = normalizeKey(overrideId ?? clientId);
      const sec = normalizeKey(overrideSecret ?? clientSecret);

      if (hasIdenticalKeys(id, sec)) {
        setAuthStatus('error');
        setError('O Client ID e o Client Secret estão iguais. Copie cada um no seu campo.');
        return false;
      }
      if (!canValidate(id, sec)) {
        setAuthStatus('error');
        setError('Informe o Client ID (UUID) e o Client Secret do Pluggy Passport.');
        return false;
      }

      setBusy(true);
      setAuthStatus('validating');
      setError('');
      setValidationNote('');

      try {
        const { finalId, finalSec, note, discoveredIds } = await authenticateWithSwapFallback(id, sec);
        await store.saveKeys({ clientId: finalId, clientSecret: finalSec });
        setClientId(finalId);
        setClientSecret(finalSec);
        setValidated(true);
        setAuthStatus('validated');
        setValidationNote(note);
        if (discoveredIds.length > 0) {
          setItemIds((prev) => {
            const merged = Array.from(new Set([...prev.map(normalizeKey).filter(isPluggyUuid), ...discoveredIds]));
            return merged.length > 0 ? merged : [''];
          });
        }
        clearPendingTimer();
        timerRef.current = setTimeout(() => goTo('2'), 500);
        return true;
      } catch (e) {
        setValidated(false);
        const isNet = e instanceof PluggyError && e.kind === 'network';
        setAuthStatus(isNet ? 'offline' : 'error');
        setError(formatByokError(e, 'Falha ao validar as chaves no Pluggy Passport.'));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [clientId, clientSecret, goTo, clearPendingTimer],
  );

  const paste = useCallback(
    async (field: 'id' | 'secret') => {
      const raw = await Clipboard.getStringAsync().catch(() => '');
      const candidates = extractPluggyKeyCandidates(raw);
      const uuids = extractUuids(raw);
      const text =
        field === 'id'
          ? (uuids[0] ?? normalizeKey(raw))
          : (candidates.find((c) => c.toLowerCase() !== clientId.toLowerCase()) ?? candidates[0] ?? normalizeKey(raw));
      if (!text) return;

      if (candidates.length >= 2 && !clientId && !clientSecret) {
        const { nextId, nextSec } = mergeClipboardSuggestion(candidates, '', '');
        setClientId(nextId);
        setClientSecret(nextSec);
        setClipboardUuids([]);
        setValidated(false);
        setAuthStatus('idle');
        setError('');
        return;
      }

      if (field === 'id') setClientId(text);
      else setClientSecret(text);
      setValidated(false);
      setAuthStatus('idle');
      setError('');
    },
    [clientId, clientSecret],
  );

  const applySuggestion = useCallback(
    (target?: 'id' | 'secret') => {
      if (clipboardUuids.length === 0) return;
      const { nextId, nextSec } = mergeClipboardSuggestion(clipboardUuids, clientId, clientSecret, target);
      setClientId(nextId);
      setClientSecret(nextSec);
      setClipboardUuids([]);
      setValidated(false);
      setAuthStatus('idle');
      setError('');
    },
    [clipboardUuids, clientId, clientSecret],
  );

  const updateField = useCallback(
    (field: 'id' | 'secret', v: string) => {
      const candidates = extractPluggyKeyCandidates(v);
      if (candidates.length >= 2 && /\s|,|;|\n/.test(v)) {
        const { nextId, nextSec } = mergeClipboardSuggestion(candidates, '', '');
        setClientId(nextId);
        setClientSecret(nextSec);
      } else if (field === 'id') {
        setClientId(v);
      } else {
        setClientSecret(v);
      }
      setValidated(false);
      setAuthStatus('idle');
      setError('');
    },
    [],
  );

  const updateItemIdAt = useCallback(
    (index: number, raw: string) => {
      setError('');
      const multi = extractPassportItemIds(raw, clientId, clientSecret);
      if (multi.length > 1) {
        setItemIds((prev) => spliceItemIds(prev, index, multi));
        return;
      }
      setItemIds((prev) => prev.map((val, i) => (i === index ? raw : val)));
    },
    [clientId, clientSecret],
  );

  const pasteItemIdAt = useCallback(
    async (index: number) => {
      const raw = await Clipboard.getStringAsync().catch(() => '');
      const cleanRaw = normalizeKey(raw);
      if (!cleanRaw) return;
      const allUuids = extractUuids(raw);
      const filtered = extractPassportItemIds(raw, clientId, clientSecret);
      if (allUuids.length > 0 && filtered.length === 0) {
        setError('Esse código é o seu Client ID/Secret. No Pluggy Passport, copie o Item ID do banco.');
        return;
      }
      setError('');
      if (filtered.length > 1) {
        setItemIds((prev) => spliceItemIds(prev, index, filtered));
        return;
      }
      const value = filtered[0] ?? cleanRaw;
      setItemIds((prev) => prev.map((val, i) => (i === index ? value : val)));
    },
    [clientId, clientSecret],
  );

  const addItemIdField = useCallback(() => {
    setItemIds((prev) => [...prev, '']);
    setError('');
  }, []);

  const removeItemIdField = useCallback((index: number) => {
    setItemIds((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next.length > 0 ? next : [''];
    });
    setError('');
  }, []);

  const apiKeyFromStore = useCallback(async (): Promise<string> => {
    let keys = await store.getKeys();
    if (!keys && canValidate(clientId, clientSecret)) {
      keys = { clientId: normalizeKey(clientId), clientSecret: normalizeKey(clientSecret) };
      await store.saveKeys(keys);
    }
    if (!keys) throw new PluggyError('invalid_keys', 'Chaves não encontradas. Informe Client ID e Secret.');
    return authenticate(keys.clientId, keys.clientSecret);
  }, [clientId, clientSecret]);

  const loadPostSyncSuggestions = useCallback(async () => {
    const suggestions = await api.finance.getLimitSuggestions().catch(() => []);
    setLimitSuggestions(Array.isArray(suggestions) ? suggestions : []);
  }, []);

  const activateLimitSuggestion = useCallback(async (s: FinanceLimitSuggestion) => {
    await api.finance.createLimit(buildLimitRuleFromSuggestion(s));
  }, []);

  const handleSyncOutcome = useCallback(
    async (resultsList: PluggySyncResult[], explicitErrors: string[]) => {
      const outcome = classifyByokSyncOutcome(resultsList, explicitErrors);
      if (outcome.succeeded.length === 0) {
        setSyncPhase('error');
        setSyncCompletedCount(2);
        setError(outcome.errorMessage || 'Não foi possível conectar nenhum banco.');
        return;
      }
      const prevSaved = await store.getSavedItemIds();
      await store.saveItemIds([...prevSaved, ...outcome.succeeded.map((r) => r.itemId)]);
      setPartialWarning(outcome.partialWarning || '');
      setSyncCompletedCount(6);
      setSyncedBanks(extractUniqueBankNames(outcome.succeeded));
      setSyncPhase('done');
      setShortcut(true);
      goTo('done');
      void loadPostSyncSuggestions();
      onSynced?.(outcome.succeeded[0]);
    },
    [goTo, loadPostSyncSuggestions, onSynced],
  );

  const completeConnectSync = useCallback(
    async (overrideItemIds?: string[]) => {
      const rawList = overrideItemIds ?? itemIds;
      const validIds = Array.from(
        new Set(rawList.flatMap((v) => extractPassportItemIds(v, clientId, clientSecret)).filter(isPluggyUuid)),
      );
      if (validIds.length === 0) {
        setError('Cole ou digite pelo menos um Item ID válido (UUID) copiado do Pluggy Passport.');
        return;
      }
      setBusy(true);
      setError('');
      setPartialWarning('');
      setSyncPhase('running');
      setSyncCompletedCount(1);
      try {
        const apiKey = await apiKeyFromStore();
        setSyncCompletedCount(2);
        const { resultsList, explicitErrors } = await syncPassportItemIds(
          validIds,
          apiKey,
          apiKeyFromStore,
          setSyncCompletedCount,
        );
        await handleSyncOutcome(resultsList, explicitErrors);
      } catch (e) {
        setSyncPhase('error');
        setError(formatByokError(e, 'Falha ao sincronizar com o Pluggy Passport.'));
      } finally {
        setBusy(false);
      }
    },
    [apiKeyFromStore, clientId, clientSecret, handleSyncOutcome, itemIds],
  );

  const syncNow = useCallback(async () => {
    setBusy(true);
    setError('');
    setPartialWarning('');
    try {
      const connections = await api.finance.getConnections().catch(() => []);
      if (connections.length === 0) {
        const savedIds = await store.getSavedItemIds();
        if (savedIds.length > 0) {
          await completeConnectSync(savedIds);
        } else {
          goTo('2');
          setShortcut(false);
        }
        return;
      }
      setSyncPhase('running');
      setSyncCompletedCount(2);
      const resultsList = await syncSavedConnections(connections, apiKeyFromStore, setSyncCompletedCount);
      await handleSyncOutcome(resultsList, []);
    } catch (e) {
      setSyncPhase('error');
      setError(formatByokError(e, 'Falha ao sincronizar bancos conectados.'));
    } finally {
      setBusy(false);
    }
  }, [apiKeyFromStore, completeConnectSync, goTo, handleSyncOutcome]);

  const openPassportExternal = useCallback(async () => {
    setError('');
    await openExternalUrlSafe(PASSPORT_URL);
  }, []);

  const openAddBanksStep = useCallback(() => {
    setShortcut(false);
    setItemIds(['']);
    goTo('2');
  }, [goTo]);

  const resetLocalFlow = useCallback(
    (targetStep: ByokStep) => {
      clearPendingTimer();
      setClientId('');
      setClientSecret('');
      setItemIds(['']);
      setClipboardUuids([]);
      setValidated(false);
      setAuthStatus('idle');
      setValidationNote('');
      setLimitSuggestions([]);
      setPartialWarning('');
      setSyncPhase('idle');
      setShortcut(false);
      goTo(targetStep);
    },
    [clearPendingTimer, goTo],
  );

  const changeKeys = useCallback(async () => {
    await store.clearKeys();
    resetLocalFlow('1');
  }, [resetLocalFlow]);

  const resetFromScratch = useCallback(async () => {
    await api.finance.deleteAllConnections().catch(() => {});
    await store.resetAllFromScratch();
    resetLocalFlow('tutorial');
  }, [resetLocalFlow]);

  const showTutorial = useCallback(() => {
    setShortcut(false);
    goTo('tutorial');
  }, [goTo]);

  const resetSyncView = useCallback(() => {
    setSyncPhase('idle');
    setError('');
    setShortcut(false);
    goTo('2');
  }, [goTo]);

  return {
    ready, step, shortcut, clientId, clientSecret, itemIds, validated, authStatus, validationNote,
    busy, error, partialWarning, clipboardUuids, syncPhase, syncCompletedCount, syncedBanks, limitSuggestions,
    goTo, finishTutorial, paste, applySuggestion, updateField,
    updateItemIdAt, pasteItemIdAt, addItemIdField, removeItemIdField,
    validateKeys, activateLimitSuggestion, syncNow, completeConnectSync,
    openPassportExternal, openAddBanksStep, changeKeys, resetFromScratch, showTutorial, resetSyncView,
  };
}
