import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../../../services/api';
import { dataSync } from '../../../services/dataSync';
import { fetchRecurringBills, type RecurringBillItem } from '../../../services/recurringBillsApi';
import { hapticFeedback } from '../../../theme/motion';
import { mergeLimitsIntoSummary } from '../components/dashboard/FinancePromptChipsBar';
import type { LensGoalRowItem } from '../components/lens/FinanceGoalsTab';
import type { EditableBudgetItem } from '../components/sheets/FinanceBudgetSheet';
import { financeV3Api, type FinanceGoalV3 } from '../services/financeV3Api';
import { runFinanceSync } from '../services/financeSyncRunner';
import * as byokStore from '../services/byokStore';
import type {
  FinanceAccount,
  FinanceConnection,
  FinanceTransaction,
  FinanceWealthSummary,
  FinancialSummary,
} from '../types/finance';
import { EMPTY_FINANCIAL_SUMMARY, normalizeSummary } from '../utils/financeHelpers';
import { latestSyncLabel } from '../utils/financeProtoFormat';
import {
  buildUpcomingDueItems,
  buildVitoProactiveAlerts,
  computeCategoryComparisons,
  computeDailyBudget,
  computeEffectiveCardBill,
} from '../utils/financeInsightsEngine';
import { syncWidgetV12FromApp } from '../../home/utils/widgetSyncBridge';
import { useFinanceAutoSync } from './useFinanceAutoSync';

const PAYDAY_STORAGE_KEY = '@vito/finance_payday';
const DISMISSED_ALERTS_KEY = '@vito/finance_dismissed_alerts';

