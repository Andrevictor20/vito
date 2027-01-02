import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Header } from '../../../components/common/Header';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import {
  DEFAULT_STATEMENT_FILTER,
  FinanceBanksTab,
  FinanceCardsTab,
  FinanceGoalsTab,
  FinanceStatementTab,
  type LensBankRowItem,
  type LensGoalRowItem,
  type LensSubscriptionRow,
  type StatementFilterState,
} from '../components/lens/FinanceLensTabs';
import { FinanceLensSheetsHost } from '../components/lens/FinanceLensSheetsHost';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { api as _unusedApi } from '../../../services/api';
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
import type { EditableBudgetItem } from '../components/sheets/FinanceBudgetSheet';
import {
  FinanceLensBudgetSection,
  FinanceLensEmptyCard,
  FinanceLensMonthRecap,
} from '../components/lens/FinanceLensSections';
import { FinanceCategoryDonut } from '../components/lens/FinanceCategoryDonut';
import { FinanceDailyHeroCard } from '../components/lens/FinanceDailyHeroCard';
import { FinanceLensSkeleton } from '../components/lens/FinanceLensSkeleton';
import { FinanceVitoAlertsStrip } from '../components/lens/FinanceVitoAlertsStrip';
import {
  computeCategoryComparisons,
  type CategoryComparisonItem,
  type VitoProactiveAlert,
} from '../utils/financeInsightsEngine';
import type { WeekSpendDay } from '../components/lens/FinanceLensWeekChart';
import { createRecurringBill } from '../../../services/recurringBillsApi';
import { useFinanceLensData } from '../hooks/useFinanceLensData';
import { voiceLensBus } from '../../../services/voiceLensBus';
import { setWidgetHideMoney } from '../../home/utils/widgetSyncBridge';

