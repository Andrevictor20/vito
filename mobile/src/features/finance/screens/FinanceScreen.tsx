import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { api } from '../../../services/api';
import { chatPromptBus, dataSync } from '../../../services/dataSync';
import type {
  BestCardTodayResponse,
  FinanceAccount,
  FinanceConnection,
  FinanceSubScreenKey,
  FinanceTransaction,
  FinanceWealthSummary,
  FinancialSummary,
} from '../types/finance';
import { PluggyConnectModal } from './PluggyConnectModal';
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
import { FinanceAskSheet } from '../components/subscreens/FinanceAskSheet';
import { FinanceSubScreenModal } from '../components/subscreens/FinanceSubScreenModal';
import { TransactionDetailSheet } from '../components/sheets/TransactionDetailSheet';
import { TransactionSplitSheet } from '../components/sheets/TransactionSplitSheet';
import { LinkReimbursementSheet } from '../components/sheets/LinkReimbursementSheet';
import { ManualWalletFormSheet, QuickManualExpenseSheet } from '../components/sheets/ManualWalletSheets';
import { SpendingLimitFormSheet } from '../components/sheets/SpendingLimitFormSheet';
import { FinanceCalendarSyncSheet } from '../components/sheets/FinanceCalendarSyncSheet';
import { CanIBuySimulatorSheet } from '../components/sheets/CanIBuySimulatorSheet';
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
    subTabFade.value = 0;
    subTabFade.value = withTiming(1, {
      duration: 260,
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

      <View style={styles.switcherWrap}>
        <LiquidSegmentedControl
          options={FINANCE_SUBTABS}
          value={activeSubTab}
          onChange={(id) => setActiveSubTab(id as FinanceSubTab)}
          testID="finance-segmented"
        />
      </View>

      <Animated.View style={subTabContentStyle}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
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

      <FinanceAskSheet
        visible={askSheetVisible}
        onClose={() => setAskSheetVisible(false)}
        onSelectQuestion={sendPromptToVito}
      />

      {subScreenKey && (
        <FinanceSubScreenModal
          visible={Boolean(subScreenKey)}
          screenKey={subScreenKey}
          summary={summary}
          wealthSummary={wealthSummary}
          accounts={accounts}
          transactions={transactions}
          connections={connections}
          isPrivacyHidden={isPrivacyHidden}
          onClose={() => setSubScreenKey(null)}
          onAskVito={sendPromptToVito}
          onOpenPluggyModal={() => setConnectModalVisible(true)}
          onChangeSubScreen={(k) => setSubScreenKey(k)}
          onSelectTransaction={(tx) => {
            setSubScreenKey(null);
            setTimeout(() => setSelectedTx(tx), 60);
          }}
          onOpenManualWallet={() => {
            setSubScreenKey(null);
            setTimeout(() => setManualWalletVisible(true), 60);
          }}
          onOpenManualExpense={() => {
            setSubScreenKey(null);
            setTimeout(() => setManualExpenseVisible(true), 60);
          }}
          onOpenNewLimit={() => {
            setSubScreenKey(null);
            setTimeout(() => setNewLimitVisible(true), 60);
          }}
          onOpenCalendarSync={() => {
            setSubScreenKey(null);
            setTimeout(() => setCalendarSyncVisible(true), 60);
          }}
        />
      )}

      <TransactionDetailSheet
        visible={Boolean(selectedTx)}
        transaction={selectedTx}
        isPrivacyHidden={isPrivacyHidden}
        onClose={() => setSelectedTx(null)}
        onOpenSplit={(tx) => setSplitTx(tx)}
        onOpenReimbursement={(tx) => setReimbTx(tx)}
        onAskVito={sendPromptToVito}
      />
      <TransactionSplitSheet visible={Boolean(splitTx)} transaction={splitTx} onClose={() => setSplitTx(null)} />
      <LinkReimbursementSheet visible={Boolean(reimbTx)} transaction={reimbTx} onClose={() => setReimbTx(null)} />
      <ManualWalletFormSheet visible={manualWalletVisible} onClose={() => setManualWalletVisible(false)} />
      <QuickManualExpenseSheet visible={manualExpenseVisible} accounts={accounts} onClose={() => setManualExpenseVisible(false)} />
      <SpendingLimitFormSheet visible={newLimitVisible} onClose={() => setNewLimitVisible(false)} />
      <FinanceCalendarSyncSheet visible={calendarSyncVisible} onClose={() => setCalendarSyncVisible(false)} />
      <CanIBuySimulatorSheet visible={canIBuyVisible} isPrivacyHidden={isPrivacyHidden} onClose={() => setCanIBuyVisible(false)} />

      <PluggyConnectModal
        visible={connectModalVisible}
        onClose={() => setConnectModalVisible(false)}
        onConnectionSuccess={() => void loadAllFinanceData()}
        onOpenCustomLimits={() => {
          setConnectModalVisible(false);
          setSubScreenKey('goal');
        }}
      />
    </View>
  );
};
