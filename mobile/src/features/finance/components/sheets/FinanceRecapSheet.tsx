import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VitoMascot } from '../../../../components/common/VitoMascot';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tabularNumbers } from '../../../../theme/tokens';
import type { FinanceTransaction, FinancialSummary } from '../../types/finance';
import { resolveCategoryVisual } from '../shared/FinanceSemanticIcons';
import { translateCategoryPtBr } from '../../utils/transactionHygiene';
import {
  computeMonthRecapStats,
  shiftYearMonth,
  type YearMonthRef,
} from '../../utils/financeInsightsEngine';
import {
  MONTHS_FULL_PT,
  fmtMoneyInt,
  fmtMoneyNum,
  parseTxDate,
} from '../../utils/financeProtoFormat';
import { FinanceOriginNote } from '../lens/FinanceProtoPrimitives';

const DAY_NAMES_FULL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export interface FinanceRecapSheetProps {
  visible: boolean;
  selectedMonth?: YearMonthRef;
  summary: FinancialSummary;
  transactions: FinanceTransaction[];
  isPrivacyHidden: boolean;
  onClose: () => void;
  onViewStatement: () => void;
  onViewGoals: () => void;
}

export const FinanceRecapSheet: React.FC<FinanceRecapSheetProps> = ({
  visible,
  selectedMonth,
  summary,
  transactions,
  isPrivacyHidden,
  onClose,
  onViewStatement,
  onViewGoals,
}) => {
  const { colors, isDark } = useTheme();
  const now = new Date();
  const activeYM: YearMonthRef = selectedMonth ?? { year: now.getFullYear(), month: now.getMonth() };
  const prevYM = shiftYearMonth(activeYM, -1);
  const monthIdx = activeYM.month;
  const monthName = MONTHS_FULL_PT[monthIdx];
  const prevMonthName = MONTHS_FULL_PT[prevYM.month];
  const curPrefix = `${activeYM.year}-${String(monthIdx + 1).padStart(2, '0')}`;
  const isCurrentMonth = activeYM.year === now.getFullYear() && activeYM.month === now.getMonth();

  const stats = useMemo(
    () => computeMonthRecapStats(transactions, summary, activeYM.year, activeYM.month, now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, summary, activeYM.year, activeYM.month],
  );
  const { monthIncome, monthExpenses, leftover: curLeftover, prevExpenses, prevLeftover } = stats;

  const { categories, priceyWeekday } = useMemo(() => {
    const catTotals = new Map<string, number>();
    const dowTotals = new Array<number>(7).fill(0);

    for (const tx of transactions) {
      if (tx.exclude_from_totals || tx.is_internal_transfer) continue;
      const d = parseTxDate(tx);
      if (!d) continue;
      const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const isDebit = tx.transaction_type === 'DEBIT' || tx.amount < 0;
      const amt = Math.abs(Number(tx.amount) || 0);
      if (prefix === curPrefix && isDebit) {
        const cat = translateCategoryPtBr(tx.category) || 'Outros';
        catTotals.set(cat, (catTotals.get(cat) || 0) + amt);
        dowTotals[d.getDay()] += amt;
      }
    }

    if (isCurrentMonth && catTotals.size === 0 && summary.category_spending.length > 0) {
      for (const cs of summary.category_spending) {
        const amt = Math.abs(cs.total_amount || cs.amount || 0);
        if (amt > 0) catTotals.set(translateCategoryPtBr(cs.category), amt);
      }
    }

    let maxDowIdx = 0;
    for (let i = 1; i < 7; i += 1) {
      if (dowTotals[i] > dowTotals[maxDowIdx]) maxDowIdx = i;
    }

    const sortedCats = Array.from(catTotals.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);

    return {
      categories: sortedCats,
      priceyWeekday: dowTotals[maxDowIdx] > 0 ? { label: DAY_NAMES_FULL[maxDowIdx], amount: dowTotals[maxDowIdx] } : null,
    };
  }, [transactions, summary.category_spending, curPrefix, isCurrentMonth]);

  const subsMonthly = useMemo(
    () => (summary.subscriptions || []).reduce((sum, s) => sum + (s.amount || 0), 0),
    [summary.subscriptions],
  );

  const compareMax = Math.max(1, monthExpenses, prevExpenses);
  const curBarPct = Math.round((monthExpenses / compareMax) * 100);
  const prevBarPct = prevExpenses > 0 ? Math.round((prevExpenses / compareMax) * 100) : 0;
  const pacePct = prevExpenses > 0 ? Math.round(((monthExpenses - prevExpenses) / prevExpenses) * 100) : null;
  const deltaLeftover = prevExpenses > 0 ? curLeftover - prevLeftover : null;

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={`Recap de ${monthName.toLowerCase()}`}
      subtitle={isCurrentMonth ? `Até hoje, ${now.getDate()} de ${monthName.toLowerCase()}` : `Resumo completo de ${monthName.toLowerCase()} de ${activeYM.year}`}
    >
      <View style={styles.container}>
        <View style={styles.recapLine}>
          <VitoMascot size={34} state="idle" animated />
          <Text style={[styles.recapText, { color: colors.muted }]}>
            {isCurrentMonth ? `${monthName} até o dia ${now.getDate()}: ` : `Em ${monthName.toLowerCase()}: `}
            {curLeftover >= 0 ? 'você guardou ' : 'faltaram '}
            <Text style={[styles.strong, { color: colors.ink }]}>
              {fmtMoneyInt(Math.abs(curLeftover), isPrivacyHidden)}
            </Text>
            {pacePct !== null
              ? ` e gastou ${Math.abs(pacePct)}% ${pacePct <= 0 ? 'menos' : 'mais'} que em ${prevMonthName.toLowerCase()}.`
              : ' até agora.'}
          </Text>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.muted }]}>
          {`Saídas: ${monthName.toLowerCase()} × ${prevMonthName.toLowerCase()}`}
        </Text>
        <View style={styles.compareBars}>
          <View style={styles.compareRow}>
            <Text style={[styles.compareLabel, { color: colors.ink }]} numberOfLines={1}>{monthName}</Text>
            <View style={[styles.cbTrack, { backgroundColor: colors.surfaceContainerHighest }]}>
              <View style={[styles.cbFill, { width: `${Math.max(4, curBarPct)}%`, backgroundColor: colors.ink }]} />
            </View>
            <Text style={[styles.compareVal, tabularNumbers, { color: colors.ink }]}>
              {fmtMoneyInt(monthExpenses, isPrivacyHidden)}
            </Text>
          </View>
          <View style={styles.compareRow}>
            <Text style={[styles.compareLabel, { color: colors.muted }]} numberOfLines={1}>{prevMonthName}</Text>
            <View style={[styles.cbTrack, { backgroundColor: colors.surfaceContainerHighest }]}>
              <View style={[styles.cbFill, { width: `${Math.max(4, prevBarPct)}%`, backgroundColor: colors.outline }]} />
            </View>
            <Text style={[styles.compareVal, tabularNumbers, { color: colors.muted }]}>
              {prevExpenses > 0 ? fmtMoneyInt(prevExpenses, isPrivacyHidden) : '—'}
            </Text>
          </View>
        </View>

        <View style={styles.statsGrid}>
          <View style={styles.statCell}>
            <Text style={[styles.statLabel, { color: colors.muted }]}>Entradas</Text>
            <Text style={[styles.statVal, tabularNumbers, { color: colors.ink }]}>
              {fmtMoneyInt(monthIncome, isPrivacyHidden)}
            </Text>
          </View>
          <View style={styles.statCell}>
            <Text style={[styles.statLabel, { color: colors.muted }]}>Sobra</Text>
            <Text style={[styles.statVal, tabularNumbers, { color: colors.ink }]}>
              {fmtMoneyInt(curLeftover, isPrivacyHidden)}
              {deltaLeftover !== null && !isPrivacyHidden ? (
                <Text style={{ color: deltaLeftover >= 0 ? colors.acc : colors.red, fontSize: 13 }}>
                  {` ${deltaLeftover >= 0 ? '+' : '−'}${fmtMoneyInt(Math.abs(deltaLeftover))}`}
                </Text>
              ) : null}
            </Text>
          </View>
          <View style={styles.statCell}>
            <Text style={[styles.statLabel, { color: colors.muted }]}>Dia mais caro</Text>
            <Text style={[styles.statVal, tabularNumbers, { color: colors.ink }]}>
              {priceyWeekday
                ? `${priceyWeekday.label} · ${isPrivacyHidden ? '••••' : fmtMoneyNum(priceyWeekday.amount)}`
                : '—'}
            </Text>
          </View>
          <View style={styles.statCell}>
            <Text style={[styles.statLabel, { color: colors.muted }]}>Assinaturas no mês</Text>
            <Text style={[styles.statVal, tabularNumbers, { color: colors.ink }]}>
              {fmtMoneyNum(subsMonthly, isPrivacyHidden)}
            </Text>
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Para onde foi o dinheiro</Text>
        <View>
          {categories.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.muted }]}>
              Nenhuma saída categorizada neste mês ainda.
            </Text>
          ) : (
            categories.map((cat, idx) => {
              const totalBase = Math.max(1, monthExpenses || categories.reduce((s, c) => s + c.amount, 0));
              const pct = Math.round((cat.amount / totalBase) * 100);
              const visual = resolveCategoryVisual(cat.name, isDark, idx);
              return (
                <View key={cat.name} style={[styles.catRow, { borderTopColor: colors.hairline }]}>
                  <View style={[styles.catTile, { backgroundColor: colors.surfaceContainer }]}>
                    <ProtoUiIcon name="wallet" size={18} color={visual.color} />
                  </View>
                  <View style={styles.flexOne}>
                    <Text style={[styles.catName, { color: colors.ink }]} numberOfLines={1}>{cat.name}</Text>
                    <Text style={[styles.catSub, { color: colors.muted }]}>{`${pct}% das saídas`}</Text>
                  </View>
                  <Text style={[styles.catAmount, tabularNumbers, { color: colors.ink }]}>
                    {fmtMoneyNum(cat.amount, isPrivacyHidden)}
                  </Text>
                </View>
              );
            })
          )}
        </View>

        <FinanceOriginNote
          text="Recap montado dos lançamentos que o Pluggy sincronizou — categorias são organização do Vito."
        />

        <View style={styles.actions}>
          <Pressable
            onPress={() => {
              onClose();
              onViewStatement();
            }}
            accessibilityRole="button"
            style={[styles.btnDark, { backgroundColor: colors.ink }]}
          >
            <Text style={[styles.btnDarkText, { color: colors.bg }]}>
              {`Ver extrato de ${monthName.toLowerCase()}`}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              onClose();
              onViewGoals();
            }}
            accessibilityRole="button"
            style={[styles.btnSoft, { backgroundColor: colors.surfaceContainerHigh }]}
          >
            <Text style={[styles.btnSoftText, { color: colors.ink }]}>Ver metas e projeções</Text>
          </Pressable>
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  container: { gap: 12, paddingBottom: 14 },
  flexOne: { flex: 1, minWidth: 0 },
  recapLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  recapText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, fontWeight: '500' },
  strong: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600', marginTop: 6 },
  compareBars: { gap: 10 },
  compareRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  compareLabel: { width: 78, fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  cbTrack: { flex: 1, height: 10, borderRadius: 999, overflow: 'hidden' },
  cbFill: { height: 10, borderRadius: 999 },
  compareVal: { minWidth: 74, textAlign: 'right', fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, columnGap: 16, marginTop: 6 },
  statCell: { width: '47%' },
  statLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500' },
  statVal: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600', marginTop: 2 },
  emptyText: { fontFamily: 'Inter_400Regular', fontSize: 13.5, paddingVertical: 8 },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  catTile: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  catName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  catSub: { fontFamily: 'Inter_400Regular', fontSize: 13, marginTop: 1 },
  catAmount: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  actions: { gap: 10, marginTop: 6 },
  btnDark: { minHeight: 52, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  btnDarkText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  btnSoft: { minHeight: 50, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  btnSoftText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
});