export const FinanceLensScreen: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const [connectModalVisible, setConnectModalVisible] = useState(false);
  const {
    summary, accounts, transactions, connections, wealthSummary, recurringItems,
    loading, refreshing, bankTotal, billsTotal, freeBalance, connectedCount, hasConnectedData, syncLabel,
    payday, setPayday, dismissAlert,
    dailyBudget, upcomingDueItems, categoryComparisons, vitoAlerts,
    budgetItems, goalItems, subReminderOverrides,
    setGoalContribOverrides, setSubReminderOverrides,
    loadAllFinanceData, onRefresh, handleSaveBudget, handleRemoveBudget, handleCreateGoal,
    handleRemoveBank, handleRemoveAllBanks,
  } = useFinanceLensData({ onOpenConnectModal: () => setConnectModalVisible(true) });
  const [isPrivacyHidden, setIsPrivacyHidden] = useState(false);

  const [banksSheetVisible, setBanksSheetVisible] = useState(false);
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
  const [financeTab, setFinanceTab] = useState<'geral' | 'cartoes' | 'extrato' | 'metas' | 'bancos'>('geral');
  const [_scrubbedDay, setScrubbedDay] = useState<WeekSpendDay | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<CategoryComparisonItem | null>(null);
  const [recapSheetVisible, setRecapSheetVisible] = useState(false);
  const [recapMonth, setRecapMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedSub, setSelectedSub] = useState<LensSubscriptionRow | null>(null);
  const [selectedGoal, setSelectedGoal] = useState<LensGoalRowItem | null>(null);
  const [newGoalVisible, setNewGoalVisible] = useState(false);
  const [selectedBank, setSelectedBank] = useState<LensBankRowItem | null>(null);
  const [pluggyInfoVisible, setPluggyInfoVisible] = useState(false);
  const [bankSplitMenuVisible, setBankSplitMenuVisible] = useState(false);
  const [statementFilterVisible, setStatementFilterVisible] = useState(false);
  const [statementFilter, setStatementFilter] = useState<StatementFilterState>(DEFAULT_STATEMENT_FILTER);
  const [statementQuery, setStatementQuery] = useState('');
  const [statementMonth, setStatementMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  useEffect(() => {
    voiceLensBus.setContext({ scope: '@financas', isPrivacyHidden });
    setWidgetHideMoney(isPrivacyHidden);
  }, [isPrivacyHidden]);

  const sendPromptToVito = useCallback((prompt: string) => {
    hapticFeedback.selection();
    chatPromptBus.notify(prompt);
  }, []);

  const activeCategoryComparisons = useMemo(() => {
    const now = new Date();
    const isCur = recapMonth.year === now.getFullYear() && recapMonth.month === now.getMonth();
    if (isCur && categoryComparisons.length > 0) return categoryComparisons;
    const refDate = isCur
      ? now
      : new Date(recapMonth.year, recapMonth.month + 1, 0, 12, 0, 0);
    return computeCategoryComparisons(transactions, refDate);
  }, [categoryComparisons, recapMonth, transactions]);

  const handleAlertAction = useCallback((alert: VitoProactiveAlert) => {
    if (alert.target.type === 'tab') {
      setFinanceTab(alert.target.tab);
      return;
    }
    const targetCategory = alert.target.category;
    const match = categoryComparisons.find((c) => c.category === targetCategory);
    if (match) {
      setSelectedCategory(match);
    } else {
      setStatementFilter({ ...DEFAULT_STATEMENT_FILTER, category: targetCategory });
      setStatementQuery('');
      setFinanceTab('extrato');
    }
  }, [categoryComparisons]);

  const monthLabel = useMemo(() => new Date().toLocaleDateString('pt-BR', { month: 'long' }), []);
  const headerSubtitle =
    connectedCount === 0
      ? 'Nenhum banco conectado'
      : `${connectedCount} ${connectedCount === 1 ? 'banco conectado' : 'bancos conectados'} · ${syncLabel}`;

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      <Header
        title="Finanças"
        subtitle={headerSubtitle}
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
              disabled={refreshing}
              onPress={() => {
                hapticFeedback.light();
                void onRefresh();
              }}
              accessibilityRole="button"
              accessibilityLabel="Atualizar finanças"
              hitSlop={6}
            >
              {refreshing ? (
                <ActivityIndicator size="small" color={colors.ink} />
              ) : (
                <ProtoUiIcon name="refresh" size={22} color={colors.ink} />
              )}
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
            { key: 'bancos', label: 'Bancos' },
          ]}
        />

        {loading && !hasConnectedData ? (
          <FinanceLensSkeleton />
        ) : !hasConnectedData && financeTab === 'geral' ? (
          <FinanceLensEmptyCard onConnect={() => setConnectModalVisible(true)} />
        ) : (
          <>
            {financeTab === 'geral' ? (
              <>
                <View style={styles.geralStack}>
                  <FinanceDailyHeroCard
                    freeBalance={freeBalance}
                    bankTotal={bankTotal}
                    billsTotal={billsTotal}
                    dailyBudget={dailyBudget}
                    isPrivacyHidden={isPrivacyHidden}
                    onChangePayday={setPayday}
                  />

                  <FinanceVitoAlertsStrip
                    alerts={vitoAlerts}
                    upcomingItems={upcomingDueItems}
                    isPrivacyHidden={isPrivacyHidden}
                    onAlertAction={handleAlertAction}
                    onDismissAlert={dismissAlert}
                    onPressUpcoming={(item) => setFinanceTab(item.kind === 'card' || item.kind === 'subscription' ? 'cartoes' : 'extrato')}
                  />

                  <FinanceLensMonthRecap
                    summary={summary}
                    accounts={accounts}
                    transactions={transactions}
                    isPrivacyHidden={isPrivacyHidden}
                    selectedMonth={recapMonth}
                    onChangeMonth={setRecapMonth}
                    onOpenDetail={() => setRecapSheetVisible(true)}
                    onSyncHistory={() => void onRefresh()}
                    isSyncingHistory={refreshing}
                  />

                  <FinanceCategoryDonut
                    transactions={transactions}
                    categoryComparisons={activeCategoryComparisons}
                    freeBalance={freeBalance}
                    isPrivacyHidden={isPrivacyHidden}
                    onSelectDay={setScrubbedDay}
                    onOpenCategoryDetail={setSelectedCategory}
                    onViewAllStatement={() => {
                      setStatementFilter(DEFAULT_STATEMENT_FILTER);
                      setStatementQuery('');
                      setFinanceTab('extrato');
                    }}
                  />

                  <FinanceLensBudgetSection
                    monthLabel={monthLabel}
                    items={budgetItems}
                    isPrivacyHidden={isPrivacyHidden}
                    onEditBudget={(item) => { setEditingBudget(item); setBudgetSheetVisible(true); }}
                    onAddBudget={() => { setEditingBudget(null); setBudgetSheetVisible(true); }}
                  />
                </View>
              </>
            ) : null}

            {financeTab === 'cartoes' ? (
              <FinanceCardsTab
                accounts={accounts}
                subscriptions={summary.subscriptions || []}
                recurringItems={recurringItems}
                reminderOverrides={subReminderOverrides}
                syncLabel={syncLabel}
                isSyncing={refreshing}
                isPrivacyHidden={isPrivacyHidden}
                onRefresh={() => void onRefresh()}
                onSelectCard={(card) => setSelectedCard(card)}
                onSelectSubscription={(sub) => setSelectedSub(sub)}
                onConnectBank={() => setConnectModalVisible(true)}
              />
            ) : null}

            {financeTab === 'extrato' ? (
              <FinanceStatementTab
                transactions={transactions}
                accounts={accounts}
                syncLabel={syncLabel}
                isPrivacyHidden={isPrivacyHidden}
                monthDate={statementMonth}
                onChangeMonth={(next) => {
                  setStatementMonth(next);
                  setStatementFilter((prev) => ({ ...prev, day: null }));
                }}
                filter={statementFilter}
                onChangeFilter={setStatementFilter}
                query={statementQuery}
                onChangeQuery={setStatementQuery}
                onOpenFilterSheet={() => setStatementFilterVisible(true)}
                onClearAll={() => {
                  setStatementFilter(DEFAULT_STATEMENT_FILTER);
                  setStatementQuery('');
                }}
                onSelectTransaction={setSelectedTx}
              />
            ) : null}

            {financeTab === 'metas' ? (
              <FinanceGoalsTab
                summary={summary}
                goals={goalItems}
                freeBalance={freeBalance}
                isPrivacyHidden={isPrivacyHidden}
                onSelectGoal={(goal) => setSelectedGoal(goal)}
                onOpenNewGoal={() => setNewGoalVisible(true)}
              />
            ) : null}

            {financeTab === 'bancos' ? (
              <FinanceBanksTab
                connections={connections}
                accounts={accounts}
                syncLabel={syncLabel}
                isSyncing={refreshing}
                onRefresh={() => void onRefresh()}
                onSelectBank={(bank) => setSelectedBank(bank)}
                onRemoveBank={handleRemoveBank}
                onConnectBank={() => setConnectModalVisible(true)}
                onOpenSplitMenu={() => setBankSplitMenuVisible(true)}
              />
            ) : null}
          </>
        )}
      </ScrollView>

      <FinanceLensSheetsHost
        summary={summary}
        accounts={accounts}
        transactions={transactions}
        isPrivacyHidden={isPrivacyHidden}
        selectedCategory={selectedCategory}
        onCloseCategory={() => setSelectedCategory(null)}
        onViewCategoryInStatement={(category) => {
          setStatementFilter({ ...DEFAULT_STATEMENT_FILTER, category });
          setStatementQuery('');
          setFinanceTab('extrato');
        }}
        recapSheetVisible={recapSheetVisible}
        recapMonth={recapMonth}
        onCloseRecap={() => setRecapSheetVisible(false)}
        selectedCard={selectedCard}
        onCloseCard={() => setSelectedCard(null)}
        onViewCardTransactions={(card) => {
          setStatementFilter({ ...DEFAULT_STATEMENT_FILTER, accountId: card.id });
          setStatementQuery('');
          setFinanceTab('extrato');
        }}
        selectedSub={selectedSub}
        onCloseSub={() => setSelectedSub(null)}
        onToggleSubReminder={(subId, nextValue) => {
          setSubReminderOverrides((prev) => ({ ...prev, [subId]: nextValue }));
          setSelectedSub((prev) => (prev && prev.id === subId ? { ...prev, remindBefore: nextValue } : prev));
        }}
        statementFilterVisible={statementFilterVisible}
        statementMonth={statementMonth}
        statementFilter={statementFilter}
        statementQuery={statementQuery}
        onCloseStatementFilter={() => setStatementFilterVisible(false)}
        onApplyStatementFilter={setStatementFilter}
        selectedGoal={selectedGoal}
        onCloseGoal={() => setSelectedGoal(null)}
        onSaveGoalContribution={(goalId, next) => {
          setGoalContribOverrides((prev) => ({ ...prev, [goalId]: next }));
        }}
        newGoalVisible={newGoalVisible}
        onCloseNewGoal={() => setNewGoalVisible(false)}
        onCreateGoal={handleCreateGoal}
        selectedBank={selectedBank}
        onCloseBank={() => setSelectedBank(null)}
        onRemoveBank={handleRemoveBank}
        hasConnections={connections.length > 0}
        onRemoveAllBanks={handleRemoveAllBanks}
        onOpenCalendarSync={() => setCalendarSyncVisible(true)}
        pluggyInfoVisible={pluggyInfoVisible}
        onClosePluggyInfo={() => setPluggyInfoVisible(false)}
        bankSplitMenuVisible={bankSplitMenuVisible}
        onCloseBankSplitMenu={() => setBankSplitMenuVisible(false)}
        onOpenPluggyInfo={() => setPluggyInfoVisible(true)}
        budgetSheetVisible={budgetSheetVisible}
        editingBudget={editingBudget}
        onCloseBudget={() => setBudgetSheetVisible(false)}
        onSaveBudget={(payload) => void handleSaveBudget(payload)}
        onRemoveBudget={handleRemoveBudget}
        onSwitchTab={setFinanceTab}
        onRefresh={() => void onRefresh()}
        onConnectBank={() => setConnectModalVisible(true)}
        onAskVito={sendPromptToVito}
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
  scroll: { paddingHorizontal: 18, paddingTop: 10, gap: 18 },
  geralStack: { gap: 28, paddingTop: 4 },
  plainHero: { paddingHorizontal: 2, gap: 4 },
  headerIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
