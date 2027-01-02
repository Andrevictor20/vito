import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { VitoEmptyState } from '../../../../components/ui';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import type { FinanceAccount, FinanceTransaction } from '../../types/finance';
import { MerchantBrandIcon } from '../shared/MerchantBrandIcon';
import { cleanMerchantName, translateCategoryPtBr } from '../../utils/transactionHygiene';
import { matchesMoneySearch } from '../../utils/financeInsightsEngine';
import {
  MONTHS_FULL_PT,
  MONTHS_SHORT_PT,
  fmtMoneyInt,
  fmtMoneyNum,
  fmtSignedMoney,
  formatDayGroupLabel,
  normalizeFinText,
  parseTxDate,
  shortAccountLabel,
  shortCategoryPt,
} from '../../utils/financeProtoFormat';

export interface StatementFilterState {
  day: number | null;
  last7Days?: boolean;
  tipo: 'tudo' | 'entradas' | 'saidas';
  accountId: string;
  category: string;
}

export const DEFAULT_STATEMENT_FILTER: StatementFilterState = {
  day: null,
  last7Days: false,
  tipo: 'tudo',
  accountId: 'todas',
  category: 'todas',
};

export function countActiveStatementFilters(f: StatementFilterState): number {
  return (
    (f.day !== null || f.last7Days ? 1 : 0) +
    (f.tipo !== 'tudo' ? 1 : 0) +
    (f.accountId !== 'todas' ? 1 : 0) +
    (f.category !== 'todas' ? 1 : 0)
  );
}

export function filterStatementTransactions(
  transactions: FinanceTransaction[],
  accountsById: Map<string, FinanceAccount>,
  year: number,
  month: number,
  filter: StatementFilterState,
  query: string,
): FinanceTransaction[] {
  const normQ = normalizeFinText(query);
  const now = new Date();
  const minDay7 = Math.max(1, now.getDate() - 6);
  return transactions.filter((tx) => {
    const d = parseTxDate(tx);
    if (d && (d.getFullYear() !== year || d.getMonth() !== month)) return false;
    if (filter.day !== null && (!d || d.getDate() !== filter.day)) return false;
    if (filter.last7Days && filter.day === null && (!d || d.getDate() < minDay7)) return false;
    const isIncome = tx.transaction_type === 'CREDIT' || tx.amount > 0;
    if (filter.tipo === 'entradas' && !isIncome) return false;
    if (filter.tipo === 'saidas' && isIncome) return false;
    if (filter.accountId !== 'todas' && tx.account_id !== filter.accountId) return false;
    const cat = translateCategoryPtBr(tx.category) || 'Outros';
    if (filter.category !== 'todas' && cat !== filter.category) return false;
    if (normQ) {
      const acc = accountsById.get(tx.account_id);
      const hay = normalizeFinText(
        `${cleanMerchantName(tx.clean_merchant_name || tx.description)} ${cat} ${acc?.name || ''} ${acc?.institution_name || ''}`,
      );
      if (!hay.includes(normQ) && !matchesMoneySearch(tx.amount, query)) return false;
    }
    return true;
  });
}

export interface FinanceStatementTabProps {
  transactions: FinanceTransaction[];
  accounts: FinanceAccount[];
  syncLabel: string;
  isPrivacyHidden: boolean;
  monthDate: { year: number; month: number };
  onChangeMonth: (next: { year: number; month: number }) => void;
  filter: StatementFilterState;
  onChangeFilter: (next: StatementFilterState) => void;
  query: string;
  onChangeQuery: (q: string) => void;
  onOpenFilterSheet: () => void;
  onClearAll: () => void;
  onSelectTransaction: (tx: FinanceTransaction) => void;
}

