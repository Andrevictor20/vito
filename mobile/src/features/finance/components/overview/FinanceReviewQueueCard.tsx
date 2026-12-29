import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { v5Radii } from '../../../../theme/tokens';
import type { FinanceTransaction } from '../../types/finance';
import { cleanMerchantName, translateCategoryPtBr } from '../../utils/transactionHygiene';
import { formatBRL } from '../../utils/financeHelpers';
import { MerchantBrandIcon } from '../shared/MerchantBrandIcon';

interface FinanceReviewQueueCardProps {
  transactions: FinanceTransaction[];
  isPrivacyHidden: boolean;
  onConfirm: (tx: FinanceTransaction) => void;
  onPressItem: (tx: FinanceTransaction) => void;
}

export const FinanceReviewQueueCard: React.FC<FinanceReviewQueueCardProps> = ({
  transactions,
  isPrivacyHidden,
  onConfirm,
  onPressItem,
}) => {
  const { colors } = useTheme();
  const pending = transactions.filter((t) => !t.category || t.category.toLowerCase() === 'outros').slice(0, 2);
  if (pending.length === 0) return null;

  return (
    <View style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
      <View style={styles.header}>
        <ProtoUiIcon name="error-outline" size={16} color={colors.orange} />
        <Text style={[styles.title, { color: colors.ink }]}>
          Para revisar ({pending.length} {pending.length === 1 ? 'pendente' : 'pendentes'})
        </Text>
      </View>

      {pending.map((tx, idx) => {
        const merchant = cleanMerchantName(tx.description);
        const catLabel = translateCategoryPtBr(tx.category);
        return (
          <View
            key={tx.id}
            style={[
              styles.row,
              idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
            ]}
          >
            <TouchableOpacity style={styles.itemLeft} activeOpacity={0.75} onPress={() => onPressItem(tx)}>
              <MerchantBrandIcon name={merchant} category={catLabel} size={32} />
              <View style={styles.meta}>
                <Text style={[styles.merchant, { color: colors.ink }]} numberOfLines={1}>
                  {merchant}
                </Text>
                <Text style={[styles.amount, { color: colors.muted }]}>
                  {isPrivacyHidden ? '••••' : formatBRL(Math.abs(tx.amount))}
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.chip, { borderColor: colors.hairline, backgroundColor: colors.surf }]}
              onPress={() => onConfirm(tx)}
              accessibilityRole="button"
            >
              <Text style={[styles.chipText, { color: colors.ink }]}>
                Confirmar ({catLabel})
              </Text>
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: 14,
    gap: 8,
    marginTop: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: v5Radii.card,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, gap: 8 },
  itemLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  meta: { flex: 1 },
  merchant: { fontFamily: 'Inter_500Medium', fontSize: 13.5 },
  amount: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 11.5 },
});
