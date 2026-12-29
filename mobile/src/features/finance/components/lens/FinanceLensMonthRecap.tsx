import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { VitoMascot } from '../../../../components/common/VitoMascot';
import { useTheme } from '../../../../context/ThemeContext';
import { CountUpText } from '../../../../theme/vitoMotion';
import { tabularNumbers } from '../../../../theme/tokens';
import type { FinanceAccount, FinanceTransaction, FinancialSummary } from '../../types/finance';
import { resolveCategoryVisual } from '../shared/FinanceSemanticIcons';
import { formatBRL, getCategoryAmount } from '../../utils/financeHelpers';
import { cleanMerchantName } from '../../utils/transactionHygiene';
import {
  MONTHS_FULL_PT,
  fmtMoneyInt,
  fmtMoneyNum,
  parseTxDate,
} from '../../utils/financeProtoFormat';

interface MonthRecapProps {
  summary: FinancialSummary;
  accounts?: FinanceAccount[];
  transactions?: FinanceTransaction[];
  isPrivacyHidden: boolean;
  onOpenDetail?: () => void;
}

export const FinanceLensMonthRecap: React.FC<MonthRecapProps> = ({
  summary,
  accounts = [],
  transactions = [],
  isPrivacyHidden,
  onOpenDetail,
}) => {
  const { colors, isDark } = useTheme();
  const now = new Date();
  const currentMonthName = MONTHS_FULL_PT[now.getMonth()].toLowerCase();
  const prevMonthIdx = (now.getMonth() + 11) % 12;
  const prevMonthName = MONTHS_FULL_PT[prevMonthIdx].toLowerCase();
  const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const prevPrefix = `${prevYear}-${String(prevMonthIdx + 1).padStart(2, '0')}`;
  const curPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const monthIncome = summary.month_income ?? 0;
  const monthExpenses = summary.month_expenses ?? summary.monthly_spend_actual ?? 0;
  const leftover = monthIncome - monthExpenses;
  const day = now.getDate();
  const spentRatio = monthIncome > 0 ? Math.min(1, Math.max(0, monthExpenses / monthIncome)) : 0;

  const { prevExpenses, prevLeftover, biggestExpense } = useMemo(() => {
    let pIn = 0;
    let pOut = 0;
    let biggest: { name: string; amount: number } | null = null;
    for (const tx of transactions) {
      if (tx.exclude_from_totals || tx.is_internal_transfer) continue;
      const d = parseTxDate(tx);
      if (!d) continue;
      const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const isDebit = tx.transaction_type === 'DEBIT' || tx.amount < 0;
      const absAmt = Math.abs(Number(tx.amount) || 0);
      if (prefix === prevPrefix) {
        if (isDebit) pOut += absAmt;
        else pIn += absAmt;
      } else if (prefix === curPrefix && isDebit) {
        if (!biggest || absAmt > biggest.amount) {
          biggest = { name: cleanMerchantName(tx.clean_merchant_name || tx.description), amount: absAmt };
        }
      }
    }
    return { prevExpenses: pOut, prevLeftover: pIn - pOut, biggestExpense: biggest };
  }, [transactions, prevPrefix, curPrefix]);

  const primaryCard = useMemo(
    () => accounts.find((a) => a.account_type === 'CREDIT' && Math.abs(a.balance || 0) > 0)
      || accounts.find((a) => a.account_type === 'CREDIT'),
    [accounts],
  );
  const cardBill = primaryCard ? Math.abs(primaryCard.balance || 0) : (summary.open_credit_card_bills || 0);
  const deltaLeftover = prevExpenses > 0 ? leftover - prevLeftover : null;
  const pacePct = prevExpenses > 0 ? Math.round(((monthExpenses - prevExpenses) / prevExpenses) * 100) : null;
  const segments = useMemo(
    () =>
      summary.category_spending.slice(0, 5).map((cat, idx) => ({
        key: `${cat.category}_${idx}`,
        amount: Math.max(1, getCategoryAmount(cat)),
        color: resolveCategoryVisual(cat.category, isDark, idx).color,
      })),
    [summary.category_spending, isDark],
  );
  const leftoverText = isPrivacyHidden ? 'R$ ••••' : formatBRL(Math.abs(leftover), 0);
  const incomeText = isPrivacyHidden ? 'R$ ••••' : formatBRL(monthIncome, 0);

  return (
    <View style={[styles.recap, { borderTopColor: colors.hairline }]}>
      <View style={styles.recapHead}>
        <Text style={[styles.recapTitle, { color: colors.ink }]}>{`Recap de ${currentMonthName}`}</Text>
        {onOpenDetail ? (
          <TouchableOpacity onPress={onOpenDetail} accessibilityRole="button" hitSlop={8}>
            <Text style={[styles.recapLink, { color: colors.muted }]}>Ver tudo ›</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={styles.recapLine}>
        <VitoMascot size={34} state="idle" animated />
        <Text style={[styles.recapText, { color: colors.muted }]}>
          Até hoje, dia {day}: {leftover >= 0 ? 'sobraram' : 'faltaram'}{' '}
          <Text style={[styles.recapStrong, { color: colors.ink }]}>{leftoverText}</Text> dos{' '}
          <Text style={[styles.recapStrong, { color: colors.ink }]}>{incomeText}</Text> que entraram.
        </Text>
      </View>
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
    gap: 12,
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
