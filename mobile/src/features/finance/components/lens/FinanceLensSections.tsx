import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import { useTheme } from '../../../../context/ThemeContext';
import type { FinanceTransaction } from '../../types/finance';
import { MerchantBrandIcon } from '../shared/MerchantBrandIcon';
import { formatBRL } from '../../utils/financeHelpers';
import { cleanMerchantName, translateCategoryPtBr } from '../../utils/transactionHygiene';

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
        Sincronize via Pluggy BYOK para acompanhar saldo livre, faturas e alertas em tempo real.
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
  bankTotal: number;
  billsTotal: number;
  dailyPace: number;
  flowRatio: number;
  paceColor: string;
  isPrivacyHidden: boolean;
}

export const FinanceLensPulseBlock: React.FC<PulseBlockProps> = ({
  freeBalance,
  bankTotal,
  billsTotal,
  dailyPace,
  flowRatio,
  paceColor,
  isPrivacyHidden,
}) => {
  const { colors } = useTheme();
  const displayFree = isPrivacyHidden
    ? 'R$ ••••'
    : `${freeBalance < 0 ? '−' : ''}${formatBRL(Math.abs(freeBalance))}`;
  return (
    <View style={styles.pulseBlock}>
      <Text style={[styles.pulseLabel, { color: colors.muted }]}>Saldo livre estimado</Text>
      <Text style={[styles.pulseValue, tabularNumbers, { color: colors.ink }]} numberOfLines={1}>
        {displayFree}
      </Text>
      <Text style={[styles.pulseComp, { color: colors.muted }]}>
        {isPrivacyHidden
          ? 'Valores ocultos'
          : `Em conta ${formatBRL(bankTotal)} − fatura ${formatBRL(billsTotal)} · via Pluggy`}
      </Text>
      <View style={styles.paceRow}>
        <View style={[styles.paceDot, { backgroundColor: paceColor }]} />
        <Text style={[styles.paceText, tabularNumbers, { color: colors.ink }]}>
          {isPrivacyHidden ? 'Ritmo diário protegido' : `Ritmo de ${formatBRL(dailyPace, 0)}/dia`}
        </Text>
      </View>
      <View style={[styles.progressTrack, { backgroundColor: colors.btn }]}>
        <View
          style={[
            styles.progressFill,
            { width: `${Math.max(6, Math.round(flowRatio * 100))}%`, backgroundColor: paceColor },
          ]}
        />
      </View>
    </View>
  );
};

export { FinanceLensWeekScrubChart } from './FinanceLensWeekChart';
export { FinanceLensMonthRecap } from './FinanceLensMonthRecap';

export const FinanceLensAttentionList: React.FC<{ items: LensAttentionItem[] }> = ({ items }) => {
  const { colors } = useTheme();
  if (items.length === 0) return null;
  return (
    <View style={styles.attentionList}>
      {items.map((item) => (
        <View key={item.id} style={[styles.attentionRow, { borderTopColor: colors.hairline }]}>
          <ProtoUiIcon name="warning-amber" size={20} color={colors.orange} />
          <View style={styles.flexOne}>
            <Text style={[styles.attentionLabel, { color: colors.ink }]}>
              {item.label || 'Atenção agora'}
            </Text>
            <Text style={[styles.attentionTitle, { color: colors.muted }]} numberOfLines={2}>
              {item.title}
            </Text>
          </View>
          <TouchableOpacity onPress={item.onPress} accessibilityRole="button" hitSlop={8}>
            <Text style={[styles.attentionCta, { color: colors.ink }]}>{item.cta} ›</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
};

interface LatestTransactionsCardProps {
  transactions: FinanceTransaction[];
  isPrivacyHidden: boolean;
  onViewStatement: () => void;
  onSelectTransaction: (tx: FinanceTransaction) => void;
}

export const FinanceLensLatestTransactionsCard: React.FC<LatestTransactionsCardProps> = ({
  transactions,
  isPrivacyHidden,
  onViewStatement,
  onSelectTransaction,
}) => {
  const { colors } = useTheme();
  return (
    <View style={styles.listBlock}>
      <View style={styles.cardHeaderRow}>
        <Text style={[styles.blockTitle, { color: colors.ink }]}>Últimos lançamentos</Text>
        <TouchableOpacity onPress={onViewStatement} accessibilityRole="button" hitSlop={8}>
          <Text style={[styles.linkText, { color: colors.muted }]}>Ver extrato ›</Text>
        </TouchableOpacity>
      </View>
      {transactions.map((tx) => {
        const merchant = cleanMerchantName(tx.clean_merchant_name || tx.description);
        const cat = translateCategoryPtBr(tx.category);
        const isDebit = tx.transaction_type === 'DEBIT' || tx.amount < 0;
        return (
          <TouchableOpacity
            key={tx.id}
            style={[styles.listRow, { borderTopColor: colors.hairline }]}
            onPress={() => onSelectTransaction(tx)}
            accessibilityRole="button"
          >
            <MerchantBrandIcon name={merchant} category={cat} size={32} />
            <View style={styles.txInfo}>
              <Text style={[styles.listTitle, { color: colors.ink }]} numberOfLines={1}>
                {merchant} · <Text style={[styles.txCategory, { color: colors.muted }]}>{cat}</Text>
              </Text>
            </View>
            <Text style={[styles.listAmount, tabularNumbers, { color: isDebit ? colors.ink : colors.acc }]}>
              {isPrivacyHidden ? '••••' : `${isDebit ? '-' : '+'}${formatBRL(Math.abs(tx.amount))}`}
            </Text>
          </TouchableOpacity>
        );
      })}
      {transactions.length === 0 && (
        <Text style={[styles.subText, { color: colors.muted, paddingVertical: 8 }]}>
          Nenhum lançamento recente.
        </Text>
      )}
    </View>
  );
};

export interface LensBudgetItem {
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
  return (
    <View style={styles.listBlock}>
      <View style={styles.cardHeaderRow}>
        <Text style={[styles.blockTitle, { color: colors.ink }]}>{`Orçamento de ${monthLabel}`}</Text>
        <TouchableOpacity onPress={onAddBudget} accessibilityRole="button" hitSlop={8}>
          <Text style={[styles.linkText, { color: colors.ink }]}>+ Nova categoria</Text>
        </TouchableOpacity>
      </View>
      {items.length === 0 ? (
        <Text style={[styles.subText, { color: colors.muted, paddingVertical: 8 }]}>
          Nenhum orçamento definido ainda. Toque em "+ Nova categoria" para começar.
        </Text>
      ) : (
        items.map((item) => {
          const pct = item.limit > 0 ? Math.round((item.spent / item.limit) * 100) : 0;
          const barWidth = Math.min(100, Math.max(0, pct));
          const barColor = pct >= 100 ? colors.red : pct >= 80 ? colors.fin : colors.acc;
          return (
            <TouchableOpacity
              key={item.category}
              style={[styles.budgetRow, { borderTopColor: colors.hairline }]}
              onPress={() => onEditBudget(item)}
              accessibilityRole="button"
            >
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.listTitle, { color: colors.ink }]} numberOfLines={1}>
                  {translateCategoryPtBr(item.category)}
                </Text>
                <Text style={[styles.subText, tabularNumbers, { color: barColor, fontWeight: '600' }]}>
                  {isPrivacyHidden
                    ? '••••'
                    : `${formatBRL(item.spent, 0)} / ${formatBRL(item.limit, 0)} · ${pct}%`}
                </Text>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: colors.surfaceContainerHighest }]}>
                <View style={[styles.progressFill, { width: `${barWidth}%`, backgroundColor: barColor }]} />
              </View>
            </TouchableOpacity>
          );
        })
      )}
    </View>
  );
};

