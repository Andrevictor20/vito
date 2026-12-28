import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../../services/api';
import { dataSync } from '../../../services/dataSync';
import { hapticFeedback } from '../../../theme/motion';
import type {
  BestCardTodayResponse,
  FinanceAccount,
  FinanceConnection,
  FinanceTransaction,
  FinanceWealthSummary,
  FinancialSummary,
} from '../types/finance';
import { mergeLimitsIntoSummary } from '../components/dashboard/FinancePromptChipsBar';
import type { UpcomingFinanceItem } from '../components/overview/FinanceUpcomingWeekCard';
import { EMPTY_FINANCIAL_SUMMARY, normalizeSummary } from '../utils/financeHelpers';
import { syncAllUserConnections } from '../services/financeSyncRunner';
import { useFinanceAutoSync } from './useFinanceAutoSync';

export function useFinanceScreenData() {
  const [summary, setSummary] = useState<FinancialSummary>(EMPTY_FINANCIAL_SUMMARY);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [connections, setConnections] = useState<FinanceConnection[]>([]);
  const [wealthSummary, setWealthSummary] = useState<FinanceWealthSummary | null>(null);
  const [bestCard, setBestCard] = useState<BestCardTodayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadAllFinanceData = useCallback(async () => {
    try {
      const [sumRes, accRes, txRes, connRes, limitsRes, wealthRes, bestCardRes] =
        await Promise.allSettled([
          api.finance.getSummary(),
          api.finance.getAccounts(),
          api.finance.getTransactions(100, 0),
          api.finance.getConnections(),
          api.finance.getLimits(),
          api.finance.getWealthSummary(),
          api.finance.getBestCardToday(),
        ]);

      const baseSummary =
        sumRes.status === 'fulfilled' && sumRes.value
          ? normalizeSummary(sumRes.value)
          : sumRes.status === 'rejected'
            ? EMPTY_FINANCIAL_SUMMARY
            : null;

      if (baseSummary) {
        if (limitsRes.status === 'fulfilled' && Array.isArray(limitsRes.value)) {
          setSummary(mergeLimitsIntoSummary(baseSummary, limitsRes.value));
        } else {
          setSummary(baseSummary);
        }
      }

      if (accRes.status === 'fulfilled' && Array.isArray(accRes.value)) {
        setAccounts(accRes.value);
      }
      if (txRes.status === 'fulfilled' && Array.isArray(txRes.value)) {
        setTransactions(txRes.value);
      }
      if (connRes.status === 'fulfilled' && Array.isArray(connRes.value)) {
        setConnections(connRes.value);
      }
      if (wealthRes.status === 'fulfilled' && wealthRes.value) {
        setWealthSummary(wealthRes.value);
      }
      if (bestCardRes.status === 'fulfilled') {
        setBestCard(bestCardRes.value);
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

  useFinanceAutoSync({
    connections,
    enabled: !loading && connections.length > 0,
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    hapticFeedback.light();
    await syncAllUserConnections();
    await loadAllFinanceData();
    setRefreshing(false);
  }, [loadAllFinanceData]);

  const connectedCount = Math.max(
    summary.connected_institutions_count,
    connections.length,
  );
  const hasConnectedData =
    connectedCount > 0 || accounts.length > 0 || transactions.length > 0;

  const upcomingWeekItems = useMemo<UpcomingFinanceItem[]>(
    () =>
      [
        ...accounts
          .filter((a) => a.account_type === 'CREDIT' && Math.abs(a.balance) > 0 && a.due_day)
          .map((a) => ({
            id: `card_${a.id}`,
            title: `Fatura ${a.name || a.institution_name || 'Cartão'}`,
            dateLabel: `Vence dia ${a.due_day}`,
            amount: Math.abs(a.balance),
          })),
        ...summary.subscriptions.slice(0, 3).map((s, idx) => ({
          id: `sub_${idx}_${s.merchant_name || 'sub'}`,
          title: s.merchant_name || 'Assinatura',
          dateLabel: 'Assinatura mensal',
          amount: s.amount || 0,
        })),
      ].slice(0, 4),
    [accounts, summary.subscriptions],
  );

  return {
    summary,
    accounts,
    transactions,
    connections,
    wealthSummary,
    bestCard,
    loading,
    refreshing,
    connectedCount,
    hasConnectedData,
    upcomingWeekItems,
    loadAllFinanceData,
    onRefresh,
  };
}
