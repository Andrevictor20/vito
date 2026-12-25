import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { financeScreenStyles as styles } from './FinanceScreen.styles';
import { Header, HeaderRoundButton } from '../../../components/common/Header';
import { LiquidSegmentedControl, VitoGlassSurface } from '../../../components/glass';
import { v5Radii } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';
import { MOTION_CURVES, hapticFeedback } from '../../../theme/motion';
import { StaggerItem, useReduceMotion } from '../../../theme/vitoMotion';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { api } from '../../../services/api';
import { chatPromptBus, dataSync, tabNavigationBus } from '../../../services/dataSync';
import type {
  BestCardTodayResponse,
  FinanceAccount,
  FinanceConnection,
  FinanceSubScreenKey,
  FinanceTransaction,
  FinanceWealthSummary,
  FinancialSummary,
} from '../types/finance';
import { FinanceHeroAndRail } from '../components/dashboard/FinanceHeroAndRail';
import { FinanceAccountsTab } from '../components/dashboard/FinanceAccountsTab';
import { FinanceMonthAndCards } from '../components/dashboard/FinanceMonthAndCards';
import { RecentTransactionsList } from '../components/dashboard/RecentTransactionsList';
import { FinanceGoalsCard } from '../components/dashboard/FinanceGoalsCard';
import { FinanceAttentionSection } from '../components/dashboard/FinanceAttentionSection';
import {
  FinanceAskChipsBar,
  FinanceEmptyConnectCard,
  FinancePlanningActionsCard,
  mergeLimitsIntoSummary,
} from '../components/dashboard/FinancePromptChipsBar';
import { FinanceModalsHost } from '../components/FinanceModalsHost';
import { FinanceReviewQueueCard } from '../components/overview/FinanceReviewQueueCard';
import { FinanceUpcomingWeekCard, type UpcomingFinanceItem } from '../components/overview/FinanceUpcomingWeekCard';
import {
  EMPTY_FINANCIAL_SUMMARY,
  formatBRL,
  normalizeSummary,
} from '../utils/financeHelpers';
import { syncAllUserConnections } from '../services/financeSyncRunner';
import { useFinanceAutoSync } from '../hooks/useFinanceAutoSync';

export type FinanceSubTab = 'overview' | 'transactions' | 'accounts' | 'planning';

const FINANCE_SUBTABS: readonly { id: FinanceSubTab; label: string }[] = [
  { id: 'overview', label: 'Visão geral' },
  { id: 'transactions', label: 'Extrato' },
  { id: 'accounts', label: 'Contas' },
  { id: 'planning', label: 'Planejar' },
];

