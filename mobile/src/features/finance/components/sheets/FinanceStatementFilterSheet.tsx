import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import type { FinanceAccount, FinanceTransaction } from '../../types/finance';
import { translateCategoryPtBr } from '../../utils/transactionHygiene';
import {
  MONTHS_FULL_PT,
  parseTxDate,
  shortAccountLabel,
} from '../../utils/financeProtoFormat';
import {
  DEFAULT_STATEMENT_FILTER,
  type StatementFilterState,
  filterStatementTransactions,
} from '../lens/FinanceStatementTab';

export interface FinanceStatementFilterSheetProps {
  visible: boolean;
  monthDate: { year: number; month: number };
  transactions: FinanceTransaction[];
  accounts: FinanceAccount[];
  filter: StatementFilterState;
  query: string;
  onClose: () => void;
  onApply: (next: StatementFilterState) => void;
}

export const FinanceStatementFilterSheet: React.FC<FinanceStatementFilterSheetProps> = ({
  visible,
  monthDate,
  transactions,
  accounts,
  filter,
  query,
  onClose,
  onApply,
}) => {
  const { colors } = useTheme();
  const [draft, setDraft] = useState<StatementFilterState>(filter);
  const [showAllDays, setShowAllDays] = useState(false);

  useEffect(() => {
    if (visible) {
      setDraft(filter);
      setShowAllDays(false);
    }
  }, [visible, filter]);

  const accountsById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const monthTxs = useMemo(
    () =>
      transactions.filter((tx) => {
        const d = parseTxDate(tx);
        return d && d.getFullYear() === monthDate.year && d.getMonth() === monthDate.month;
      }),
    [transactions, monthDate.year, monthDate.month],
  );

  const daysWithTx = useMemo(() => {
    const set = new Set<number>();
    for (const tx of monthTxs) {
      const d = parseTxDate(tx);
      if (d) set.add(d.getDate());
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [monthTxs]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const tx of monthTxs) {
      const cat = translateCategoryPtBr(tx.category) || 'Outros';
      set.add(cat);
    }
    return ['todas', ...Array.from(set).sort()];
  }, [monthTxs]);

  const previewCount = useMemo(
    () => filterStatementTransactions(transactions, accountsById, monthDate.year, monthDate.month, draft, query).length,
    [transactions, accountsById, monthDate.year, monthDate.month, draft, query],
  );

  const now = new Date();
  const isCurrentMonth = monthDate.year === now.getFullYear() && monthDate.month === now.getMonth();
  const todayNum = now.getDate();
  const daysInMonth = new Date(monthDate.year, monthDate.month + 1, 0).getDate();
  const isFullMonth = draft.day === null && !draft.last7Days;

  const chipStyle = (on: boolean) => [
    styles.chipBtn,
    on ? { backgroundColor: colors.primary, borderColor: 'transparent' } : { borderColor: colors.line },
  ];

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Filtrar extrato"
      subtitle={`${MONTHS_FULL_PT[monthDate.month]} de ${monthDate.year}`}
    >
      <View style={styles.container}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Período</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          <Pressable
            onPress={() => setDraft((prev) => ({ ...prev, day: null, last7Days: false }))}
            accessibilityRole="button"
            accessibilityState={{ selected: isFullMonth }}
            style={chipStyle(isFullMonth)}
          >
            <Text style={[styles.chipText, { color: isFullMonth ? colors.onPrimary : colors.muted }]}>Mês todo</Text>
          </Pressable>

          {isCurrentMonth ? (
            <>
              <Pressable
                onPress={() => setDraft((prev) => ({ ...prev, day: todayNum, last7Days: false }))}
                accessibilityRole="button"
                accessibilityState={{ selected: draft.day === todayNum }}
                style={chipStyle(draft.day === todayNum)}
              >
                <Text style={[styles.chipText, { color: draft.day === todayNum ? colors.onPrimary : colors.muted }]}>
                  Hoje
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setDraft((prev) => ({ ...prev, day: null, last7Days: !prev.last7Days }))}
                accessibilityRole="button"
                accessibilityState={{ selected: Boolean(draft.last7Days) }}
                style={chipStyle(Boolean(draft.last7Days))}
              >
                <Text style={[styles.chipText, { color: draft.last7Days ? colors.onPrimary : colors.muted }]}>
                  Últimos 7 dias
                </Text>
              </Pressable>
            </>
          ) : null}

          {daysWithTx
            .filter((d) => !(isCurrentMonth && d === todayNum))
            .map((dayNum) => {
              const on = draft.day === dayNum;
              return (
                <Pressable
                  key={dayNum}
                  onPress={() => setDraft((prev) => ({ ...prev, day: prev.day === dayNum ? null : dayNum, last7Days: false }))}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={chipStyle(on)}
                >
                  <Text style={[styles.chipText, tabularNumbers, { color: on ? colors.onPrimary : colors.ink }]}>
                    {`Dia ${dayNum}`}
                  </Text>
                </Pressable>
              );
            })}

          <Pressable
            onPress={() => setShowAllDays((v) => !v)}
            accessibilityRole="button"
            style={[styles.chipBtn, { borderColor: colors.line, backgroundColor: colors.surfaceContainerLow }]}
          >
            <Text style={[styles.chipText, { color: colors.ink }]}>{showAllDays ? 'Ocultar dias' : 'Outro dia…'}</Text>
          </Pressable>
        </ScrollView>

        {showAllDays ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.daysStrip}>
            {Array.from({ length: daysInMonth }, (_, idx) => idx + 1).map((dayNum) => {
              const on = draft.day === dayNum;
              return (
                <Pressable
                  key={dayNum}
                  onPress={() => setDraft((prev) => ({ ...prev, day: prev.day === dayNum ? null : dayNum, last7Days: false }))}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[
                    styles.dayPill,
                    on
                      ? { backgroundColor: colors.primary, borderColor: 'transparent' }
                      : { borderColor: colors.hairline, backgroundColor: colors.surfaceContainerLow },
                  ]}
                >
                  <Text style={[styles.dayPillText, tabularNumbers, { color: on ? colors.onPrimary : colors.ink }]}>
                    {dayNum}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Conta ou cartão</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          <Pressable
            onPress={() => setDraft((prev) => ({ ...prev, accountId: 'todas' }))}
            accessibilityRole="button"
            accessibilityState={{ selected: draft.accountId === 'todas' }}
            style={chipStyle(draft.accountId === 'todas')}
          >
            <Text style={[styles.chipText, { color: draft.accountId === 'todas' ? colors.onPrimary : colors.muted }]}>
              Todas
            </Text>
          </Pressable>
          {accounts.map((acc) => {
            const on = draft.accountId === acc.id;
            return (
              <Pressable
                key={acc.id}
                onPress={() => setDraft((prev) => ({ ...prev, accountId: acc.id }))}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={chipStyle(on)}
              >
                <Text style={[styles.chipText, { color: on ? colors.onPrimary : colors.muted }]}>
                  {shortAccountLabel(acc)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Categoria</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {categoryOptions.map((cat) => {
            const on = draft.category === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => setDraft((prev) => ({ ...prev, category: cat }))}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={chipStyle(on)}
              >
                <Text style={[styles.chipText, { color: on ? colors.onPrimary : colors.muted }]}>
                  {cat === 'todas' ? 'Todas' : cat}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.actionsRow}>
          <Pressable
            onPress={() => setDraft(DEFAULT_STATEMENT_FILTER)}
            accessibilityRole="button"
            style={[styles.btnClear, { backgroundColor: colors.surfaceContainerHigh }]}
          >
            <Text style={[styles.btnClearText, { color: colors.ink }]}>Limpar</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              onApply(draft);
              onClose();
            }}
            accessibilityRole="button"
            style={[styles.btnApply, { backgroundColor: colors.ink }]}
          >
            <Text style={[styles.btnApplyText, { color: colors.bg }]}>
              {`Ver ${previewCount} lançamento${previewCount === 1 ? '' : 's'}`}
            </Text>
          </Pressable>
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  container: { gap: 8, paddingBottom: 12 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600', marginTop: 4 },
  chipsRow: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingRight: 6 },
  chipBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: v5Radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5, fontWeight: '600' },
  daysStrip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2, paddingRight: 6 },
  dayPill: {
    minWidth: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  dayPillText: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  btnClear: {
    minHeight: 46,
    paddingHorizontal: 18,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnClearText: { fontFamily: 'Inter_600SemiBold', fontSize: 14.5, fontWeight: '600' },
  btnApply: {
    flex: 1,
    minHeight: 46,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnApplyText: { fontFamily: 'Inter_600SemiBold', fontSize: 14.5, fontWeight: '600' },
});