export function useFinanceLensData(options?: { onOpenConnectModal?: () => void }) {
  const [summary, setSummary] = useState<FinancialSummary>(EMPTY_FINANCIAL_SUMMARY);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [connections, setConnections] = useState<FinanceConnection[]>([]);
  const [wealthSummary, setWealthSummary] = useState<FinanceWealthSummary | null>(null);
  const [recurringItems, setRecurringItems] = useState<RecurringBillItem[]>([]);
  const [v3Goals, setV3Goals] = useState<FinanceGoalV3[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [budgetOverrides, setBudgetOverrides] = useState<Record<string, { limit: number; alertAt80: boolean } | null>>({});
  const [goalContribOverrides, setGoalContribOverrides] = useState<Record<string, number>>({});
  const [subReminderOverrides, setSubReminderOverrides] = useState<Record<string, boolean>>({});
  const [payday, setPaydayState] = useState<number>(23);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);

  useEffect(() => {
    void AsyncStorage.getItem(PAYDAY_STORAGE_KEY)
      .then((raw) => {
        const parsed = raw ? Number(raw) : NaN;
        if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 28) {
          setPaydayState(Math.round(parsed));
        }
      })
      .catch(() => {});
    void AsyncStorage.getItem(DISMISSED_ALERTS_KEY)
      .then((raw) => {
        if (!raw) return;
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) setDismissedAlertIds(arr.filter((v): v is string => typeof v === 'string'));
      })
      .catch(() => {});
  }, []);

  const setPayday = useCallback((next: number) => {
    const clamped = Math.min(28, Math.max(1, Math.round(next)));
    setPaydayState(clamped);
    void AsyncStorage.setItem(PAYDAY_STORAGE_KEY, String(clamped)).catch(() => {});
  }, []);

  const dismissAlert = useCallback((id: string) => {
    setDismissedAlertIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      void AsyncStorage.setItem(DISMISSED_ALERTS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const loadAllFinanceData = useCallback(async () => {
    try {
      const [sumRes, accRes, txRes, connRes, limitsRes, wealthRes, recRes, goalsRes] = await Promise.allSettled([
        api.finance.getSummary(), api.finance.getAccounts(), api.finance.getTransactions(2500, 0),
        api.finance.getConnections(), api.finance.getLimits(), api.finance.getWealthSummary(),
        fetchRecurringBills(), financeV3Api.listGoals(),
      ]);
      const baseSummary = sumRes.status === 'fulfilled' && sumRes.value ? normalizeSummary(sumRes.value)
        : sumRes.status === 'rejected' ? EMPTY_FINANCIAL_SUMMARY : null;
      if (baseSummary) {
        setSummary(limitsRes.status === 'fulfilled' && Array.isArray(limitsRes.value) ? mergeLimitsIntoSummary(baseSummary, limitsRes.value) : baseSummary);
      }
      if (accRes.status === 'fulfilled' && Array.isArray(accRes.value)) setAccounts(accRes.value);
      if (txRes.status === 'fulfilled' && Array.isArray(txRes.value)) setTransactions(txRes.value);
      if (connRes.status === 'fulfilled' && Array.isArray(connRes.value)) setConnections(connRes.value);
      if (wealthRes.status === 'fulfilled' && wealthRes.value) setWealthSummary(wealthRes.value);
      if (recRes.status === 'fulfilled' && recRes.value) {
        setRecurringItems(Array.isArray(recRes.value.items) ? recRes.value.items : []);
      }
      if (goalsRes.status === 'fulfilled' && Array.isArray(goalsRes.value?.goals)) {
        setV3Goals(goalsRes.value.goals);
      }
      void syncWidgetV12FromApp({});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllFinanceData();
    const unsub = dataSync.subscribe('refresh_finance', loadAllFinanceData);
    return () => unsub();
  }, [loadAllFinanceData]);

  useFinanceAutoSync({ connections, enabled: !loading && connections.length > 0 });

  const onRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    hapticFeedback.light();
    try {
      const report = await runFinanceSync({ mode: 'force_bank', userInitiated: true });
      await api.finance.syncCalendarNow().catch(() => {});
      await loadAllFinanceData();
      dataSync.notify('refresh_events');
      if (report.skipReason === 'missing_keys' || report.skipReason === 'no_connections') {
        const message =
          report.skipReason === 'missing_keys'
            ? 'Configure seu Client ID e Client Secret do Pluggy Passport neste aparelho para sincronizar seus bancos.'
            : 'Nenhum banco ou Item ID configurado ainda no Pluggy Passport.';
        Alert.alert('Conectar Pluggy Passport', message, [
          { text: 'Cancelar', style: 'cancel' },
          ...(options?.onOpenConnectModal
            ? [{ text: 'Configurar agora', onPress: () => options.onOpenConnectModal?.() }]
            : []),
        ]);
      } else {
        const failed = report.items.find((i) => !i.ok || i.needsReconnect);
        if (failed) {
          const msg = failed.error || `Verifique o login de ${failed.institutionName} no Pluggy Passport.`;
          Alert.alert(`Falha ao sincronizar ${failed.institutionName}`, msg, [
            { text: 'Fechar', style: 'cancel' },
            ...(options?.onOpenConnectModal
              ? [{ text: 'Abrir Pluggy Passport', onPress: () => options.onOpenConnectModal?.() }]
              : []),
          ]);
        }
      }
    } finally {
      setRefreshing(false);
    }
  }, [loadAllFinanceData, options, refreshing]);

  const bankTotal = useMemo(
    () => accounts.filter((a) => a.account_type !== 'CREDIT').reduce((s, a) => s + (a.balance || 0), 0),
    [accounts],
  );
  const billsTotal = useMemo(
    () =>
      accounts
        .filter((a) => a.account_type === 'CREDIT')
        .reduce((s, a) => s + computeEffectiveCardBill(a, transactions).effectiveBill, 0),
    [accounts, transactions],
  );
  const freeBalance =
    bankTotal > 0 || billsTotal > 0 ? bankTotal - billsTotal : summary.safe_to_spend_total || summary.total_balance;
  const connectedCount = connections.length;
  const hasConnectedData = connectedCount > 0 || accounts.length > 0 || transactions.length > 0;
  const syncLabel = useMemo(() => latestSyncLabel(connections, accounts), [connections, accounts]);

  const dailyBudget = useMemo(
    () =>
      computeDailyBudget({
        freeBalance,
        payday,
        recurringItems,
        subscriptions: summary.subscriptions || [],
      }),
    [freeBalance, payday, recurringItems, summary.subscriptions],
  );

  const upcomingDueItems = useMemo(
    () => buildUpcomingDueItems(accounts, recurringItems, summary.subscriptions || [], transactions),
    [accounts, recurringItems, summary.subscriptions, transactions],
  );

  const categoryComparisons = useMemo(
    () => computeCategoryComparisons(transactions),
    [transactions],
  );

  const vitoAlerts = useMemo(
    () =>
      buildVitoProactiveAlerts({
        accounts,
        connections,
        transactions,
        subscriptions: summary.subscriptions || [],
        recurringItems,
        dismissedIds: dismissedAlertIds,
      }),
    [accounts, connections, transactions, summary.subscriptions, recurringItems, dismissedAlertIds],
  );

  const budgetItems = useMemo(() => {
    const map = new Map<string, EditableBudgetItem>();
    for (const b of summary.budgets || []) {
      const key = (b.title || '').trim();
      if (!key) continue;
      const ov = budgetOverrides[key];
      if (ov === null) continue;
      map.set(key, {
        id: b.id,
        category: key,
        spent: b.used_amount || 0,
        limit: ov ? ov.limit : b.effective_limit || b.target_amount || 0,
        alertAt80: ov ? ov.alertAt80 : true,
      });
    }
    for (const [key, ov] of Object.entries(budgetOverrides)) {
      if (ov && !map.has(key)) map.set(key, { category: key, spent: 0, limit: ov.limit, alertAt80: ov.alertAt80 });
    }
    return Array.from(map.values());
  }, [summary.budgets, budgetOverrides]);

  const goalItems = useMemo<LensGoalRowItem[]>(() => {
    if (v3Goals.length > 0) {
      return v3Goals.map((g) => {
        const current = (g.current_cents || 0) / 100;
        const target = (g.target_cents || 0) / 100;
        const defaultContrib = Math.max(50, Math.round(((g.required_monthly_cents || 25000) / 100) / 50) * 50);
        return {
          id: g.id,
          title: g.title,
          current,
          target,
          monthlyContribution: goalContribOverrides[g.id] ?? defaultContrib,
          deadlineDate: g.projected_date || g.target_date,
        };
      });
    }
    return (summary.goals || []).map((g, idx) => {
      const id = g.id || `goal-${idx}`;
      return {
        id,
        title: g.title,
        current: g.current_amount || 0,
        target: g.target_amount || 0,
        monthlyContribution: goalContribOverrides[id] ?? 250,
        deadlineDate: g.deadline_date,
      };
    });
  }, [v3Goals, summary.goals, goalContribOverrides]);

  const handleSaveBudget = useCallback(async ({ category, limit, alertAt80 }: { category: string; limit: number; alertAt80: boolean }) => {
    setBudgetOverrides((prev) => ({ ...prev, [category]: { limit, alertAt80 } }));
    try {
      await financeV3Api.upsertBudgetAlert(category, Math.round(limit * 100), alertAt80 ? 80 : 100);
      await api.finance.createLimit({
        scope_type: 'CATEGORY',
        title: category,
        category_filter: category,
        target_amount: limit,
        auto_alert_threshold: alertAt80 ? 0.8 : 1,
        is_active: true,
      });
    } catch {
      // Estado local garante resposta imediata em uso offline.
    }
  }, []);

  const handleRemoveBudget = useCallback((category: string) => {
    setBudgetOverrides((prev) => ({ ...prev, [category]: null }));
  }, []);

  const handleCreateGoal = useCallback(async ({ title, target, monthlyContribution }: { title: string; target: number; monthlyContribution: number }) => {
    const created = await financeV3Api.createGoal({
      title,
      target_cents: Math.round(target * 100),
      current_cents: 0,
    }).catch(() => null);
    if (created?.id) {
      setGoalContribOverrides((prev) => ({ ...prev, [created.id]: monthlyContribution }));
    }
    await loadAllFinanceData();
  }, [loadAllFinanceData]);

  const handleRemoveBank = useCallback(
    (bank: { id: string; pluggyItemId?: string; institutionName: string }) => {
      Alert.alert(
        `Remover ${bank.institutionName}?`,
        'Apaga esta conexão e todos os saldos, cartões e lançamentos importados dela no Vito. Carteiras manuais são mantidas.',
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Remover banco',
            style: 'destructive',
            onPress: () => {
              const removedAccIds = new Set(
                accounts.filter((a) => a.connection_id === bank.id).map((a) => a.id),
              );
              setConnections((prev) => prev.filter((c) => c.id !== bank.id));
              setAccounts((prev) => prev.filter((a) => a.connection_id !== bank.id));
              setTransactions((prev) => prev.filter((t) => !removedAccIds.has(t.account_id)));
              void api.finance
                .deleteConnection(bank.id)
                .then(async () => {
                  if (bank.pluggyItemId) {
                    await byokStore.removeSavedItemId(bank.pluggyItemId).catch(() => {});
                  }
                  await loadAllFinanceData();
                  dataSync.notify('refresh_finance');
                  dataSync.notify('refresh_events');
                })
                .catch(() => {
                  void loadAllFinanceData();
                  Alert.alert('Erro ao remover', 'Não foi possível desconectar este banco agora. Tente novamente.');
                });
            },
          },
        ],
      );
    },
    [accounts, loadAllFinanceData],
  );

  const handleRemoveAllBanks = useCallback(() => {
    Alert.alert(
      'Remover todos os bancos?',
      'Desconecta o Pluggy Passport neste aparelho e apaga todas as contas, cartões, extratos e datas financeiras sincronizadas. Carteiras manuais são preservadas.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover tudo',
          style: 'destructive',
          onPress: () => {
            setConnections([]);
            setAccounts((prev) => prev.filter((a) => a.source === 'MANUAL'));
            setTransactions((prev) => prev.filter((t) => t.source === 'MANUAL'));
            setSummary(EMPTY_FINANCIAL_SUMMARY);
            void api.finance
              .deleteAllConnections()
              .then(() => byokStore.resetAllFromScratch())
              .then(async () => {
                await loadAllFinanceData();
                dataSync.notify('refresh_finance');
                dataSync.notify('refresh_events');
              })
              .catch(() => {
                void loadAllFinanceData();
                Alert.alert('Erro ao desconectar', 'Não foi possível remover os bancos agora. Tente novamente.');
              });
          },
        },
      ],
    );
  }, [loadAllFinanceData]);

  return {
    summary, accounts, transactions, connections, wealthSummary, recurringItems,
    loading, refreshing, bankTotal, billsTotal, freeBalance, connectedCount, hasConnectedData, syncLabel,
    payday, setPayday, dismissedAlertIds, dismissAlert,
    dailyBudget, upcomingDueItems, categoryComparisons, vitoAlerts,
    budgetItems, goalItems, subReminderOverrides,
    setGoalContribOverrides, setSubReminderOverrides,
    loadAllFinanceData, onRefresh, handleSaveBudget, handleRemoveBudget, handleCreateGoal,
    handleRemoveBank, handleRemoveAllBanks,
  };
}
