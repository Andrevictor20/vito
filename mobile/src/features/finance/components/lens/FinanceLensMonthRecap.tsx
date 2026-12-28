import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { VitoMascot } from '../../../../components/common/VitoMascot';
import { useTheme } from '../../../../context/ThemeContext';
import { CountUpText } from '../../../../theme/vitoMotion';
import { tabularNumbers } from '../../../../theme/tokens';
import type { FinancialSummary } from '../../types/finance';
import { resolveCategoryVisual } from '../shared/FinanceSemanticIcons';
import { formatBRL, getCategoryAmount } from '../../utils/financeHelpers';

interface MonthRecapProps {
  summary: FinancialSummary;
  isPrivacyHidden: boolean;
  onOpenDetail?: () => void;
}

export const FinanceLensMonthRecap: React.FC<MonthRecapProps> = ({
  summary,
  isPrivacyHidden,
  onOpenDetail,
}) => {
  const { colors, isDark } = useTheme();
  const monthIncome = summary.month_income ?? 0;
  const monthExpenses = summary.month_expenses ?? summary.monthly_spend_actual ?? 0;
  const leftover = monthIncome - monthExpenses;
  const day = new Date().getDate();
  const spentRatio = monthIncome > 0 ? Math.min(1, Math.max(0, monthExpenses / monthIncome)) : 0;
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
        <Text style={[styles.recapTitle, { color: colors.ink }]}>Recap do mês</Text>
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
    </View>
  );
};


const styles = StyleSheet.create({
  recap: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16, gap: 10 },
  recapHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  recapTitle: { fontSize: 18, fontWeight: '700', letterSpacing: -0.2 },
  recapLink: { fontSize: 13, fontWeight: '600' },
  recapLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  recapText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  recapStrong: { fontWeight: '700' },
  ioRow: { flexDirection: 'row', gap: 18, marginTop: 4 },
  ioCol: { flex: 1 },
  ioLabel: { fontSize: 13, fontWeight: '500' },
  ioValue: { fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.5, marginTop: 2 },
  ratioBar: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    gap: 2,
    marginTop: 6,
  },
});