export const FinanceScreen: React.FC = () => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const layout = useResponsiveLayout();
  const [activeSubTab, setActiveSubTab] = useState<FinanceSubTab>('overview');
  const [summary, setSummary] = useState<FinancialSummary>(EMPTY_FINANCIAL_SUMMARY);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [connections, setConnections] = useState<FinanceConnection[]>([]);
  const [wealthSummary, setWealthSummary] = useState<FinanceWealthSummary | null>(null);
  const [bestCard, setBestCard] = useState<BestCardTodayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [connectModalVisible, setConnectModalVisible] = useState(false);
  const [askSheetVisible, setAskSheetVisible] = useState(false);
  const [subScreenKey, setSubScreenKey] = useState<FinanceSubScreenKey | null>(null);
  const [isPrivacyHidden, setIsPrivacyHidden] = useState(false);
  const [selectedTx, setSelectedTx] = useState<FinanceTransaction | null>(null);
  const [splitTx, setSplitTx] = useState<FinanceTransaction | null>(null);
  const [reimbTx, setReimbTx] = useState<FinanceTransaction | null>(null);
  const [manualWalletVisible, setManualWalletVisible] = useState(false);
  const [manualExpenseVisible, setManualExpenseVisible] = useState(false);
  const [newLimitVisible, setNewLimitVisible] = useState(false);
  const [calendarSyncVisible, setCalendarSyncVisible] = useState(false);
  const [canIBuyVisible, setCanIBuyVisible] = useState(false);

  const subTabFade = useSharedValue(1);
  const firstSubTabRender = useRef(true);

  useEffect(() => {
    if (firstSubTabRender.current) {
      firstSubTabRender.current = false;
      return;
    }
    if (reduceMotion) {
      cancelAnimation(subTabFade);
      subTabFade.value = 1;
      return;
    }
    const [x1, y1, x2, y2] = MOTION_CURVES.q;
    cancelAnimation(subTabFade);
    subTabFade.value = Platform.OS === 'android' ? 0.88 : 0;
    subTabFade.value = withTiming(1, {
      duration: Platform.OS === 'android' ? 160 : 240,
      easing: Easing.bezier(x1, y1, x2, y2),
    });

  return () => cancelAnimation(subTabFade);
  }, [activeSubTab, reduceMotion, subTabFade]);

  const subTabContentStyle = useAnimatedStyle(() => ({
    flex: 1,
    minHeight: 0,
    opacity: subTabFade.value,
    transform: [{ translateY: interpolate(subTabFade.value, [0, 1], [8, 0], Extrapolation.CLAMP) }],
  }));

  const loadAllFinanceData = useCallback(async () => {
    try {
      const [sumRes, accRes, txRes, connRes, limitsRes, wealthRes, bestCardRes] = await Promise.allSettled([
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

  const sendPromptToVito = useCallback((prompt: string) => {
    hapticFeedback.selection();
    chatPromptBus.notify(prompt);
  }, []);

  const togglePrivacy = useCallback(() => {
    hapticFeedback.selection();
    setIsPrivacyHidden((prev) => !prev);
  }, []);

  const connectedCount = Math.max(
    summary.connected_institutions_count,
    connections.length
  );
  const hasConnectedData =
    connectedCount > 0 || accounts.length > 0 || transactions.length > 0;

  const headerSubtitle =
    connectedCount > 0
      ? `${connectedCount} ${connectedCount === 1 ? 'banco conectado' : 'bancos conectados'}`
      : 'Conecte seus bancos';

  const upcomingWeekItems: UpcomingFinanceItem[] = [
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
  ].slice(0, 4);

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      <Header
        activeTab="finance"
        align="left"
        subtitle={headerSubtitle}
        onPressTitle={() => {
          hapticFeedback.light();
          if (connectedCount > 0 || accounts.length > 0) {
            setSubScreenKey('conn');
          } else {
            setConnectModalVisible(true);
          }
        }}
        contextualActions={
          <>
            <HeaderRoundButton
              icon={isPrivacyHidden ? 'visibility-off' : 'visibility'}
              onPress={togglePrivacy}
              accessibilityLabel={isPrivacyHidden ? 'Mostrar valores' : 'Ocultar valores'}
              variant="default"
              size={20}
            />
            <HeaderRoundButton
              icon="auto-awesome"
              onPress={() => {
                hapticFeedback.selection();
                setAskSheetVisible(true);
              }}
              accessibilityLabel="Pedir ao Vito: finanças"
              variant="primary"
              size={20}
            />
          </>
        }
      />

      <View style={[styles.switcherWrap, getCenteredContentStyle(layout)]}>
        <LiquidSegmentedControl
          options={FINANCE_SUBTABS}
          value={activeSubTab}
          onChange={(id) => setActiveSubTab(id as FinanceSubTab)}
          testID="finance-segmented"
        />
      </View>

      <Animated.View style={subTabContentStyle}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, getCenteredContentStyle(layout), { paddingBottom: layout.dockClearance }]}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} />
          }
          showsVerticalScrollIndicator={false}
        >
          {loading && !hasConnectedData ? (
            <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.loadingCard}>
              <ActivityIndicator size="small" color={colors.ink} />
              <Text style={[styles.loadingSub, { color: colors.muted }]}>
                Carregando suas finanças...
              </Text>
            </VitoGlassSurface>
          ) : activeSubTab === 'overview' ? (
            !hasConnectedData ? (
              <>
                <FinanceEmptyConnectCard onConnect={() => setConnectModalVisible(true)} />
                <FinanceAskChipsBar
                  includeSimulator={false}
                  onOpenCanIBuy={() => setCanIBuyVisible(true)}
                  onSelectPrompt={sendPromptToVito}
                />
              </>
            ) : (
              <>
                {/* Essencial da tela principal: Saldo, Contas, Alertas urgentes e Resumo do Mês/Cartões */}
                <StaggerItem index={0}>
                  <FinanceHeroAndRail
                    totalBalance={summary.total_balance}
                    wealthSummary={wealthSummary}
                    monthSurplus={
                      (summary.month_income ?? 0) -
                      (summary.month_expenses ?? summary.monthly_spend_actual ?? 0)
                    }
                    connectionsCount={connectedCount}
                    accounts={accounts}
                    connections={connections}
                    isPrivacyHidden={isPrivacyHidden}
                    compactOverview
                    onPressConnections={() => setSubScreenKey('conn')}
                    onPressWealth={() => setSubScreenKey('wealth')}
                    onPressAddBank={() => setConnectModalVisible(true)}
                    onSelectAccount={(acc) =>
                      sendPromptToVito(
                        `Me mostre os detalhes e movimentações recentes da conta ${acc.name || acc.institution_name}.`
                      )
                    }
                  />
                </StaggerItem>

                <StaggerItem index={1}>
                  <FinanceAttentionSection
                    alerts={summary.attention_alerts}
                    onPressAlertAction={sendPromptToVito}
                  />
                  <FinanceReviewQueueCard
                    transactions={transactions}
                    isPrivacyHidden={isPrivacyHidden}
                    onConfirm={(tx) => setSelectedTx(tx)}
                    onPressItem={(tx) => setSelectedTx(tx)}
                  />
                </StaggerItem>

                <StaggerItem index={2}>
                  <FinanceMonthAndCards
                    summary={summary}
                    accounts={accounts}
                    bestCard={bestCard}
                    isPrivacyHidden={isPrivacyHidden}
                    hideCreditCardSection
                    onOpenSubScreen={(key) => {
                      hapticFeedback.light();
                      setSubScreenKey(key);
                    }}
                    onPressSafeToSpend={() =>
                      sendPromptToVito(
                        `Quanto posso gastar por dia até o fim do mês? Hoje meu limite diário está em ${formatBRL(
                          summary.safe_to_spend_daily,
                          0
                        )}.`
                      )
                    }
                  />
                </StaggerItem>

                <StaggerItem index={3}>
                  <FinanceUpcomingWeekCard
                    items={upcomingWeekItems}
                    isPrivacyHidden={isPrivacyHidden}
                    onOpenAgenda={() => tabNavigationBus.notify('calendar')}
                  />
                  <RecentTransactionsList
                    transactions={transactions}
                    isPrivacyHidden={isPrivacyHidden}
                    maxItems={3}
                    sectionTitle="Últimos lançamentos"
                    actionLabel="Ver extrato"
                    onViewAll={() => setActiveSubTab('transactions')}
                    onSelectTransaction={(tx) => setSelectedTx(tx)}
                  />
                </StaggerItem>

                <FinanceAskChipsBar
                  includeSimulator={true}
                  onOpenCanIBuy={() => setCanIBuyVisible(true)}
                  onSelectPrompt={sendPromptToVito}
                />
              </>
            )
          ) : activeSubTab === 'transactions' ? (
            <>
              <RecentTransactionsList
                transactions={transactions}
                isPrivacyHidden={isPrivacyHidden}
                maxItems={60}
                enableFilters
                sectionTitle="Seu extrato"
                actionLabel="Resumo visual"
                onViewAll={() => setSubScreenKey('ext')}
                onSelectTransaction={(tx) => setSelectedTx(tx)}
              />
              <FinanceAskChipsBar
                includeSimulator={hasConnectedData}
                onOpenCanIBuy={() => setCanIBuyVisible(true)}
                onSelectPrompt={sendPromptToVito}
              />
            </>
          ) : activeSubTab === 'accounts' ? (
            <FinanceAccountsTab
              totalBalance={summary.total_balance}
              summary={summary}
              wealthSummary={wealthSummary}
              accounts={accounts}
              connections={connections}
              bestCard={bestCard}
              isPrivacyHidden={isPrivacyHidden}
              onPressAddBank={() => setConnectModalVisible(true)}
              onPressAddWallet={() => setManualWalletVisible(true)}
              onOpenSubScreen={(key) => {
                hapticFeedback.light();
                setSubScreenKey(key);
              }}
              onSelectAccount={(acc) =>
                sendPromptToVito(
                  `Me mostre os detalhes e movimentações recentes da conta ${acc.name || acc.institution_name}.`
                )
              }
            />
          ) : (
            <>
              <FinanceGoalsCard
                summary={summary}
                isPrivacyHidden={isPrivacyHidden}
                onPress={() => setSubScreenKey('goal')}
              />
              <FinancePlanningActionsCard
                onOpenCanIBuy={() => setCanIBuyVisible(true)}
                onOpenSubscriptions={() => setSubScreenKey('sub')}
                onOpenNewLimit={() => setNewLimitVisible(true)}
              />
            </>
          )}
        </ScrollView>
      </Animated.View>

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
