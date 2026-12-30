import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { api } from '../../../services/api';
import { dataSync } from '../../../services/dataSync';
import { fetchRecurringBills, type RecurringBillItem } from '../../../services/recurringBillsApi';
import { hapticFeedback } from '../../../theme/motion';
import { mergeLimitsIntoSummary } from '../components/dashboard/FinancePromptChipsBar';
import type { LensGoalRowItem } from '../components/lens/FinanceGoalsTab';
import type { EditableBudgetItem } from '../components/sheets/FinanceBudgetSheet';
import { financeV3Api, type FinanceGoalV3 } from '../services/financeV3Api';
import { runFinanceSync } from '../services/financeSyncRunner';
import type {
  FinanceAccount,
  FinanceConnection,
  FinanceTransaction,
  FinanceWealthSummary,
  FinancialSummary,
} from '../types/finance';
import { EMPTY_FINANCIAL_SUMMARY, normalizeSummary } from '../utils/financeHelpers';
import { latestSyncLabel } from '../utils/financeProtoFormat';
import { useFinanceAutoSync } from './useFinanceAutoSync';

export function useFinanceLensData() {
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

  const loadAllFinanceData = useCallback(async () => {
    try {
      const [sumRes, accRes, txRes, connRes, limitsRes, wealthRes, recRes, goalsRes] = await Promise.allSettled([
        api.finance.getSummary(), api.finance.getAccounts(), api.finance.getTransactions(200, 0),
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
    setRefreshing(true);
    hapticFeedback.light();
    try {
      const report = await runFinanceSync({ mode: 'force_bank' });
      await loadAllFinanceData();
      if (report.skipReason === 'missing_keys') {
        Alert.alert(
          'Chaves Pluggy ausentes',
          'Configure suas credenciais do Pluggy neste dispositivo para sincronizar o extrato diretamente.',
        );
      } else if (report.items.some((i) => i.needsReconnect)) {
        Alert.alert(
          'Reconexão necessária',
          'Um ou mais bancos precisam que você refaça o login na aba Bancos.',
        );
      } else if (report.items.some((i) => i.refreshFailed)) {
        const msg = report.items.find((i) => i.refreshError)?.refreshError || 'O banco ainda está processando a atualização.';
        Alert.alert('Sincronização parcial', msg);
      }
    } finally {
      setRefreshing(false);
    }
  }, [loadAllFinanceData]);

  const bankTotal = useMemo(
    () => accounts.filter((a) => a.account_type !== 'CREDIT').reduce((s, a) => s + (a.balance || 0), 0),
    [accounts],
  );
  const billsTotal = useMemo(
    () => accounts.filter((a) => a.account_type === 'CREDIT').reduce((s, a) => s + Math.abs(a.balance || 0), 0),
    [accounts],
  );
  const freeBalance =
    bankTotal > 0 || billsTotal > 0 ? bankTotal - billsTotal : summary.safe_to_spend_total || summary.total_balance;
  const connectedCount = Math.max(summary.connected_institutions_count, connections.length);
  const hasConnectedData = connectedCount > 0 || accounts.length > 0 || transactions.length > 0;
  const syncLabel = useMemo(() => latestSyncLabel(connections, accounts), [connections, accounts]);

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

  return {
    summary, accounts, transactions, connections, wealthSummary, recurringItems,
    loading, refreshing, freeBalance, connectedCount, hasConnectedData, syncLabel,
    budgetItems, goalItems, subReminderOverrides,
    setGoalContribOverrides, setSubReminderOverrides,
    loadAllFinanceData, onRefresh, handleSaveBudget, handleRemoveBudget, handleCreateGoal,
  };
}
