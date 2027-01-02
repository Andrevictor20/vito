import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { VitoMascot } from '../../../../components/common/VitoMascot';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { hapticFeedback } from '../../../../theme/motion';
import { CountUpText } from '../../../../theme/vitoMotion';
import { tabularNumbers } from '../../../../theme/tokens';
import type { FinanceAccount, FinanceTransaction, FinancialSummary } from '../../types/finance';
import { resolveCategoryVisual } from '../shared/FinanceSemanticIcons';
import { formatBRL } from '../../utils/financeHelpers';
import {
  computeMonthRecapStats,
  shiftYearMonth,
  type YearMonthRef,
} from '../../utils/financeInsightsEngine';
import {
  MONTHS_SHORT_PT,
  fmtMoneyInt,
  fmtMoneyNum,
} from '../../utils/financeProtoFormat';

interface MonthRecapProps {
  summary: FinancialSummary;
  accounts?: FinanceAccount[];
  transactions?: FinanceTransaction[];
  isPrivacyHidden: boolean;
  selectedMonth?: YearMonthRef;
  onChangeMonth?: (next: YearMonthRef) => void;
  onOpenDetail?: () => void;
  onSyncHistory?: () => void;
  isSyncingHistory?: boolean;
}

export const FinanceLensMonthRecap: React.FC<MonthRecapProps> = ({
  summary,
  accounts = [],
  transactions = [],
  isPrivacyHidden,
  selectedMonth,
  onChangeMonth,
  onOpenDetail,
  onSyncHistory,
  isSyncingHistory = false,
}) => {
  const { colors, isDark } = useTheme();
  const now = new Date();
  const activeYM: YearMonthRef = selectedMonth ?? { year: now.getFullYear(), month: now.getMonth() };
  const curYMIdx = now.getFullYear() * 12 + now.getMonth();
  const activeYMIdx = activeYM.year * 12 + activeYM.month;
  const canGoNext = activeYMIdx < curYMIdx;
  const canGoPrev = curYMIdx - activeYMIdx < 12;

  const stats = useMemo(
    () => computeMonthRecapStats(transactions, summary, activeYM.year, activeYM.month, now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, summary, activeYM.year, activeYM.month],
  );

  const {
    isCurrentMonth,
    monthName: currentMonthName,
    prevMonthName,
    daysInMonth,
    monthIncome,
    monthExpenses,
    leftover,
    deltaLeftover,
    pacePct,
    biggestExpense,
    topCategories,
    txCount,
  } = stats;
  const day = isCurrentMonth ? now.getDate() : daysInMonth;
  const spentRatio = monthIncome > 0 ? Math.min(1, Math.max(0, monthExpenses / monthIncome)) : 0;

  const primaryCard = useMemo(
    () => accounts.find((a) => a.account_type === 'CREDIT' && Math.abs(a.balance || 0) > 0)
      || accounts.find((a) => a.account_type === 'CREDIT'),
    [accounts],
  );
  const cardBill = primaryCard ? Math.abs(primaryCard.balance || 0) : (summary.open_credit_card_bills || 0);
  const segments = useMemo(
    () =>
      topCategories.map((cat, idx) => ({
        key: `${cat.category}_${idx}`,
        amount: Math.max(1, cat.amount),
        color: resolveCategoryVisual(cat.category, isDark, idx).color,
      })),
    [topCategories, isDark],
  );
  const leftoverText = isPrivacyHidden ? 'R$ ••••' : formatBRL(Math.abs(leftover), 0);
  const incomeText = isPrivacyHidden ? 'R$ ••••' : formatBRL(monthIncome, 0);
  const pillLabel =
    activeYM.year === now.getFullYear()
      ? MONTHS_SHORT_PT[activeYM.month]
      : `${MONTHS_SHORT_PT[activeYM.month]}/${String(activeYM.year).slice(-2)}`;

  const handleStep = (delta: number) => {
    if (!onChangeMonth) return;
    hapticFeedback.selection();
    onChangeMonth(shiftYearMonth(activeYM, delta));
  };

  return (
    <View style={[styles.recap, { borderTopColor: colors.hairline }]}>
      <View style={styles.recapHead}>
        <Text style={[styles.recapTitle, { color: colors.ink }]}>{`Recap de ${currentMonthName}`}</Text>
        <View style={styles.recapHeadRight}>
          {onChangeMonth ? (
            <View style={[styles.monthSwitcher, { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline }]}>
              <Pressable
                onPress={() => handleStep(-1)}
                disabled={!canGoPrev}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Mês anterior"
                style={({ pressed }) => [styles.monthBtn, { opacity: !canGoPrev ? 0.3 : pressed ? 0.6 : 1 }]}
              >
                <ProtoUiIcon name="chevron-left" size={16} color={colors.ink} />
              </Pressable>
              <Text style={[styles.monthPillText, { color: colors.ink }]}>{pillLabel}</Text>
              <Pressable
                onPress={() => handleStep(1)}
                disabled={!canGoNext}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Próximo mês"
                style={({ pressed }) => [styles.monthBtn, { opacity: !canGoNext ? 0.3 : pressed ? 0.6 : 1 }]}
              >
                <ProtoUiIcon name="chevron-right" size={16} color={colors.ink} />
              </Pressable>
            </View>
          ) : null}
          {onOpenDetail ? (
            <TouchableOpacity onPress={onOpenDetail} accessibilityRole="button" hitSlop={8}>
              <Text style={[styles.recapLink, { color: colors.muted }]}>Ver tudo ›</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
      <View style={styles.recapLine}>
        <VitoMascot size={34} state="idle" animated />
        <Text style={[styles.recapText, { color: colors.muted }]}>
          {!isCurrentMonth && txCount === 0 ? (
            `Sem lançamentos registrados em ${currentMonthName}.`
          ) : (
            <>
              {isCurrentMonth ? `Até hoje, dia ${day}: ` : `Em ${currentMonthName}: `}
              {leftover >= 0 ? 'sobraram' : 'faltaram'}{' '}
              <Text style={[styles.recapStrong, { color: colors.ink }]}>{leftoverText}</Text> dos{' '}
              <Text style={[styles.recapStrong, { color: colors.ink }]}>{incomeText}</Text> que entraram.
            </>
          )}
        </Text>
      </View>
      {!isCurrentMonth && (onChangeMonth || (txCount === 0 && onSyncHistory)) ? (
        <View style={styles.recapActionsRow}>
          {onChangeMonth ? (
            <Pressable
              onPress={() => {
                hapticFeedback.selection();
                onChangeMonth({ year: now.getFullYear(), month: now.getMonth() });
              }}
              accessibilityRole="button"
              style={styles.backCurrentWrap}
            >
              <Text style={[styles.backCurrentText, { color: colors.acc }]}>Voltar para o mês atual</Text>
            </Pressable>
          ) : null}
          {txCount === 0 && onSyncHistory ? (
            <Pressable
              onPress={() => {
                hapticFeedback.light();
                onSyncHistory();
              }}
              disabled={isSyncingHistory}
              accessibilityRole="button"
              style={[
                styles.syncHistoryPill,
                { borderColor: colors.hairline, backgroundColor: colors.surfaceContainer, opacity: isSyncingHistory ? 0.65 : 1 },
              ]}
            >
              <ProtoUiIcon name="refresh" size={14} color={colors.ink} />
              <Text style={[styles.syncHistoryText, { color: colors.ink }]}>
                {isSyncingHistory ? 'Buscando histórico...' : 'Puxar histórico dos bancos'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={styles.ioRow}>
        <View style={styles.ioCol}>
          <Text style={[styles.ioLabel, { color: colors.muted }]}>Entradas</Text>
          <CountUpText
            value={monthIncome}
            decimals={0}
            prefix="R$ "
            privacyHidden={isPrivacyHidden}
            style={[styles.ioValue, tabularNumbers, { color: colors.acc }]}
          />
        </View>
        <View style={styles.ioCol}>
          <Text style={[styles.ioLabel, { color: colors.muted }]}>Saídas</Text>
          <CountUpText
            value={monthExpenses}
            decimals={0}
            prefix="R$ "
            delayMs={160}
            privacyHidden={isPrivacyHidden}
            style={[styles.ioValue, tabularNumbers, { color: colors.ink }]}
          />
        </View>
      </View>
      <View
        style={[styles.ratioBar, { backgroundColor: colors.btn }]}
        accessibilityRole="image"
        accessibilityLabel={
          isPrivacyHidden
            ? 'Proporção de gastos do mês, valores ocultos'
            : `Saídas de ${formatBRL(monthExpenses, 0)} sobre entradas de ${formatBRL(monthIncome, 0)}`
        }
      >
        {segments.length > 0 ? (
          segments.map((seg) => (
            <View key={seg.key} style={{ flex: seg.amount, backgroundColor: seg.color }} />
          ))
        ) : monthExpenses > 0 ? (
          <View style={{ width: `${Math.max(4, Math.round(spentRatio * 100))}%`, backgroundColor: colors.ink }} />
        ) : null}
      </View>

      <View style={styles.statsGrid}>
        <View style={styles.statCell}>
          <Text style={[styles.statLabel, { color: colors.muted }]}>Sobra no mês</Text>
          <Text style={[styles.statValue, tabularNumbers, { color: colors.ink }]}>
            {fmtMoneyInt(leftover, isPrivacyHidden)}
            {deltaLeftover !== null && !isPrivacyHidden ? (
              <Text style={[styles.delta, { color: deltaLeftover >= 0 ? colors.acc : colors.red }]}>
                {` ${deltaLeftover >= 0 ? '+' : '−'}${fmtMoneyInt(Math.abs(deltaLeftover))} vs ${prevMonthName}`}
              </Text>
            ) : null}
          </Text>
        </View>
        <View style={styles.statCell}>
          <Text style={[styles.statLabel, { color: colors.muted }]}>Ritmo de gastos</Text>
          {pacePct !== null && !isPrivacyHidden ? (
            <Text style={[styles.statValue, { color: colors.ink }]}>
              {'Saídas '}
              <Text style={[styles.delta, { color: pacePct <= 0 ? colors.acc : colors.red }]}>
                {`${Math.abs(pacePct)}% ${pacePct <= 0 ? 'menores' : 'maiores'}`}
              </Text>
              {` que ${prevMonthName}`}
            </Text>
          ) : (
            <Text style={[styles.statValue, tabularNumbers, { color: colors.ink }]}>
              {isPrivacyHidden
                ? '••••'
                : `${fmtMoneyInt(Math.round(monthExpenses / Math.max(1, day)))}/dia no mês`}
            </Text>
          )}
        </View>
        <View style={styles.statCell}>
          <Text style={[styles.statLabel, { color: colors.muted }]}>Maior gasto</Text>
          <Text style={[styles.statValue, tabularNumbers, { color: colors.ink }]} numberOfLines={2}>
            {biggestExpense
              ? `${biggestExpense.name} · ${isPrivacyHidden ? '••••' : fmtMoneyNum(biggestExpense.amount)}`
              : 'Sem gastos registrados'}
          </Text>
        </View>
        <View style={styles.statCell}>
          <Text style={[styles.statLabel, { color: colors.muted }]}>Fatura do cartão</Text>
          <Text style={[styles.statValue, tabularNumbers, { color: colors.ink }]} numberOfLines={2}>
            {cardBill > 0
              ? `${fmtMoneyInt(cardBill, isPrivacyHidden)}${primaryCard?.closing_day ? ` · fecha dia ${primaryCard.closing_day}` : ''}`
              : 'Sem fatura aberta'}
          </Text>
        </View>
      </View>
    </View>
  );
};


const styles = StyleSheet.create({
  recap: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 24, gap: 14 },
  recapHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  recapHeadRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  monthSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 3,
    height: 30,
    gap: 2,
  },
  monthBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthPillText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    fontWeight: '600',
    minWidth: 34,
    textAlign: 'center',
    textTransform: 'capitalize',
  },
  recapActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: -4,
  },
  backCurrentWrap: {
    alignSelf: 'center',
  },
  backCurrentText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
    fontWeight: '600',
  },
  syncHistoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 34,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  syncHistoryText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
    fontWeight: '600',
  },
  recapTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 18, fontWeight: '600', letterSpacing: -0.2 },
  recapLink: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  recapLine: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 2 },
  recapText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, fontWeight: '500' },
  recapStrong: { fontWeight: '700' },
  ioRow: { flexDirection: 'row', gap: 18, marginTop: 6 },
  ioCol: { flex: 1, gap: 2 },
  ioLabel: { fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
  ioValue: { fontFamily: 'Inter_700Bold', fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.4, marginTop: 2 },
  ratioBar: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    gap: 2,
    marginTop: 6,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 18,
    columnGap: 20,
    marginTop: 10,
  },
  statCell: { width: '47%' },
  statLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500', lineHeight: 17 },
  statValue: { fontFamily: 'Inter_600SemiBold', fontSize: 15.5, fontWeight: '600', lineHeight: 21, marginTop: 2 },
  delta: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
});
