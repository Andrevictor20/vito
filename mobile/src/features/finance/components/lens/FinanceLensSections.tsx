import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import { useTheme } from '../../../../context/ThemeContext';
import type { FinanceTransaction } from '../../types/finance';
import { translateCategoryPtBr } from '../../utils/transactionHygiene';
import { fmtMoneyInt, fmtMoneyNum } from '../../utils/financeProtoFormat';

export interface LensAttentionItem {
  id: string;
  label?: string;
  title: string;
  cta: string;
  onPress: () => void;
}

export const FinanceLensLoadingCard: React.FC = () => {
  const { colors } = useTheme();
  return (
    <View style={styles.loadingBlock}>
      <ActivityIndicator size="small" color={colors.ink} />
      <Text style={[styles.subText, { color: colors.muted, marginTop: 8 }]}>
        Carregando finanças...
      </Text>
    </View>
  );
};

export const FinanceLensEmptyCard: React.FC<{ onConnect: () => void }> = ({ onConnect }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.emptyBlock}>
      <Text style={[styles.emptyTitle, { color: colors.ink }]}>Conecte seus bancos</Text>
      <Text style={[styles.subText, { color: colors.muted, marginTop: 4 }]}>
        Conecte seus bancos em modo somente leitura para saber quanto pode gastar por dia, acompanhar faturas e receber alertas.
      </Text>
      <TouchableOpacity
        style={[styles.connectBtn, { backgroundColor: colors.ink }]}
        onPress={onConnect}
        accessibilityRole="button"
      >
        <Text style={[styles.connectBtnText, { color: colors.bg }]}>Conectar banco</Text>
      </TouchableOpacity>
    </View>
  );
};

interface PulseBlockProps {
  freeBalance: number;
  isPrivacyHidden: boolean;
  syncLabel?: string;
  scrubbedDay?: { full: string; endBalance: number } | null;
}

export const FinanceLensPulseBlock: React.FC<PulseBlockProps> = ({
  freeBalance,
  isPrivacyHidden,
  syncLabel = 'agora',
  scrubbedDay = null,
}) => {
  const { colors } = useTheme();
  const activeValue = scrubbedDay ? scrubbedDay.endBalance : freeBalance;
  const displayFree = fmtMoneyNum(activeValue, isPrivacyHidden);
  const noteText = isPrivacyHidden
    ? 'Valores ocultos'
    : scrubbedDay
      ? `Saldo ao fim de ${scrubbedDay.full}`
      : `Depois das contas do mês · via Pluggy, sincronizado ${syncLabel}`;

  return (
    <View style={styles.pulseBlock}>
      <Text style={[styles.pulseLabel, { color: colors.muted }]}>Saldo livre estimado</Text>
      <Text style={[styles.pulseValue, tabularNumbers, { color: colors.ink }]} numberOfLines={1}>
        {displayFree}
      </Text>
      <Text style={[styles.pulseComp, { color: colors.muted }]}>{noteText}</Text>
    </View>
  );
};

export { FinanceLensWeekScrubChart } from './FinanceLensWeekChart';
export { FinanceLensMonthRecap } from './FinanceLensMonthRecap';

export interface LensBudgetItem {
  id?: string;
  category: string;
  spent: number;
  limit: number;
  alertAt80?: boolean;
}

interface FinanceLensBudgetSectionProps {
  monthLabel: string;
  items: LensBudgetItem[];
  isPrivacyHidden: boolean;
  onEditBudget: (item: LensBudgetItem) => void;
  onAddBudget: () => void;
}

