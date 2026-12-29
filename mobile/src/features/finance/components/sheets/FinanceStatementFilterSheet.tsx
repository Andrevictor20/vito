import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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

const DOW_LABELS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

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

  useEffect(() => {
    if (visible) setDraft(filter);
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
    return set;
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

  const firstWeekday = new Date(monthDate.year, monthDate.month, 1).getDay();
  const daysInMonth = new Date(monthDate.year, monthDate.month + 1, 0).getDate();
  const monthLower = MONTHS_FULL_PT[monthDate.month].toLowerCase();

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Filtrar extrato"
      subtitle={`${MONTHS_FULL_PT[monthDate.month]} de ${monthDate.year} · via Pluggy`}
    >
      <View style={styles.container}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>
          {`Dia no calendário · ${monthLower}`}
        </Text>
        <View style={styles.calGrid}>
          {DOW_LABELS.map((d) => (
            <View key={d} style={styles.calCell}>
              <Text style={[styles.dowText, { color: colors.muted }]}>{d}</Text>
            </View>
          ))}
          {Array.from({ length: firstWeekday }).map((_, i) => (
            <View key={`sp-${i}`} style={styles.calCell} />
          ))}
          {Array.from({ length: daysInMonth }, (_, idx) => idx + 1).map((dayNum) => {
            const on = draft.day === dayNum;
            const hasTx = daysWithTx.has(dayNum);
            return (
              <Pressable
                key={dayNum}
                onPress={() => setDraft((prev) => ({ ...prev, day: prev.day === dayNum ? null : dayNum }))}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.calBtn, on && { backgroundColor: colors.primary }]}
              >
                <Text
                  style={[
                    styles.calDayText,
                    tabularNumbers,
                    { color: on ? colors.onPrimary : colors.ink },
                  ]}
                >
                  {dayNum}
                </Text>
                {hasTx ? (
                  <View style={[styles.calDot, { backgroundColor: on ? colors.onPrimary : colors.muted }]} />
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <View style={styles.chipsRow}>
          <Pressable
            onPress={() => setDraft((prev) => ({ ...prev, day: null }))}
            style={[
              styles.chipBtn,
              draft.day === null
                ? { backgroundColor: colors.primary, borderColor: 'transparent' }
                : { borderColor: colors.line },
            ]}
          >
            <Text style={[styles.chipText, { color: draft.day === null ? colors.onPrimary : colors.muted }]}>
              Mês todo
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Tipo</Text>
        <View style={styles.chipsRow}>
          {([
            ['tudo', 'Tudo'],
            ['entradas', 'Entradas'],
            ['saidas', 'Saídas'],
          ] as const).map(([key, label]) => {
            const on = draft.tipo === key;
            return (
              <Pressable
                key={key}
                onPress={() => setDraft((prev) => ({ ...prev, tipo: key }))}
                style={[
                  styles.chipBtn,
                  on ? { backgroundColor: colors.primary, borderColor: 'transparent' } : { borderColor: colors.line },
                ]}
              >
                <Text style={[styles.chipText, { color: on ? colors.onPrimary : colors.muted }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Conta ou cartão</Text>
        <View style={styles.chipsRow}>
          <Pressable
            onPress={() => setDraft((prev) => ({ ...prev, accountId: 'todas' }))}
            style={[
              styles.chipBtn,
              draft.accountId === 'todas'
                ? { backgroundColor: colors.primary, borderColor: 'transparent' }
                : { borderColor: colors.line },
            ]}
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
                style={[
                  styles.chipBtn,
                  on ? { backgroundColor: colors.primary, borderColor: 'transparent' } : { borderColor: colors.line },
                ]}
              >
                <Text style={[styles.chipText, { color: on ? colors.onPrimary : colors.muted }]}>
                  {shortAccountLabel(acc)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Categoria</Text>
        <View style={styles.chipsRow}>
          {categoryOptions.map((cat) => {
            const on = draft.category === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => setDraft((prev) => ({ ...prev, category: cat }))}
                style={[
                  styles.chipBtn,
                  on ? { backgroundColor: colors.primary, borderColor: 'transparent' } : { borderColor: colors.line },
                ]}
              >
                <Text style={[styles.chipText, { color: on ? colors.onPrimary : colors.muted }]}>
                  {cat === 'todas' ? 'Todas' : cat}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={() => {
              onApply(draft);
              onClose();
            }}
            accessibilityRole="button"
            style={[styles.btnDark, { backgroundColor: colors.ink }]}
          >
            <Text style={[styles.btnDarkText, { color: colors.bg }]}>
              {`Ver ${previewCount} lançamento${previewCount === 1 ? '' : 's'}`}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setDraft(DEFAULT_STATEMENT_FILTER)}
            accessibilityRole="button"
            style={[styles.btnSoft, { backgroundColor: colors.surfaceContainerHigh }]}
          >
            <Text style={[styles.btnSoftText, { color: colors.ink }]}>Limpar filtros</Text>
          </Pressable>
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  container: { gap: 10, paddingBottom: 16 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5, fontWeight: '600', marginTop: 6 },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calCell: { width: '14.285%', height: 30, alignItems: 'center', justifyContent: 'center' },
  dowText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  calBtn: {
    width: '14.285%',
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  calDayText: { fontFamily: 'Inter_500Medium', fontSize: 15, fontWeight: '500' },
  calDot: { position: 'absolute', bottom: 5, width: 5, height: 5, borderRadius: 2.5 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chipBtn: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: v5Radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  actions: { gap: 10, marginTop: 10 },
  btnDark: { minHeight: 52, borderRadius: v5Radii.pill, alignItems: 'center', justifyContent: 'center' },
  btnDarkText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  btnSoft: { minHeight: 50, borderRadius: v5Radii.pill, alignItems: 'center', justifyContent: 'center' },
  btnSoftText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
});