interface QuickChipsProps {
  onOpenCanIBuy: () => void;
  onAskSummary: () => void;
  onOpenCards: () => void;
}

export const FinanceLensQuickChips: React.FC<QuickChipsProps> = ({
  onOpenCanIBuy,
  onAskSummary,
  onOpenCards,
}) => {
  const { colors } = useTheme();
  const chips: Array<{ key: string; label: string; onPress: () => void }> = [
    { key: 'can', label: 'Posso comprar?', onPress: onOpenCanIBuy },
    { key: 'summary', label: 'Resumo do mês', onPress: onAskSummary },
    { key: 'cards', label: 'Cartões', onPress: onOpenCards },
  ];
  return (
    <View style={styles.chipsRow}>
      {chips.map((chip) => (
        <TouchableOpacity
          key={chip.key}
          style={[styles.quickChip, { borderColor: colors.hairline }]}
          onPress={chip.onPress}
          accessibilityRole="button"
        >
          <Text style={[styles.quickChipText, { color: colors.ink }]}>{chip.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  flexOne: { flex: 1, minWidth: 0 },
  txInfo: { flex: 1, minWidth: 0 },
  txCategory: { fontWeight: '400' },
  loadingBlock: { paddingVertical: 28, alignItems: 'center' },
  emptyBlock: { paddingVertical: 20 },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  pulseBlock: { paddingVertical: 4, gap: 4 },
  pulseLabel: { fontSize: 14, fontWeight: '500' },
  pulseValue: { fontSize: 38, lineHeight: 42, fontWeight: '700', letterSpacing: -1.1 },
  pulseComp: { fontSize: 13.5, lineHeight: 19 },
  paceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  paceDot: { width: 7, height: 7, borderRadius: 4 },
  paceText: { fontSize: 13, fontWeight: '600' },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 6 },
  progressFill: { height: '100%', borderRadius: 3 },
  attentionList: { marginTop: 4 },
  attentionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  attentionLabel: { fontSize: 13, fontWeight: '700' },
  attentionTitle: { fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  attentionCta: { fontSize: 13, fontWeight: '600' },
  listBlock: { marginTop: 4 },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  blockTitle: { fontSize: 15, fontWeight: '700' },
  linkText: { fontSize: 13, fontWeight: '600' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  budgetRow: {
    paddingVertical: 10,
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  listTitle: { flex: 1, fontSize: 14, fontWeight: '600' },
  listAmount: { fontSize: 14, fontWeight: '600' },
  subText: { fontSize: 13, lineHeight: 18 },
  connectBtn: {
    marginTop: 14,
    minHeight: 46,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  connectBtnText: { fontSize: 14, fontWeight: '600' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
  quickChip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  quickChipText: { fontSize: 13, fontWeight: '600' },
});
