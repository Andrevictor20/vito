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
import { chatPromptBus, tabNavigationBus } from '../../../services/dataSync';
import type { FinanceSubScreenKey, FinanceTransaction } from '../types/finance';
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
} from '../components/dashboard/FinancePromptChipsBar';
import { FinanceModalsHost } from '../components/FinanceModalsHost';
import { FinanceReviewQueueCard } from '../components/overview/FinanceReviewQueueCard';
import { FinanceUpcomingWeekCard } from '../components/overview/FinanceUpcomingWeekCard';
import { formatBRL } from '../utils/financeHelpers';
import { useFinanceScreenData } from '../hooks/useFinanceScreenData';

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

  const {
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
  } = useFinanceScreenData();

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

  const sendPromptToVito = useCallback((prompt: string) => {
    hapticFeedback.selection();
    chatPromptBus.notify(prompt);
  }, []);

  const togglePrivacy = useCallback(() => {
    hapticFeedback.selection();
    setIsPrivacyHidden((prev) => !prev);
  }, []);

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
