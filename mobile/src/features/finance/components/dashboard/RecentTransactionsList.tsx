import React, { useMemo, useState } from 'react';
import { StyleSheet, View, Text, TextInput, TouchableOpacity } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { PressableScale } from '../../../../theme/vitoMotion';
import { tabularNumbers } from '../../../../theme/tokens';
import { useTheme } from '../../../../context/ThemeContext';
import type { FinanceTransaction } from '../../types/finance';
import {
  formatBRL,
  formatShortTxDate,
  getPaymentMethodKind,
  isCreditTransaction,
  maskBRL,
  withHexAlpha,
} from '../../utils/financeHelpers';
import {
  cleanMerchantName,
  isNeutralMovement,
  translateCategoryPtBr,
} from '../../utils/transactionHygiene';
import { TransactionSemanticBadge } from '../shared/FinanceSemanticIcons';

export type TxQuickFilter = 'all' | 'out' | 'in' | 'card';

interface RecentTransactionsListProps {
  transactions: FinanceTransaction[];
  isPrivacyHidden: boolean;
  onViewAll: () => void;
  onSelectTransaction?: (tx: FinanceTransaction) => void;
  maxItems?: number;
  enableFilters?: boolean;
  sectionTitle?: string;
  actionLabel?: string;
}

export interface DayGroup {
  dayLabel: string;
  items: FinanceTransaction[];
}

export function groupTransactionsByDay(
  transactions: FinanceTransaction[],
  maxItems = 5
): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const tx of transactions.filter((t) => !t.exclude_from_totals && !t.is_internal_transfer).slice(0, maxItems)) {
    const label = formatShortTxDate(tx.occurred_at);
    const last = groups[groups.length - 1];
    if (last && last.dayLabel === label) {
      last.items.push(tx);
    } else {
      groups.push({ dayLabel: label, items: [tx] });
    }
  }
  return groups;
}

