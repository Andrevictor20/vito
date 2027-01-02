import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { hapticFeedback } from '../../../../theme/motion';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import type { FinanceTransaction } from '../../types/finance';
import type { CategoryComparisonItem } from '../../utils/financeInsightsEngine';
import { fmtMoneyNum } from '../../utils/financeProtoFormat';
import { resolveCategoryVisual } from '../shared/FinanceSemanticIcons';
import { FinanceLensWeekScrubChart, type WeekSpendDay } from './FinanceLensWeekChart';

export interface FinanceCategoryDonutProps {
  transactions: FinanceTransaction[];
  categoryComparisons: CategoryComparisonItem[];
  freeBalance: number;
  isPrivacyHidden: boolean;
  onSelectDay?: (day: WeekSpendDay | null) => void;
  onOpenCategoryDetail: (item: CategoryComparisonItem) => void;
  onViewAllStatement: () => void;
}

const DONUT_SIZE = 204;
const RADIUS = 74;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * FinanceCategoryDonut — alternador "Ritmo do mês | Categorias" inspirado no protótipo:
 * no modo Ritmo exibe o gráfico interativo de gastos; no modo Categorias exibe
 * Donut SVG tocável + top categorias com variação % vs mês anterior.
 */
export const FinanceCategoryDonut: React.FC<FinanceCategoryDonutProps> = ({
  transactions,
  categoryComparisons,
  freeBalance,
  isPrivacyHidden,
  onSelectDay,
  onOpenCategoryDetail,
  onViewAllStatement,
}) => {
  const { colors, isDark } = useTheme();
  const [mode, setMode] = useState<'ritmo' | 'categorias'>('ritmo');
  const [selectedCat, setSelectedCat] = useState<string | null>(null);

  const totalSpent = useMemo(
    () => categoryComparisons.reduce((s, c) => s + c.currentTotal, 0),
    [categoryComparisons],
  );

  const slices = useMemo(() => {
    if (totalSpent <= 0) return [];
    let accPct = 0;
    return categoryComparisons.slice(0, 6).map((item, idx) => {
      const pct = item.currentTotal / totalSpent;
      const strokeLength = Math.max(0.015, pct - 0.008) * CIRCUMFERENCE;
      const strokeOffset = -accPct * CIRCUMFERENCE;
      accPct += pct;
      return {
        item,
        color: resolveCategoryVisual(item.category, isDark, idx).color,
        strokeLength,
        strokeOffset,
      };
    });
  }, [categoryComparisons, totalSpent, isDark]);

  const activeSlice = slices.find((s) => s.item.category === selectedCat) || null;
  const prevMonthName = useMemo(() => {
    const d = new Date();
    const prev = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    return prev.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  }, []);

  return (
    <View style={styles.wrap}>
      <View style={[styles.segmented, { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline }]}>
        {(['ritmo', 'categorias'] as const).map((k) => {
          const active = mode === k;
          return (
            <Pressable
              key={k}
              onPress={() => {
                hapticFeedback.selection();
                setMode(k);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[
                styles.segBtn,
                active ? { backgroundColor: colors.ink } : null,
              ]}
            >
              <Text style={[styles.segText, { color: active ? colors.bg : colors.muted }]}>
                {k === 'ritmo' ? 'Ritmo do mês' : 'Categorias'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {mode === 'ritmo' ? (
        <FinanceLensWeekScrubChart
          transactions={transactions}
          isPrivacyHidden={isPrivacyHidden}
          freeBalance={freeBalance}
          onSelectDay={onSelectDay}
        />
      ) : categoryComparisons.length === 0 ? (
        <View style={[styles.emptyBox, { borderColor: colors.hairline, backgroundColor: colors.surfaceContainer }]}>
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Ainda não há gastos classificados neste mês.
          </Text>
        </View>
      ) : (
        <View style={styles.catContent}>
          <View style={styles.donutWrap}>
            <Svg width={DONUT_SIZE} height={DONUT_SIZE} viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}>
              <Circle
                cx={DONUT_SIZE / 2}
                cy={DONUT_SIZE / 2}
                r={RADIUS}
                stroke={colors.surfaceContainerHighest}
                strokeWidth={18}
                fill="none"
              />
              {slices.map((s) => {
                const isSel = selectedCat === s.item.category;
                const dimmed = selectedCat !== null && !isSel;
                return (
                  <Circle
                    key={s.item.category}
                    cx={DONUT_SIZE / 2}
                    cy={DONUT_SIZE / 2}
                    r={RADIUS}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={isSel ? 26 : 18}
                    strokeOpacity={dimmed ? 0.32 : 1}
                    strokeDasharray={`${s.strokeLength} ${CIRCUMFERENCE}`}
                    strokeDashoffset={s.strokeOffset}
                    rotation={-90}
                    origin={`${DONUT_SIZE / 2}, ${DONUT_SIZE / 2}`}
                    onPress={() => {
                      hapticFeedback.selection();
                      setSelectedCat((prev) => (prev === s.item.category ? null : s.item.category));
                    }}
                  />
                );
              })}
            </Svg>

            <Pressable
              style={styles.donutCenter}
              onPress={() => {
                if (activeSlice) {
                  hapticFeedback.selection();
                  onOpenCategoryDetail(activeSlice.item);
                }
              }}
              accessibilityRole={activeSlice ? 'button' : 'text'}
            >
              <Text style={[styles.donutHint, { color: colors.muted }]} numberOfLines={1}>
                {activeSlice ? activeSlice.item.category : 'Total do mês'}
              </Text>
              <Text style={[styles.donutVal, tabularNumbers, { color: colors.ink }]} numberOfLines={1}>
                {fmtMoneyNum(activeSlice ? activeSlice.item.currentTotal : totalSpent, isPrivacyHidden)}
              </Text>
              {activeSlice ? (
                <Text style={[styles.donutMore, { color: colors.acc }]}>ver detalhes ›</Text>
              ) : (
                <Text style={[styles.donutMore, { color: colors.muted }]}>toque numa fatia</Text>
              )}
            </Pressable>
          </View>

          <View style={styles.catList}>
            {categoryComparisons.slice(0, 5).map((item, idx) => {
              const vis = resolveCategoryVisual(item.category, isDark, idx);
              const delta = item.deltaPct;
              return (
                <Pressable
                  key={item.category}
                  onPress={() => {
                    hapticFeedback.selection();
                    onOpenCategoryDetail(item);
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.catRow,
                    { borderBottomColor: colors.hairline, opacity: pressed ? 0.72 : 1 },
                  ]}
                >
                  <View style={[styles.catDot, { backgroundColor: vis.color }]} />
                  <View style={styles.flexOne}>
                    <Text style={[styles.catName, { color: colors.ink }]} numberOfLines={1}>
                      {item.category}
                    </Text>
                    <Text style={[styles.catSub, { color: colors.muted }]} numberOfLines={1}>
                      {delta !== null ? (
                        <Text style={{ color: delta > 0 ? colors.red : colors.acc }}>
                          {`${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)}% vs ${prevMonthName}`}
                        </Text>
                      ) : item.isUnsafeComparison ? (
                        `${item.count} mov. (sem comparação)`
                      ) : (
                        `${item.count} ${item.count === 1 ? 'lançamento' : 'lançamentos'}`
                      )}
                    </Text>
                  </View>
                  <Text style={[styles.catAmount, tabularNumbers, { color: colors.ink }]}>
                    {fmtMoneyNum(item.currentTotal, isPrivacyHidden)}
                  </Text>
                  <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={onViewAllStatement}
            accessibilityRole="button"
            style={[styles.allBtn, { borderColor: colors.hairline, backgroundColor: colors.surfaceContainer }]}
          >
            <Text style={[styles.allBtnText, { color: colors.ink }]}>Ver todos os lançamentos</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  flexOne: { flex: 1, minWidth: 0 },
  segmented: {
    flexDirection: 'row',
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 4,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13.5,
    fontWeight: '600',
  },
  emptyBox: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
  },
  catContent: { gap: 14 },
  donutWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    paddingVertical: 6,
  },
  donutCenter: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  donutHint: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11.5,
    textAlign: 'center',
  },
  donutVal: {
    fontFamily: 'Inter_700Bold',
    fontSize: 17,
    fontWeight: '700',
  },
  donutMore: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    fontWeight: '600',
  },
  catList: { gap: 2 },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 54,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  catDot: { width: 12, height: 12, borderRadius: 6 },
  catName: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    fontWeight: '600',
  },
  catSub: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
    marginTop: 1,
  },
  catAmount: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14.5,
    fontWeight: '600',
  },
  allBtn: {
    minHeight: 44,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  allBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13.5,
    fontWeight: '600',
  },
});