export const FinanceLensBudgetSection: React.FC<FinanceLensBudgetSectionProps> = ({
  monthLabel,
  items,
  isPrivacyHidden,
  onEditBudget,
  onAddBudget,
}) => {
  const { colors } = useTheme();
  const sortedItems = [...items].sort((a, b) => {
    const pctA = a.limit > 0 ? a.spent / a.limit : 0;
    const pctB = b.limit > 0 ? b.spent / b.limit : 0;
    return pctB - pctA;
  });
  const totalLimit = sortedItems.reduce((s, item) => s + item.limit, 0);
  const totalSpent = sortedItems.reduce((s, item) => s + item.spent, 0);
  const totalRem = totalLimit - totalSpent;

  return (
    <View style={styles.listBlock}>
      <Text style={[styles.blockTitle, { color: colors.muted }]}>{`Orçamento de ${monthLabel}`}</Text>
      <Text style={[styles.budgetIntro, { color: colors.muted }]}>
        Limites são regra sua no Vito — toque numa categoria para ajustar. Os gastos são atualizados automaticamente.
      </Text>
      {sortedItems.length === 0 ? (
        <Text style={[styles.subText, { color: colors.muted, paddingVertical: 8 }]}>
          Nenhum orçamento definido ainda. Toque em "+ Nova categoria" para começar.
        </Text>
      ) : (
        sortedItems.map((item) => {
          const pct = item.limit > 0 ? (item.spent / item.limit) * 100 : 0;
          const rem = item.limit - item.spent;
          const barWidth = Math.min(100, Math.max(0, pct));
          const barColor = pct >= 100 ? colors.red : pct >= 80 ? colors.fin : colors.ink;
          const rightLabel = isPrivacyHidden
            ? '••••'
            : rem >= 0
              ? `resta ${fmtMoneyInt(rem)}`
              : `passou ${fmtMoneyInt(-rem)}`;
          return (
            <Pressable
              key={item.category}
              style={[styles.budgetRow, { borderTopColor: colors.hairline }]}
              onPress={() => onEditBudget(item)}
              accessibilityRole="button"
            >
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.listTitle, { color: colors.ink }]} numberOfLines={1}>
                  {translateCategoryPtBr(item.category)}
                </Text>
                <Text style={[styles.restText, tabularNumbers, { color: pct >= 80 ? barColor : colors.ink }]}>
                  {rightLabel}
                </Text>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: colors.surfaceContainerHighest }]}>
                <View style={[styles.progressFill, { width: `${barWidth}%`, backgroundColor: barColor }]} />
              </View>
              <Text style={[styles.budgetMeta, tabularNumbers, { color: colors.muted }]}>
                {isPrivacyHidden
                  ? 'Valores ocultos'
                  : `${fmtMoneyNum(item.spent)} de ${fmtMoneyInt(item.limit)} · ${Math.round(pct)}% do limite${item.alertAt80 !== false ? ' · avisa em 80%' : ''}`}
              </Text>
            </Pressable>
          );
        })
      )}
      {sortedItems.length > 0 ? (
        <View style={[styles.filterTotal, { borderTopColor: colors.hairline, borderBottomColor: colors.hairline }]}>
          <View style={styles.flexOne}>
            <Text style={[styles.budgetMeta, { color: colors.muted, marginTop: 0 }]}>Total orçado · gasto até hoje</Text>
            <Text style={[styles.budgetMeta, tabularNumbers, { color: colors.muted, marginTop: 2 }]}>
              {isPrivacyHidden ? '••••' : `${fmtMoneyNum(totalSpent)} de ${fmtMoneyInt(totalLimit)}`}
            </Text>
          </View>
          <Text style={[styles.ftNet, tabularNumbers, { color: totalRem < 0 ? colors.red : colors.ink }]}>
            {isPrivacyHidden
              ? '••••'
              : totalRem >= 0
                ? `resta ${fmtMoneyInt(totalRem)}`
                : `passou ${fmtMoneyInt(-totalRem)}`}
          </Text>
        </View>
      ) : null}
      <View style={styles.fabRow}>
        <Pressable
          onPress={onAddBudget}
          accessibilityRole="button"
          style={[styles.ghostBtn, { backgroundColor: colors.surfaceContainer }]}
        >
          <ProtoUiIcon name="add" size={18} color={colors.ink} />
          <Text style={[styles.linkText, { color: colors.ink }]}>Nova categoria</Text>
        </Pressable>
      </View>
    </View>
  );
};

export const FinanceLensAttentionList: React.FC<{ items: LensAttentionItem[] }> = () => null;
export const FinanceLensLatestTransactionsCard: React.FC<{
  transactions: FinanceTransaction[];
  isPrivacyHidden: boolean;
  onViewStatement: () => void;
  onSelectTransaction: (tx: FinanceTransaction) => void;
}> = () => null;
export const FinanceLensQuickChips: React.FC<{
  onOpenCanIBuy: () => void;
  onAskSummary: () => void;
  onOpenCards: () => void;
}> = () => null;

const styles = StyleSheet.create({
  flexOne: { flex: 1, minWidth: 0 },
  txInfo: { flex: 1, minWidth: 0 },
  txCategory: { fontWeight: '400' },
  loadingBlock: { paddingVertical: 28, alignItems: 'center' },
  emptyBlock: { paddingVertical: 20 },
  emptyTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, fontWeight: '700' },
  pulseBlock: { paddingVertical: 4, gap: 6 },
  pulseLabel: { fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
  pulseValue: { fontFamily: 'Inter_500Medium', fontSize: 40, lineHeight: 45, fontWeight: '500', letterSpacing: -1.1 },
  pulseComp: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, fontWeight: '500' },
  listBlock: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(128,128,128,0.18)', paddingTop: 24 },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  blockTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 18, fontWeight: '600', letterSpacing: -0.2 },
  budgetIntro: { fontFamily: 'Inter_500Medium', fontSize: 13.5, lineHeight: 19, marginTop: 6, marginBottom: 10 },
  restText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  budgetMeta: { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18, marginTop: 5 },
  filterTotal: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 14,
    paddingVertical: 16,
    paddingHorizontal: 2,
    marginTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  ftNet: { fontFamily: 'Inter_500Medium', fontSize: 20, fontWeight: '500', letterSpacing: -0.2 },
  fabRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 14 },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: v5Radii.pill,
  },
  linkText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  budgetRow: {
    paddingVertical: 16,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  listTitle: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600' },
  listAmount: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 2 },
  progressFill: { height: '100%', borderRadius: 3 },
  subText: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  connectBtn: {
    marginTop: 14,
    minHeight: 46,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  connectBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
  quickChip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  quickChipText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
});
