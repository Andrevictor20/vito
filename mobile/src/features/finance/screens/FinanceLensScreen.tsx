import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Header } from '../../../components/common/Header';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import {
  FinanceBanksTab,
  FinanceCardsTab,
  FinanceGoalsTab,
  FinanceStatementTab,
} from '../components/lens/FinanceLensTabs';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { api } from '../../../services/api';
import { chatPromptBus, dataSync } from '../../../services/dataSync';
import type {
  FinanceAccount,
  FinanceConnection,
  FinanceSubScreenKey,
  FinanceTransaction,
  FinanceWealthSummary,
  FinancialSummary,
} from '../types/finance';
import { FinanceModalsHost } from '../components/FinanceModalsHost';
import { FinanceBanksAndCardsSheet } from '../components/sheets/FinanceBanksAndCardsSheet';
import { AddRecurringBillSheet } from '../components/sheets/AddRecurringBillSheet';
import { FinanceCardDetailSheet } from '../components/sheets/FinanceCardDetailSheet';
import { FinanceBudgetSheet, type EditableBudgetItem } from '../components/sheets/FinanceBudgetSheet';
import {
  FinanceLensAttentionList,
  FinanceLensBudgetSection,
  FinanceLensEmptyCard,
  FinanceLensLatestTransactionsCard,
  FinanceLensLoadingCard,
  FinanceLensMonthRecap,
  FinanceLensPulseBlock,
  FinanceLensQuickChips,
  FinanceLensWeekScrubChart,
  type LensAttentionItem,
} from '../components/lens/FinanceLensSections';
import {
  createRecurringBill,
  fetchRecurringBills,
  updateRecurringBillStatus,
  type RecurringBillItem,
} from '../../../services/recurringBillsApi';
import { EMPTY_FINANCIAL_SUMMARY, normalizeSummary } from '../utils/financeHelpers';
import { syncAllUserConnections } from '../services/financeSyncRunner';
import { useFinanceAutoSync } from '../hooks/useFinanceAutoSync';
import { mergeLimitsIntoSummary } from '../components/dashboard/FinancePromptChipsBar';
import { voiceLensBus } from '../../../services/voiceLensBus';

