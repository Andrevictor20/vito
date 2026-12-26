import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { Header, HeaderRoundButton } from '../../../components/common/Header';
import { VitoGlassSurface } from '../../../components/glass';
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
import { FinanceGroupedFlowChart } from '../components/dashboard/FinanceFlowChart';
import { MerchantBrandIcon } from '../components/shared/MerchantBrandIcon';
import {
  createRecurringBill,
  fetchRecurringBills,
  updateRecurringBillStatus,
  type RecurringBillItem,
} from '../../../services/recurringBillsApi';
import { EMPTY_FINANCIAL_SUMMARY, formatBRL, normalizeSummary } from '../utils/financeHelpers';
import { cleanMerchantName, formatCardDisplayName, translateCategoryPtBr } from '../utils/transactionHygiene';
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
  const mask = (v: number) => (isPrivacyHidden ? 'R$ ••••,••' : formatBRL(v));
  const dailyPace = Math.max(0, Math.round((summary.month_expenses || 0) / Math.max(1, new Date().getDate())));
  const flowRatio = Math.min(
    1,
    Math.max(0, (summary.month_expenses || 0) / Math.max(1, summary.month_income || bankTotal || 1))
  );
  const paceColor = flowRatio >= 0.9 ? colors.red : flowRatio >= 0.7 ? colors.orange : colors.acc;
  const flowLabels = useMemo(() => {
    const mons = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const cur = new Date().getMonth();
    return [mons[(cur + 10) % 12], mons[(cur + 11) % 12], mons[cur]];
  }, []);
  const flowIncomeSeries = useMemo(() => {
    const inc = Math.max(0, summary.month_income || 0);
    return [Math.round(inc * 0.92), Math.round(inc * 0.96), inc];
  }, [summary.month_income]);
  const flowExpenseSeries = useMemo(() => {
    const exp = Math.max(0, summary.month_expenses || 0);
    return [Math.round(exp * 0.88), Math.round(exp * 1.05), exp];
  }, [summary.month_expenses]);

  const attentionItems = useMemo(() => {
    const list: Array<{ id: string; title: string; cta: string; onPress: () => void }> = [];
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

  const upcomingItems = useMemo(() => {
    const cards = accounts
      .filter((a) => a.account_type === 'CREDIT' && Math.abs(a.balance) > 0 && a.due_day)
      .map((a) => ({
        id: `card_${a.id}`,
        title: formatCardDisplayName(a),
        meta: `dia ${a.due_day}`,
        amount: Math.abs(a.balance),
        icon: 'credit-card' as const,
      }));
    const subs = summary.subscriptions.slice(0, 3).map((s, idx) => ({
      id: `sub_${idx}_${s.merchant_name || 'sub'}`,
      title: s.merchant_name || 'Assinatura',
      meta: 'mensal',
      amount: s.amount || 0,
      icon: 'autorenew' as const,
    }));
    return [...cards, ...subs].slice(0, 4);
  }, [accounts, summary.subscriptions]);

  const latestFive = useMemo(() => transactions.slice(0, 5), [transactions]);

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
          <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.card}>
            <ActivityIndicator size="small" color={colors.ink} />
            <Text style={[styles.subText, { color: colors.muted, marginTop: 8 }]}>Carregando finanças...</Text>
          </VitoGlassSurface>
        ) : !hasConnectedData ? (
          <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.card}>
            <Text style={[styles.cardTitle, { color: colors.ink }]}>Conecte seus bancos</Text>
            <Text style={[styles.subText, { color: colors.muted, marginTop: 4 }]}>
              Sincronize via Pluggy BYOK para acompanhar saldo livre, faturas e alertas em tempo real.
            </Text>
            <TouchableOpacity
              style={[styles.connectBtn, { backgroundColor: colors.ink }]}
              onPress={() => setConnectModalVisible(true)}
            >
              <Text style={[styles.connectBtnText, { color: colors.bg }]}>Conectar banco</Text>
            </TouchableOpacity>
          </VitoGlassSurface>
        ) : (
          <>
            <View style={styles.pulseBlock}>
              <Text style={[styles.pulseLabel, { color: colors.muted }]}>Saldo livre estimado</Text>
              <Text style={[styles.pulseValue, { color: colors.ink }]}>{mask(freeBalance)}</Text>
              <Text style={[styles.pulseComp, { color: colors.muted }]}>
                {isPrivacyHidden
                  ? 'Valores ocultos'
                  : `Em conta ${formatBRL(bankTotal)} - Faturas ${formatBRL(billsTotal)}`}
              </Text>
              <View style={[styles.pacePill, { backgroundColor: colors.btn, borderColor: colors.line }]}>
                <View style={[styles.paceDot, { backgroundColor: paceColor }]} />
                <Text style={[styles.paceText, { color: colors.ink }]}>
                  {isPrivacyHidden ? 'Ritmo diário protegido' : `Ritmo de ${formatBRL(dailyPace)}/dia`}
                </Text>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: colors.btn }]}>
                <View style={[styles.progressFill, { width: `${Math.max(6, Math.round(flowRatio * 100))}%`, backgroundColor: paceColor }]} />
              </View>
            </View>

            <FinanceMonthAndCards
              summary={summary}
              accounts={accounts}
              isPrivacyHidden={isPrivacyHidden}
              onOpenSubScreen={(k) => setSubScreenKey(k)}
              onPressSafeToSpend={() => setCanIBuyVisible(true)}
            />

            {(summary.month_income || 0) > 0 || (summary.month_expenses || 0) > 0 ? (
              <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.card}>
                <Text style={[styles.cardTitle, { color: colors.ink, marginBottom: 8 }]}>Entradas e saídas</Text>
                <FinanceGroupedFlowChart
                  income={flowIncomeSeries}
                  expenses={flowExpenseSeries}
                  labels={flowLabels}
                  isPrivacyHidden={isPrivacyHidden}
                />
              </VitoGlassSurface>
            ) : null}

            <RecurringBillsHubCard
              items={recurringItems}
              monthlyTotalCents={recurringTotalCents}
              isPrivacyHidden={isPrivacyHidden}
              onAddPress={() => setAddRecurringVisible(true)}
              onConfirm={(id) => {
                void updateRecurringBillStatus(id, 'active').then(() => loadAllFinanceData());
              }}
              onDismiss={(id) => {
                void updateRecurringBillStatus(id, 'dismissed').then(() => loadAllFinanceData());
              }}
            />

            {attentionItems.length > 0 && (
              <View style={styles.sectionGap}>
                {attentionItems.map((item) => (
                  <VitoGlassSurface key={item.id} variant="card" borderRadius={v5Radii.card} style={styles.attentionRow}>
                    <ProtoUiIcon name="warning-amber" size={20} color={colors.orange} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.attentionLabel, { color: colors.ink }]}>Atenção agora</Text>
                      <Text style={[styles.attentionTitle, { color: colors.muted }]} numberOfLines={2}>
                        {item.title}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.ctaChip, { borderColor: colors.line, backgroundColor: colors.btn }]}
                      onPress={item.onPress}
                    >
                      <Text style={[styles.ctaChipText, { color: colors.ink }]}>{item.cta}</Text>
                    </TouchableOpacity>
                  </VitoGlassSurface>
                ))}
              </View>
            )}

            {upcomingItems.length > 0 && (
              <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.card}>
                <Text style={[styles.cardTitle, { color: colors.ink, marginBottom: 8 }]}>Próximos vencimentos</Text>
                {upcomingItems.map((it) => (
                  <View key={it.id} style={[styles.listRow, { borderTopColor: colors.line }]}>
                    <ProtoUiIcon name={it.icon} size={18} color={colors.muted} />
                    <Text style={[styles.listTitle, { color: colors.ink }]} numberOfLines={1}>
                      {it.title} · <Text style={{ color: colors.muted, fontWeight: '400' }}>{it.meta}</Text>
                    </Text>
                    <Text style={[styles.listAmount, { color: colors.ink }]}>{mask(it.amount)}</Text>
                  </View>
                ))}
              </VitoGlassSurface>
            )}

            <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.cardTitle, { color: colors.ink }]}>Últimos lançamentos</Text>
                <TouchableOpacity onPress={() => setSubScreenKey('ext')}>
                  <Text style={[styles.linkText, { color: colors.muted }]}>Ver extrato ›</Text>
                </TouchableOpacity>
              </View>
              {latestFive.map((tx) => {
                const merchant = cleanMerchantName(tx.clean_merchant_name || tx.description);
                const cat = translateCategoryPtBr(tx.category);
                const isDebit = tx.transaction_type === 'DEBIT' || tx.amount < 0;
                return (
                  <TouchableOpacity
                    key={tx.id}
                    style={[styles.listRow, { borderTopColor: colors.line }]}
                    onPress={() => setSelectedTx(tx)}
                  >
                    <MerchantBrandIcon name={merchant} category={cat} size={34} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.listTitle, { color: colors.ink }]} numberOfLines={1}>
                        {merchant} · <Text style={{ color: colors.muted, fontWeight: '400' }}>{cat}</Text>
                      </Text>
                    </View>
                    <Text style={[styles.listAmount, { color: isDebit ? colors.ink : colors.acc }]}>
                      {isPrivacyHidden ? '••••' : `${isDebit ? '-' : '+'}${formatBRL(Math.abs(tx.amount))}`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {latestFive.length === 0 && (
                <Text style={[styles.subText, { color: colors.muted, paddingVertical: 8 }]}>
                  Nenhum lançamento recente.
                </Text>
              )}
            </VitoGlassSurface>

            <View style={styles.chipsRow}>
              <TouchableOpacity
                style={[styles.quickChip, { backgroundColor: colors.surf, borderColor: colors.line }]}
                onPress={() => setCanIBuyVisible(true)}
              >
                <Text style={[styles.quickChipText, { color: colors.ink }]}>Posso comprar?</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.quickChip, { backgroundColor: colors.surf, borderColor: colors.line }]}
                onPress={() => sendPromptToVito('@financas Faça o resumo do meu mês')}
              >
                <Text style={[styles.quickChipText, { color: colors.ink }]}>Resumo do mês</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.quickChip, { backgroundColor: colors.surf, borderColor: colors.line }]}
                onPress={() => setBanksSheetVisible(true)}
              >
                <Text style={[styles.quickChipText, { color: colors.ink }]}>Cartões</Text>
              </TouchableOpacity>
            </View>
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
  pulseBlock: { paddingHorizontal: 4, paddingVertical: 6, gap: 4 },
  pulseLabel: { fontSize: 13, fontWeight: '500' },
  pulseValue: { fontSize: 38, fontWeight: '700', letterSpacing: -1 },
  pulseComp: { fontSize: 13 },
  pacePill: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  paceDot: { width: 7, height: 7, borderRadius: 4 },
  paceText: { fontSize: 12, fontWeight: '600' },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 8,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  sectionGap: { gap: 10 },
  attentionRow: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  attentionLabel: { fontSize: 13, fontWeight: '700' },
  attentionTitle: { fontSize: 12, marginTop: 2 },
  ctaChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  ctaChipText: { fontSize: 12, fontWeight: '600' },
  card: { padding: 14 },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  linkText: { fontSize: 12, fontWeight: '600' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  txDot: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  listTitle: { flex: 1, fontSize: 14, fontWeight: '600' },
  listAmount: { fontSize: 14, fontWeight: '600' },
  subText: { fontSize: 13, lineHeight: 18 },
  connectBtn: {
    marginTop: 12,
    height: 44,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectBtnText: { fontSize: 14, fontWeight: '600' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2 },
  quickChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  quickChipText: { fontSize: 13, fontWeight: '600' },
});
