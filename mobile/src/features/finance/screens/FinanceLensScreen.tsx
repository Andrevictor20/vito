import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Header, HeaderRoundButton } from '../../../components/common/Header';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import {
  FinanceBanksTab,
  FinanceCardsTab,
  FinanceGoalsTab,
  FinanceStatementTab,
} from '../components/lens/FinanceLensTabs';
import { v5Radii } from '../../../theme/tokens';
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
import { RecurringBillsHubCard } from '../components/overview/RecurringBillsHubCard';
import { FinanceMonthAndCards } from '../components/dashboard/FinanceMonthAndCards';
import {
  FinanceLensAttentionList,
  FinanceLensEmptyCard,
  FinanceLensLatestTransactionsCard,
  FinanceLensLoadingCard,
  FinanceLensPulseBlock,
  FinanceLensQuickChips,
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
  const [financeTab, setFinanceTab] = useState<'geral' | 'cartoes' | 'extrato' | 'metas' | 'bancos'>('geral');
  const [recurringItems, setRecurringItems] = useState<RecurringBillItem[]>([]);
  const [recurringTotalCents, setRecurringTotalCents] = useState(0);

  const loadAllFinanceData = useCallback(async () => {
    try {
      const [sumRes, accRes, txRes, connRes, limitsRes, wealthRes, recRes] = await Promise.allSettled([
        api.finance.getSummary(),
        api.finance.getAccounts(),
        api.finance.getTransactions(100, 0),
        api.finance.getConnections(),
        api.finance.getLimits(),
        api.finance.getWealthSummary(),
        fetchRecurringBills(),
      ]);
      const baseSummary =
        sumRes.status === 'fulfilled' && sumRes.value
          ? normalizeSummary(sumRes.value)
          : sumRes.status === 'rejected'
            ? EMPTY_FINANCIAL_SUMMARY
            : null;
      if (baseSummary) {
        setSummary(
          limitsRes.status === 'fulfilled' && Array.isArray(limitsRes.value)
            ? mergeLimitsIntoSummary(baseSummary, limitsRes.value)
            : baseSummary
        );
      }
      if (accRes.status === 'fulfilled' && Array.isArray(accRes.value)) setAccounts(accRes.value);
      if (txRes.status === 'fulfilled' && Array.isArray(txRes.value)) setTransactions(txRes.value);
      if (connRes.status === 'fulfilled' && Array.isArray(connRes.value)) setConnections(connRes.value);
      if (wealthRes.status === 'fulfilled' && wealthRes.value) setWealthSummary(wealthRes.value);
      if (recRes.status === 'fulfilled' && recRes.value) {
        setRecurringItems(Array.isArray(recRes.value.items) ? recRes.value.items : []);
        setRecurringTotalCents(recRes.value.monthly_total_cents || 0);
      }
    } finally {
      setLoading(false);
    }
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
        title: `${n} ${n === 1 ? 'assinatura ativa' : 'assinaturas ativas'} este mês`,
        cta: 'Ver',
        onPress: () => setSubScreenKey('sub'),
      });
    }
    return list.slice(0, 2);
  }, [accounts, billsTotal, summary.subscriptions.length]);

  const latestTransactions = useMemo(() => transactions.slice(0, 3), [transactions]);

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      <Header
        activeTab="finance"
        align="left"
        contextualActions={
          <>
            <HeaderRoundButton
              icon={isPrivacyHidden ? 'visibility-off' : 'visibility'}
              onPress={() => {
                hapticFeedback.selection();
                setIsPrivacyHidden((p) => !p);
              }}
              accessibilityLabel={isPrivacyHidden ? 'Mostrar valores' : 'Ocultar valores'}
              variant="default"
              size={20}
            />
            <TouchableOpacity
              style={[styles.bankPill, { backgroundColor: colors.surf, borderColor: colors.line }]}
              onPress={() => {
                hapticFeedback.light();
                setBanksSheetVisible(true);
              }}
              accessibilityLabel="Bancos e cartões"
            >
              <Text style={[styles.bankPillText, { color: colors.ink }]}>
                {connectedCount} {connectedCount === 1 ? 'banco' : 'bancos'}
              </Text>
            </TouchableOpacity>
            <HeaderRoundButton
              icon="auto-awesome"
              onPress={() => {
                hapticFeedback.selection();
                sendPromptToVito('@financas Como está meu pulso financeiro hoje?');
              }}
              accessibilityLabel="Pedir ao Vito sobre finanças"
              variant="primary"
              size={20}
            />
          </>
        }
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, getCenteredContentStyle(layout), { paddingBottom: 132 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} />}
        showsVerticalScrollIndicator={false}
      >
        {loading && !hasConnectedData ? (
          <FinanceLensLoadingCard />
        ) : !hasConnectedData ? (
          <FinanceLensEmptyCard onConnect={() => setConnectModalVisible(true)} />
        ) : (
          <>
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

                <FinanceMonthAndCards
                  summary={summary}
                  accounts={accounts}
                  isPrivacyHidden={isPrivacyHidden}
                  onOpenSubScreen={(k) => setSubScreenKey(k)}
                  onPressSafeToSpend={() => setCanIBuyVisible(true)}
                />

                <FinanceLensAttentionList items={attentionItems} />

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
                onConnectBank={() => setConnectModalVisible(true)}
                onOpenBanksSheet={() => setBanksSheetVisible(true)}
                onRefresh={() => void onRefresh()}
              />
            ) : null}
          </>
        )}
      </ScrollView>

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
        summary={summary}
        wealthSummary={wealthSummary}
        accounts={accounts}
        transactions={transactions}
        connections={connections}
        isPrivacyHidden={isPrivacyHidden}
        askSheetVisible={askSheetVisible}
        subScreenKey={subScreenKey}
        selectedTx={selectedTx}
        splitTx={splitTx}
        reimbTx={reimbTx}
        manualWalletVisible={manualWalletVisible}
        manualExpenseVisible={manualExpenseVisible}
        newLimitVisible={newLimitVisible}
        calendarSyncVisible={calendarSyncVisible}
        canIBuyVisible={canIBuyVisible}
        connectModalVisible={connectModalVisible}
        onCloseAsk={() => setAskSheetVisible(false)}
        onSetSubScreen={setSubScreenKey}
        onSetSelectedTx={setSelectedTx}
        onSetSplitTx={setSplitTx}
        onSetReimbTx={setReimbTx}
        onSetManualWallet={setManualWalletVisible}
        onSetManualExpense={setManualExpenseVisible}
        onSetNewLimit={setNewLimitVisible}
        onSetCalendarSync={setCalendarSyncVisible}
        onSetCanIBuy={setCanIBuyVisible}
        onSetConnectModal={setConnectModalVisible}
        onAskVito={sendPromptToVito}
        onReloadFinance={() => void loadAllFinanceData()}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 6, gap: 14 },
  bankPill: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  bankPillText: { fontSize: 13, fontWeight: '600' },
});