export const FinanceLensScreen: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const [summary, setSummary] = useState<FinancialSummary>(EMPTY_FINANCIAL_SUMMARY);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [connections, setConnections] = useState<FinanceConnection[]>([]);
  const [wealthSummary, setWealthSummary] = useState<FinanceWealthSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isPrivacyHidden, setIsPrivacyHidden] = useState(false);

  const [banksSheetVisible, setBanksSheetVisible] = useState(false);
  const [connectModalVisible, setConnectModalVisible] = useState(false);
  const [askSheetVisible, setAskSheetVisible] = useState(false);
  const [subScreenKey, setSubScreenKey] = useState<FinanceSubScreenKey | null>(null);
  const [selectedTx, setSelectedTx] = useState<FinanceTransaction | null>(null);
  const [splitTx, setSplitTx] = useState<FinanceTransaction | null>(null);
  const [reimbTx, setReimbTx] = useState<FinanceTransaction | null>(null);
  const [manualWalletVisible, setManualWalletVisible] = useState(false);
  const [manualExpenseVisible, setManualExpenseVisible] = useState(false);
  const [newLimitVisible, setNewLimitVisible] = useState(false);
  const [calendarSyncVisible, setCalendarSyncVisible] = useState(false);
  const [canIBuyVisible, setCanIBuyVisible] = useState(false);
  const [addRecurringVisible, setAddRecurringVisible] = useState(false);
  const [selectedCard, setSelectedCard] = useState<FinanceAccount | null>(null);
  const [budgetSheetVisible, setBudgetSheetVisible] = useState(false);
  const [editingBudget, setEditingBudget] = useState<EditableBudgetItem | null>(null);
  const [budgetOverrides, setBudgetOverrides] = useState<Record<string, { limit: number; alertAt80: boolean } | null>>({});
  const [financeTab, setFinanceTab] = useState<'geral' | 'cartoes' | 'extrato' | 'metas' | 'bancos'>('geral');
  const [recurringItems, setRecurringItems] = useState<RecurringBillItem[]>([]);
  const [recurringTotalCents, setRecurringTotalCents] = useState(0);

  const loadAllFinanceData = useCallback(async () => {
    try {
      const [sumRes, accRes, txRes, connRes, limitsRes, wealthRes, recRes] = await Promise.allSettled([
        api.finance.getSummary(), api.finance.getAccounts(), api.finance.getTransactions(100, 0),
        api.finance.getConnections(), api.finance.getLimits(), api.finance.getWealthSummary(), fetchRecurringBills(),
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
        setRecurringTotalCents(recRes.value.monthly_total_cents || 0);
      }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    voiceLensBus.setContext({ scope: '@financas', isPrivacyHidden });
  }, [isPrivacyHidden]);

  useEffect(() => {
    void loadAllFinanceData();
    const unsub = dataSync.subscribe('refresh_finance', loadAllFinanceData);
    return () => unsub();
  }, [loadAllFinanceData]);

  useFinanceAutoSync({ connections, enabled: !loading && connections.length > 0 });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    hapticFeedback.light();
    await syncAllUserConnections();
    await loadAllFinanceData();
    setRefreshing(false);
  }, [loadAllFinanceData]);

  const sendPromptToVito = useCallback((prompt: string) => {
    hapticFeedback.selection();
    chatPromptBus.notify(prompt);
  }, []);

  const bankTotal = useMemo(
    () => accounts.filter((a) => a.account_type !== 'CREDIT').reduce((s, a) => s + (a.balance || 0), 0),
    [accounts]
  );
  const billsTotal = useMemo(
    () => accounts.filter((a) => a.account_type === 'CREDIT').reduce((s, a) => s + Math.abs(a.balance || 0), 0),
    [accounts]
  );
  const freeBalance =
    bankTotal > 0 || billsTotal > 0 ? bankTotal - billsTotal : summary.safe_to_spend_total || summary.total_balance;
  const connectedCount = Math.max(summary.connected_institutions_count, connections.length);
  const hasConnectedData = connectedCount > 0 || accounts.length > 0 || transactions.length > 0;
  const dailyPace = Math.max(
    0,
    Math.round((summary.month_expenses || 0) / Math.max(1, new Date().getDate())),
  );
  const flowRatio = Math.min(
    1,
    Math.max(0, (summary.month_expenses || 0) / Math.max(1, summary.month_income || bankTotal || 1)),
  );
  const paceColor = flowRatio >= 0.9 ? colors.red : flowRatio >= 0.7 ? colors.orange : colors.acc;

  const attentionItems = useMemo<LensAttentionItem[]>(() => {
    const list: LensAttentionItem[] = [];
    for (const card of accounts.filter((a) => a.account_type === 'CREDIT' && Math.abs(a.balance) > 0)) {
      const inst = (card.institution_name || '').toLowerCase();
      const matchingBank = accounts
        .filter((a) => a.account_type !== 'CREDIT' && (a.institution_name || '').toLowerCase() === inst)
        .reduce((s, a) => s + (a.balance || 0), 0);
      if (matchingBank > 0 && matchingBank < Math.abs(card.balance)) {
        list.push({
          id: `liq_${card.id}`,
          label: 'Saldo abaixo da fatura',
          title: `Saldo ${card.institution_name || 'do banco'} abaixo da fatura`,
          cta: 'Simular',
          onPress: () => setCanIBuyVisible(true),
        });
      }
      if (list.length >= 2) break;
    }
    if (list.length < 2 && summary.subscriptions.length > 0 && billsTotal > 0) {
      const n = summary.subscriptions.length;
      list.push({
        id: 'upcoming_bills_hint',
        label: 'Assinaturas deste mês',
        title: `${n} ${n === 1 ? 'assinatura ativa' : 'assinaturas ativas'} este mês`,
        cta: 'Ver',
        onPress: () => setSubScreenKey('sub'),
      });
    }
    return list.slice(0, 2);
  }, [accounts, billsTotal, summary.subscriptions.length]);

  const monthLabel = useMemo(() => new Date().toLocaleDateString('pt-BR', { month: 'long' }), []);
  const budgetItems = useMemo(() => {
    const map = new Map<string, EditableBudgetItem>();
    for (const b of summary.budgets || []) {
      const key = (b.title || '').trim();
      if (!key) continue;
      const ov = budgetOverrides[key];
      if (ov === null) continue;
      map.set(key, {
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

  const latestTransactions = useMemo(() => transactions.slice(0, 3), [transactions]);

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      <Header
        title="Finanças"
        subtitle={`${connectedCount} ${connectedCount === 1 ? 'banco conectado' : 'bancos conectados'} · via Pluggy`}
        activeTab="finance"
        align="left"
        contextualActions={
          <>
            <TouchableOpacity
              style={styles.headerIcon}
              onPress={() => {
                hapticFeedback.selection();
                setIsPrivacyHidden((p) => !p);
              }}
              accessibilityRole="button"
              accessibilityLabel={isPrivacyHidden ? 'Mostrar valores' : 'Ocultar valores'}
              hitSlop={6}
            >
              <ProtoUiIcon
                name={isPrivacyHidden ? 'visibility-off' : 'visibility'}
                size={22}
                color={colors.ink}
              />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerIcon}
              onPress={() => {
                hapticFeedback.light();
                void onRefresh();
              }}
              accessibilityRole="button"
              accessibilityLabel="Atualizar finanças"
              hitSlop={6}
            >
              <ProtoUiIcon name="refresh" size={22} color={refreshing ? colors.muted : colors.ink} />
            </TouchableOpacity>
          </>
        }
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, getCenteredContentStyle(layout), { paddingBottom: 132 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} />}
        showsVerticalScrollIndicator={false}
      >
        <VitoOrgControl
          variant="underline"
          value={financeTab}
          onChange={setFinanceTab}
          options={[
            { key: 'geral', label: 'Geral' },
            { key: 'cartoes', label: 'Cartões' },
            { key: 'extrato', label: 'Extrato' },
            { key: 'metas', label: 'Metas' },
            { key: 'bancos', label: 'Bancos', badge: connectedCount },
          ]}
        />

        {loading && !hasConnectedData ? (
          <FinanceLensLoadingCard />
        ) : !hasConnectedData && financeTab === 'geral' ? (
          <FinanceLensEmptyCard onConnect={() => setConnectModalVisible(true)} />
        ) : (
          <>
            {financeTab === 'geral' ? (
              <>
                <FinanceLensPulseBlock
                  freeBalance={freeBalance}
                  bankTotal={bankTotal}
                  billsTotal={billsTotal}
                  dailyPace={dailyPace}
                  flowRatio={flowRatio}
                  paceColor={paceColor}
                  isPrivacyHidden={isPrivacyHidden}
                />

                <FinanceLensWeekScrubChart
                  transactions={transactions}
                  isPrivacyHidden={isPrivacyHidden}
                />

                <FinanceLensMonthRecap
                  summary={summary}
                  isPrivacyHidden={isPrivacyHidden}
                  onOpenDetail={() => setSubScreenKey('flow')}
                />

                <FinanceLensAttentionList items={attentionItems} />

                <FinanceLensBudgetSection
                  monthLabel={monthLabel}
                  items={budgetItems}
                  isPrivacyHidden={isPrivacyHidden}
                  onEditBudget={(item) => { setEditingBudget(item); setBudgetSheetVisible(true); }}
                  onAddBudget={() => { setEditingBudget(null); setBudgetSheetVisible(true); }}
                />

                <FinanceLensLatestTransactionsCard
                  transactions={latestTransactions}
                  isPrivacyHidden={isPrivacyHidden}
                  onViewStatement={() => setFinanceTab('extrato')}
                  onSelectTransaction={setSelectedTx}
                />

                <FinanceLensQuickChips
                  onOpenCanIBuy={() => setCanIBuyVisible(true)}
                  onAskSummary={() => sendPromptToVito('@financas Faça o resumo do meu mês')}
                  onOpenCards={() => setFinanceTab('cartoes')}
                />
              </>
            ) : null}

            {financeTab === 'cartoes' ? (
              <FinanceCardsTab
                accounts={accounts}
                recurringItems={recurringItems}
                recurringTotalCents={recurringTotalCents}
                isPrivacyHidden={isPrivacyHidden}
                onOpenBanksSheet={() => setBanksSheetVisible(true)}
                onSelectCard={setSelectedCard}
                onAddRecurring={() => setAddRecurringVisible(true)}
                onConfirmRecurring={(id) => {
                  void updateRecurringBillStatus(id, 'active').then(() => loadAllFinanceData());
                }}
                onDismissRecurring={(id) => {
                  void updateRecurringBillStatus(id, 'dismissed').then(() => loadAllFinanceData());
                }}
              />
            ) : null}

            {financeTab === 'extrato' ? (
              <FinanceStatementTab
                transactions={transactions}
                isPrivacyHidden={isPrivacyHidden}
                onSelectTransaction={setSelectedTx}
                onOpenFullStatement={() => setSubScreenKey('ext')}
              />
            ) : null}

            {financeTab === 'metas' ? (
              <FinanceGoalsTab
                summary={summary}
                isPrivacyHidden={isPrivacyHidden}
                onOpenNewLimit={() => setNewLimitVisible(true)}
                onOpenCanIBuy={() => setCanIBuyVisible(true)}
              />
            ) : null}

            {financeTab === 'bancos' ? (
              <FinanceBanksTab
                connections={connections}
                accounts={accounts}
                isPrivacyHidden={isPrivacyHidden}
                isSyncing={refreshing}
                onConnectBank={() => setConnectModalVisible(true)}
                onOpenBanksSheet={() => setBanksSheetVisible(true)}
                onRefresh={() => void onRefresh()}
              />
            ) : null}
          </>
        )}
      </ScrollView>

      <FinanceCardDetailSheet
        visible={Boolean(selectedCard)}
        card={selectedCard}
        isPrivacyHidden={isPrivacyHidden}
        onClose={() => setSelectedCard(null)}
      />

      <FinanceBudgetSheet
        visible={budgetSheetVisible}
        budget={editingBudget}
        onClose={() => setBudgetSheetVisible(false)}
        onSave={({ category, limit, alertAt80 }) =>
          setBudgetOverrides((prev) => ({ ...prev, [category]: { limit, alertAt80 } }))
        }
        onRemove={(category) => setBudgetOverrides((prev) => ({ ...prev, [category]: null }))}
      />

      <AddRecurringBillSheet
        visible={addRecurringVisible}
        onClose={() => setAddRecurringVisible(false)}
        onSave={async (payload) => {
          await createRecurringBill(payload);
          await loadAllFinanceData();
        }}
      />

      <FinanceBanksAndCardsSheet
        visible={banksSheetVisible}
        accounts={accounts}
        connections={connections}
        isPrivacyHidden={isPrivacyHidden}
        onClose={() => setBanksSheetVisible(false)}
        onConnectBank={() => setConnectModalVisible(true)}
        onOpenManualWallet={() => setManualWalletVisible(true)}
      />

      <FinanceModalsHost
        summary={summary} wealthSummary={wealthSummary} accounts={accounts} transactions={transactions}
        connections={connections} isPrivacyHidden={isPrivacyHidden} askSheetVisible={askSheetVisible}
        subScreenKey={subScreenKey} selectedTx={selectedTx} splitTx={splitTx} reimbTx={reimbTx}
        manualWalletVisible={manualWalletVisible} manualExpenseVisible={manualExpenseVisible}
        newLimitVisible={newLimitVisible} calendarSyncVisible={calendarSyncVisible}
        canIBuyVisible={canIBuyVisible} connectModalVisible={connectModalVisible}
        onCloseAsk={() => setAskSheetVisible(false)} onSetSubScreen={setSubScreenKey}
        onSetSelectedTx={setSelectedTx} onSetSplitTx={setSplitTx} onSetReimbTx={setReimbTx}
        onSetManualWallet={setManualWalletVisible} onSetManualExpense={setManualExpenseVisible}
        onSetNewLimit={setNewLimitVisible} onSetCalendarSync={setCalendarSyncVisible}
        onSetCanIBuy={setCanIBuyVisible} onSetConnectModal={setConnectModalVisible}
        onAskVito={sendPromptToVito} onReloadFinance={() => void loadAllFinanceData()}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 6, gap: 16 },
  headerIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