export const FinanceStatementTab: React.FC<FinanceStatementTabProps> = ({
  transactions,
  accounts,
  syncLabel,
  isPrivacyHidden,
  monthDate,
  onChangeMonth,
  filter,
  onChangeFilter,
  query,
  onChangeQuery,
  onOpenFilterSheet,
  onClearAll,
  onSelectTransaction,
}) => {
  const { colors } = useTheme();
  const accountsById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const now = new Date();
  const isCurrentMonth = monthDate.year === now.getFullYear() && monthDate.month === now.getMonth();
  const activeCount = countActiveStatementFilters(filter);
  const hasAnyFilter = activeCount > 0 || query.trim().length > 0;

  const filtered = useMemo(
    () => filterStatementTransactions(transactions, accountsById, monthDate.year, monthDate.month, filter, query),
    [transactions, accountsById, monthDate.year, monthDate.month, filter, query],
  );

  const totals = useMemo(() => {
    let income = 0;
    let spend = 0;
    for (const tx of filtered) {
      if (tx.exclude_from_totals || tx.is_internal_transfer) continue;
      const isIncome = tx.transaction_type === 'CREDIT' || tx.amount > 0;
      const amt = Math.abs(Number(tx.amount) || 0);
      if (isIncome) income += amt;
      else spend += amt;
    }
    return { income, spend, net: income - spend };
  }, [filtered]);

  const dayGroups = useMemo(() => {
    const groups: Array<{
      key: string;
      label: string;
      income: number;
      spend: number;
      items: FinanceTransaction[];
    }> = [];
    const byKey = new Map<string, (typeof groups)[number]>();

    for (const tx of filtered) {
      const d = parseTxDate(tx) || new Date(monthDate.year, monthDate.month, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      let grp = byKey.get(key);
      if (!grp) {
        grp = { key, label: formatDayGroupLabel(d), income: 0, spend: 0, items: [] };
        byKey.set(key, grp);
        groups.push(grp);
      }
      grp.items.push(tx);
      const isIncome = tx.transaction_type === 'CREDIT' || tx.amount > 0;
      const amt = Math.abs(Number(tx.amount) || 0);
      if (isIncome) grp.income += amt;
      else grp.spend += amt;
    }
    return groups;
  }, [filtered, monthDate.year, monthDate.month]);

  const shiftMonth = (delta: number) => {
    const d = new Date(monthDate.year, monthDate.month + delta, 1);
    if (d.getFullYear() > now.getFullYear() || (d.getFullYear() === now.getFullYear() && d.getMonth() > now.getMonth())) {
      return;
    }
    onChangeMonth({ year: d.getFullYear(), month: d.getMonth() });
  };

  const activeChips = useMemo(() => {
    const chips: Array<{ key: 'day' | 'last7Days' | 'tipo' | 'accountId' | 'category'; label: string }> = [];
    if (filter.day !== null) {
      chips.push({ key: 'day', label: `Dia ${filter.day} de ${MONTHS_SHORT_PT[monthDate.month]}` });
    } else if (filter.last7Days) {
      chips.push({ key: 'last7Days', label: 'Últimos 7 dias' });
    }
    if (filter.tipo !== 'tudo') {
      chips.push({ key: 'tipo', label: filter.tipo === 'entradas' ? 'Só entradas' : 'Só saídas' });
    }
    if (filter.accountId !== 'todas') {
      chips.push({ key: 'accountId', label: shortAccountLabel(accountsById.get(filter.accountId)) });
    }
    if (filter.category !== 'todas') {
      chips.push({ key: 'category', label: filter.category });
    }
    return chips;
  }, [filter, monthDate.month, accountsById]);

  const removeChip = (key: 'day' | 'last7Days' | 'tipo' | 'accountId' | 'category') => {
    if (key === 'day') onChangeFilter({ ...filter, day: null });
    else if (key === 'last7Days') onChangeFilter({ ...filter, last7Days: false });
    else if (key === 'tipo') onChangeFilter({ ...filter, tipo: 'tudo' });
    else if (key === 'accountId') onChangeFilter({ ...filter, accountId: 'todas' });
    else onChangeFilter({ ...filter, category: 'todas' });
  };

  const monthTitle = `${MONTHS_FULL_PT[monthDate.month]} de ${monthDate.year}`;

  return (
    <View style={styles.section}>
      <View style={styles.monthNav}>
        <Pressable
          onPress={() => shiftMonth(-1)}
          accessibilityRole="button"
          accessibilityLabel="Mês anterior"
          style={styles.monthBtn}
        >
          <ProtoUiIcon name="chevron-left" size={22} color={colors.ink} />
        </Pressable>
        <View style={styles.monthTitleWrap}>
          <Text style={[styles.monthTitle, { color: colors.ink }]}>{monthTitle}</Text>
          <Text style={[styles.monthSub, { color: colors.muted }]}>{`via Pluggy · ${syncLabel}`}</Text>
        </View>
        <Pressable
          onPress={() => shiftMonth(1)}
          disabled={isCurrentMonth}
          accessibilityRole="button"
          accessibilityLabel="Próximo mês"
          style={[styles.monthBtn, { opacity: isCurrentMonth ? 0.3 : 1 }]}
        >
          <ProtoUiIcon name="chevron-right" size={22} color={colors.ink} />
        </Pressable>
      </View>

      <View style={[styles.searchWrap, { borderColor: colors.hairline, backgroundColor: colors.surfaceContainerLow }]}>
        <ProtoUiIcon name="search" size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={onChangeQuery}
          placeholder="Buscar no extrato"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Buscar no extrato"
          style={[styles.searchInput, { color: colors.ink }]}
        />
        {query.length > 0 ? (
          <Pressable onPress={() => onChangeQuery('')} accessibilityRole="button" accessibilityLabel="Limpar busca" hitSlop={8}>
            <ProtoUiIcon name="close" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.chipsRow}>
        {([
          ['tudo', 'Tudo'],
          ['entradas', 'Entradas'],
          ['saidas', 'Saídas'],
        ] as const).map(([key, label]) => {
          const on = filter.tipo === key;
          return (
            <Pressable
              key={key}
              onPress={() => onChangeFilter({ ...filter, tipo: key })}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[
                styles.chipBtn,
                on
                  ? { backgroundColor: colors.primary, borderColor: 'transparent' }
                  : { backgroundColor: 'transparent', borderColor: colors.line },
              ]}
            >
              <Text style={[styles.chipText, { color: on ? colors.onPrimary : colors.muted }]}>{label}</Text>
            </Pressable>
          );
        })}

        <Pressable
          onPress={onOpenFilterSheet}
          accessibilityRole="button"
          accessibilityLabel="Filtros do extrato"
          style={[styles.chipBtn, { backgroundColor: 'transparent', borderColor: colors.line }]}
        >
          <ProtoUiIcon name="tune" size={16} color={colors.ink} />
          <Text style={[styles.chipText, { color: colors.ink }]}>Filtros</Text>
          {activeCount > 0 ? (
            <View style={[styles.chipCount, { backgroundColor: colors.surfaceContainerHighest }]}>
              <Text style={[styles.chipCountText, tabularNumbers, { color: colors.ink }]}>{activeCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {activeChips.length > 0 ? (
        <View style={styles.activeFiltersRow}>
          {activeChips.map((chip) => (
            <Pressable
              key={chip.key}
              onPress={() => removeChip(chip.key)}
              accessibilityRole="button"
              accessibilityLabel={`Remover filtro ${chip.label}`}
              style={[styles.activeFilterChip, { backgroundColor: colors.surfaceContainer }]}
            >
              <Text style={[styles.activeFilterText, { color: colors.ink }]}>{chip.label}</Text>
              <ProtoUiIcon name="close" size={14} color={colors.muted} />
            </Pressable>
          ))}
          <Pressable onPress={onClearAll} accessibilityRole="button" style={styles.clearAllBtn}>
            <Text style={[styles.clearAllText, { color: colors.muted }]}>Limpar filtros</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={[styles.filterTotal, { borderTopColor: colors.hairline, borderBottomColor: colors.hairline }]}>
        <View style={styles.flexOne}>
          <Text style={[styles.ftLine, { color: colors.muted }]}>
            {`${hasAnyFilter ? 'Total do filtro' : MONTHS_FULL_PT[monthDate.month]} · ${filtered.length} lançamento${filtered.length === 1 ? '' : 's'}`}
          </Text>
          <Text style={[styles.ftLine, tabularNumbers, { color: colors.muted }]}>
            {isPrivacyHidden
              ? 'Valores ocultos'
              : `Entradas ${fmtMoneyInt(totals.income)} · saídas ${fmtMoneyInt(totals.spend)}`}
          </Text>
        </View>
        <Text
          style={[
            styles.ftNet,
            tabularNumbers,
            { color: totals.net >= 0 ? colors.acc : colors.ink },
          ]}
        >
          {fmtSignedMoney(totals.net, isPrivacyHidden)}
        </Text>
      </View>

      {dayGroups.length === 0 ? (
        <VitoEmptyState
          title={hasAnyFilter ? 'Nada com esses filtros' : `Sem lançamentos em ${MONTHS_FULL_PT[monthDate.month].toLowerCase()}`}
          subtitle={
            hasAnyFilter
              ? `Nenhum lançamento de ${MONTHS_FULL_PT[monthDate.month].toLowerCase()} combina com o filtro atual.`
              : 'Nenhuma movimentação sincronizada neste período.'
          }
          actionLabel={hasAnyFilter ? 'Limpar filtros' : undefined}
          onAction={hasAnyFilter ? onClearAll : undefined}
        />
      ) : (
        <View>
          {dayGroups.map((group) => {
            const groupNet = group.income - group.spend;
            const dayHeaderValue =
              group.income > 0 && group.spend > 0
                ? fmtSignedMoney(groupNet, isPrivacyHidden)
                : group.income > 0
                  ? fmtSignedMoney(group.income, isPrivacyHidden)
                  : isPrivacyHidden
                    ? '••••'
                    : `−${fmtMoneyNum(group.spend)}`;
            return (
              <View key={group.key}>
                <View style={styles.dayHead}>
                  <Text style={[styles.dayHeadLabel, { color: colors.muted }]}>{group.label}</Text>
                  <Text style={[styles.dayHeadVal, tabularNumbers, { color: colors.muted }]}>{dayHeaderValue}</Text>
                </View>
                {group.items.map((tx) => {
                  const isIncome = tx.transaction_type === 'CREDIT' || tx.amount > 0;
                  const merchant = cleanMerchantName(tx.clean_merchant_name || tx.description);
                  const catPt = translateCategoryPtBr(tx.category) || 'Outros';
                  const sub = `${shortCategoryPt(catPt)} · ${shortAccountLabel(accountsById.get(tx.account_id))}`;
                  const signedVal = isIncome ? Math.abs(tx.amount) : -Math.abs(tx.amount);
                  return (
                    <Pressable
                      key={tx.id}
                      onPress={() => onSelectTransaction(tx)}
                      accessibilityRole="button"
                      accessibilityLabel={`${merchant}, ${fmtSignedMoney(signedVal, isPrivacyHidden)}, categoria ${catPt}`}
                      style={({ pressed }) => [
                        styles.txItem,
                        { borderBottomColor: colors.hairline, opacity: pressed ? 0.72 : 1 },
                      ]}
                    >
                      <MerchantBrandIcon name={merchant} category={catPt} size={40} isCredit={isIncome} />
                      <View style={styles.flexOne}>
                        <Text style={[styles.txTitle, { color: colors.ink }]} numberOfLines={1}>{merchant}</Text>
                        <Text style={[styles.txSub, { color: colors.muted }]} numberOfLines={1}>{sub}</Text>
                      </View>
                      <Text
                        style={[
                          styles.txAmt,
                          tabularNumbers,
                          { color: isIncome ? colors.acc : colors.ink },
                        ]}
                      >
                        {fmtSignedMoney(signedVal, isPrivacyHidden)}
                      </Text>
                      <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
                    </Pressable>
                  );
                })}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  section: { gap: 10 },
  flexOne: { flex: 1, minWidth: 0 },
  monthNav: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  monthBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  monthTitleWrap: { flex: 1, alignItems: 'center' },
  monthTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 18, fontWeight: '600' },
  monthSub: { fontFamily: 'Inter_500Medium', fontSize: 13, marginTop: 1 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
  },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 15, paddingVertical: 8 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: v5Radii.pill,
    borderWidth: 1,
  },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  chipCount: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  chipCountText: { fontFamily: 'Inter_700Bold', fontSize: 12, fontWeight: '700' },
  activeFiltersRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  activeFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: v5Radii.pill,
  },
  activeFilterText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  clearAllBtn: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 8 },
  clearAllText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  filterTotal: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  ftLine: { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18 },
  ftNet: { fontFamily: 'Inter_500Medium', fontSize: 22, fontWeight: '500', letterSpacing: -0.3 },
  dayHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 18,
    marginBottom: 4,
    paddingHorizontal: 2,
  },
  dayHeadLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  dayHeadVal: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  txItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingVertical: 11,
    paddingHorizontal: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  txTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15.5, fontWeight: '600' },
  txSub: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, marginTop: 1 },
  txAmt: { fontFamily: 'Inter_600SemiBold', fontSize: 15.5, fontWeight: '600' },
});
