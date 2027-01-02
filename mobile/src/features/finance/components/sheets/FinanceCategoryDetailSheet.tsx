import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import type { CategoryComparisonItem } from '../../utils/financeInsightsEngine';
import { fmtMoneyNum, parseTxDate } from '../../utils/financeProtoFormat';
import { cleanMerchantName } from '../../utils/transactionHygiene';
import { resolveCategoryVisual } from '../shared/FinanceSemanticIcons';

export interface FinanceCategoryDetailSheetProps {
  visible: boolean;
  item: CategoryComparisonItem | null;
  isPrivacyHidden: boolean;
  onClose: () => void;
  onViewInStatement: (category: string) => void;
}

/**
 * FinanceCategoryDetailSheet — painel de detalhe da categoria aberto ao tocar
 * numa categoria do Donut ou da lista: total, variação vs mês anterior,
 * quantidade, média por lançamento, barras comparativas e top 4 maiores gastos.
 */
export const FinanceCategoryDetailSheet: React.FC<FinanceCategoryDetailSheetProps> = ({
  visible,
  item,
  isPrivacyHidden,
  onClose,
  onViewInStatement,
}) => {
  const { colors, isDark } = useTheme();
  if (!item) return null;

  const vis = resolveCategoryVisual(item.category, isDark, 0);
  const maxBar = Math.max(item.currentTotal, item.previousTotal, 1);
  const prevWidth = `${Math.max(4, Math.round((item.previousTotal / maxBar) * 100))}%` as const;
  const curWidth = `${Math.max(4, Math.round((item.currentTotal / maxBar) * 100))}%` as const;

  const now = new Date();
  const curMonthName = now.toLocaleDateString('pt-BR', { month: 'long' });
  const prevMonthName = new Date(now.getFullYear(), now.getMonth() - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={item.category}
      subtitle={`Resumo de ${curMonthName}`}
    >
      <View style={styles.wrap}>
        <Text style={[styles.big, tabularNumbers, { color: colors.ink }]}>
          {fmtMoneyNum(item.currentTotal, isPrivacyHidden)}
        </Text>

        {item.deltaPct !== null ? (
          <Text style={[styles.delta, { color: item.deltaPct > 0 ? colors.red : colors.acc }]}>
            {`${item.deltaPct > 0 ? '▲' : '▼'} ${Math.abs(item.deltaPct)}% vs ${prevMonthName}`}
          </Text>
        ) : item.isUnsafeComparison ? (
          <Text style={[styles.muted, { color: colors.muted }]}>
            Categoria sem comparação automática entre meses.
          </Text>
        ) : null}

        <View style={styles.twoCol}>
          <View style={[styles.statCard, { backgroundColor: colors.bg, borderColor: colors.hairline }]}>
            <Text style={[styles.statLabel, { color: colors.muted }]}>Lançamentos</Text>
            <Text style={[styles.statVal, tabularNumbers, { color: colors.ink }]}>{item.count}</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: colors.bg, borderColor: colors.hairline }]}>
            <Text style={[styles.statLabel, { color: colors.muted }]}>Média</Text>
            <Text style={[styles.statVal, tabularNumbers, { color: colors.ink }]}>
              {fmtMoneyNum(item.average, isPrivacyHidden)}
            </Text>
          </View>
        </View>

        {!item.isUnsafeComparison && item.previousTotal > 0 ? (
          <View style={styles.compareBlock}>
            <View style={styles.barGroup}>
              <Text style={[styles.barLabel, { color: colors.muted }]}>
                {`${prevMonthName}: ${fmtMoneyNum(item.previousTotal, isPrivacyHidden)}`}
              </Text>
              <View style={[styles.track, { backgroundColor: colors.surfaceContainerHighest }]}>
                <View style={[styles.fill, { width: prevWidth, backgroundColor: colors.muted }]} />
              </View>
            </View>
            <View style={styles.barGroup}>
              <Text style={[styles.barLabel, { color: colors.ink }]}>
                {`${curMonthName}: ${fmtMoneyNum(item.currentTotal, isPrivacyHidden)}`}
              </Text>
              <View style={[styles.track, { backgroundColor: colors.surfaceContainerHighest }]}>
                <View style={[styles.fill, { width: curWidth, backgroundColor: vis.color }]} />
              </View>
            </View>
          </View>
        ) : null}

        {item.topTransactions.length > 0 ? (
          <View style={styles.topList}>
            <Text style={[styles.sectionTitle, { color: colors.ink }]}>Maiores gastos</Text>
            {item.topTransactions.map((tx) => {
              const d = parseTxDate(tx);
              const dateStr = d
                ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
                : '';
              return (
                <View key={tx.id} style={[styles.txRow, { borderBottomColor: colors.hairline }]}>
                  <View style={styles.flexOne}>
                    <Text style={[styles.txName, { color: colors.ink }]} numberOfLines={1}>
                      {cleanMerchantName(tx.clean_merchant_name || tx.description)}
                    </Text>
                    {dateStr ? <Text style={[styles.txDate, { color: colors.muted }]}>{dateStr}</Text> : null}
                  </View>
                  <Text style={[styles.txVal, tabularNumbers, { color: colors.ink }]}>
                    {fmtMoneyNum(Math.abs(tx.amount), isPrivacyHidden)}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}

        <Pressable
          onPress={() => {
            onClose();
            onViewInStatement(item.category);
          }}
          accessibilityRole="button"
          style={[styles.cta, { backgroundColor: colors.ink }]}
        >
          <Text style={[styles.ctaText, { color: colors.bg }]}>Ver no extrato</Text>
        </Pressable>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 14, paddingBottom: 8 },
  flexOne: { flex: 1, minWidth: 0 },
  big: { fontFamily: 'Inter_600SemiBold', fontSize: 34, fontWeight: '600', letterSpacing: -0.6 },
  delta: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5, fontWeight: '600', marginTop: -8 },
  muted: { fontFamily: 'Inter_400Regular', fontSize: 13, marginTop: -6 },
  twoCol: { flexDirection: 'row', gap: 10 },
  statCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 4,
  },
  statLabel: { fontFamily: 'Inter_500Medium', fontSize: 12.5 },
  statVal: { fontFamily: 'Inter_600SemiBold', fontSize: 18, fontWeight: '600' },
  compareBlock: { gap: 10, marginTop: 2 },
  barGroup: { gap: 5 },
  barLabel: { fontFamily: 'Inter_500Medium', fontSize: 12.5, textTransform: 'capitalize' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  topList: { gap: 4, marginTop: 4 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600', marginBottom: 4 },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  txName: { fontFamily: 'Inter_500Medium', fontSize: 14 },
  txDate: { fontFamily: 'Inter_400Regular', fontSize: 12, marginTop: 1 },
  txVal: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  cta: {
    marginTop: 6,
    minHeight: 46,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: { fontFamily: 'Inter_600SemiBold', fontSize: 14.5, fontWeight: '600' },
});