export const RecentTransactionsList: React.FC<RecentTransactionsListProps> = React.memo(({
  transactions,
  isPrivacyHidden,
  onViewAll,
  onSelectTransaction,
  maxItems = 5,
  enableFilters = false,
  sectionTitle = 'Últimas movimentações',
  actionLabel = 'Extrato',
}) => {
  const { colors, isDark } = useTheme();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<TxQuickFilter>('all');

  const filtered = useMemo(() => {
    const base = transactions.filter((t) => !t.exclude_from_totals && !t.is_internal_transfer);
    const q = query.trim().toLowerCase();
    return base.filter((tx) => {
      if (q) {
        const cleaned = cleanMerchantName(tx.clean_merchant_name || tx.description);
        const catPt = translateCategoryPtBr(tx.category);
        const hay = `${cleaned} ${tx.description || ''} ${catPt} ${tx.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter === 'in') return isCreditTransaction(tx);
      if (filter === 'out') return !isCreditTransaction(tx);
      if (filter === 'card') return getPaymentMethodKind(tx) === 'card';
      return true;
    });
  }, [transactions, query, filter]);

  const totals = useMemo(() => {
    const totalsResult = { income: 0, expense: 0, transfers: 0 };
    for (const tx of filtered) {
      if (isNeutralMovement(tx)) {
        totalsResult.transfers += Math.abs(tx.amount);
        continue;
      }
      if (isCreditTransaction(tx)) totalsResult.income += Math.abs(tx.amount);
      else totalsResult.expense += Math.abs(tx.amount);
    }
    return totalsResult;
  }, [filtered]);

  const grouped = useMemo(
    () => groupTransactionsByDay(filtered, maxItems),
    [filtered, maxItems]
  );

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={[styles.sectionTitle, { color: colors.ink }]}>{sectionTitle}</Text>
        <TouchableOpacity
          onPress={onViewAll}
          activeOpacity={0.75}
        >
          <View style={[styles.extractPill, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            <Text style={[styles.extractPillText, { color: colors.ink }]}>{actionLabel}</Text>
          </View>
        </TouchableOpacity>
      </View>

      {enableFilters && (
        <View style={styles.filterBlock}>
          <View style={[styles.searchPill, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            <ProtoUiIcon name="search" size={16} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Buscar por loja, Pix ou categoria..."
              placeholderTextColor={colors.muted}
              style={[styles.searchInput, { color: colors.ink }]}
            />
          </View>
          <View style={styles.filterChips}>
            {(
              [
                { id: 'all', label: 'Tudo' },
                { id: 'out', label: 'Saídas' },
                { id: 'in', label: 'Entradas' },
                { id: 'card', label: 'Cartão' },
              ] as const
            ).map((chip) => {
              const active = filter === chip.id;
              return (
                <PressableScale
                  key={chip.id}
                  onPress={() => setFilter(chip.id)}
                  style={[
                    styles.filterChip,
                    { backgroundColor: active ? colors.ink : withHexAlpha(colors.ink, 0.06) },
                  ]}
                >
                  <Text style={[styles.filterChipText, { color: active ? colors.bg : colors.ink }]}>
                    {chip.label}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
          {filtered.length > 0 && (
            <View style={styles.miniSummary}>
              <Text style={[styles.miniLabel, { color: colors.acc }]}>
                Entrou: {maskBRL(isPrivacyHidden, formatBRL(totals.income, 0))}
              </Text>
              <Text style={[styles.miniLabel, { color: colors.muted }]}>
                Gastos: {maskBRL(isPrivacyHidden, formatBRL(totals.expense, 0))}
              </Text>
              {totals.transfers > 0 && (
                <Text style={[styles.miniLabel, { color: colors.muted }]}>
                  Transf.: {maskBRL(isPrivacyHidden, formatBRL(totals.transfers, 0))}
                </Text>
              )}
            </View>
          )}
        </View>
      )}

      <View style={[styles.fxList, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        {grouped.length === 0 ? (
          <View style={styles.emptyBox}>
            <ProtoUiIcon name="receipt-long" size={28} color={colors.muted} />
            <Text style={[styles.emptyText, { color: colors.muted }]}>
              As movimentações dos seus bancos aparecerão aqui após a sincronização.
            </Text>
          </View>
        ) : (
          grouped.map((group, gIdx) => (
            <View key={`${group.dayLabel}_${gIdx}`}>
              <Text style={[styles.fxDay, { color: colors.muted }]}>{group.dayLabel}</Text>
              {group.items.map((tx, idx) => {
                const isCredit = isCreditTransaction(tx);
                const merchantName = cleanMerchantName(tx.clean_merchant_name || tx.description || 'Lançamento bancário');
                const categoryPtBr = translateCategoryPtBr(tx.category);
                const neutral = isNeutralMovement(tx);

                return (
                  <TouchableOpacity
                    key={tx.id || tx.pluggy_transaction_id || `tx_${gIdx}_${idx}`}
                    style={[
                      styles.txRow,
                      idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                    ]}
                    onPress={() => onSelectTransaction?.(tx)}
                    activeOpacity={0.75}
                  >
                    <TransactionSemanticBadge
                      merchant={merchantName}
                      category={categoryPtBr}
                      isCredit={isCredit}
                      isPix={merchantName.toLowerCase().includes('pix')}
                      isDark={isDark}
                      index={idx}
                      size={38}
                    />

                    <View style={styles.txDetailsCol}>
                      <Text style={[styles.txDescription, { color: colors.ink }]} numberOfLines={1}>
                        {merchantName}
                      </Text>
                      <Text style={[styles.txMeta, { color: colors.muted }]} numberOfLines={1}>
                        {neutral ? 'Transferência neutra' : categoryPtBr}
                        {tx.split_count && tx.split_count > 1 ? ` · Dividido (${tx.split_count})` : ''}
                        {typeof tx.net_amount === 'number' && tx.reimbursed_amount
                          ? ` · Líq. ${maskBRL(isPrivacyHidden, formatBRL(tx.net_amount))}`
                          : ''}
                      </Text>
                    </View>

                    <Text
                      style={[
                        styles.txAmountText,
                        tabularNumbers,
                        { color: isCredit ? colors.acc : colors.ink },
                      ]}
                    >
                      {isPrivacyHidden
                        ? maskBRL(true, '')
                        : `${isCredit ? '+' : '−'}${formatBRL(tx.amount)}`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    marginTop: 18,
    marginBottom: 24,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 17,
    letterSpacing: -0.3,
  },
  extractPill: {
    borderWidth: StyleSheet.hairlineWidth,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extractPillText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
  },
  filterBlock: {
    gap: 8,
    marginBottom: 12,
  },
  searchPill: {
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: 'Inter_400Regular',
  },
  filterChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  filterChipText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
  },
  miniSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  miniLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
  },
  fxList: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 8,
  },
  fxDay: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
    paddingTop: 14,
    paddingBottom: 2,
  },
  emptyBox: {
    paddingVertical: 24,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  chip: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txDetailsCol: {
    flex: 1,
    minWidth: 0,
  },
  txDescription: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14.5,
  },
  txMeta: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    marginTop: 2,
  },
  txAmountText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14.5,
  },
});
