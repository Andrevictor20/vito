import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers } from '../../../../theme/tokens';
import { useReduceMotion } from '../../../../theme/useReduceMotion';
import type { FinancialSummary } from '../../types/finance';

const MONTH_LABELS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MAX_BAR_HEIGHT = 76;

function fmtMoney(value: number, hidden: boolean): string {
  if (hidden) return 'R$ ••••';
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

interface ProjectionBarProps {
  label: string;
  targetHeight: number;
  index: number;
  isHighlighted: boolean;
  reduceMotion: boolean;
  barColor: string;
  labelColor: string;
}

const ProjectionBar: React.FC<ProjectionBarProps> = ({
  label,
  targetHeight,
  index,
  isHighlighted,
  reduceMotion,
  barColor,
  labelColor,
}) => {
  const height = useSharedValue(reduceMotion ? targetHeight : 8);

  useEffect(() => {
    if (reduceMotion) {
      height.value = targetHeight;
      return;
    }
    height.value = withDelay(
      index * 60,
      withSpring(targetHeight, { damping: 16, stiffness: 140 }),
    );
  }, [height, index, reduceMotion, targetHeight]);

  const animStyle = useAnimatedStyle(() => ({
    height: height.value,
  }));

  return (
    <View style={styles.barCol}>
      <View style={styles.barTrack}>
        <Animated.View
          style={[
            styles.barFill,
            { backgroundColor: barColor },
            animStyle,
          ]}
        />
      </View>
      <Text
        style={[
          styles.barLabel,
          { color: labelColor, fontWeight: isHighlighted ? '600' : '400' },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

export interface FinanceGoalsProjectionProps {
  summary: FinancialSummary;
  isPrivacyHidden: boolean;
}

export const FinanceGoalsProjection: React.FC<FinanceGoalsProjectionProps> = ({
  summary,
  isPrivacyHidden,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();

  const monthlyIncome = summary.month_income ?? 0;
  const monthlyExpenses = summary.month_expenses ?? summary.monthly_spend_actual ?? 0;
  const monthlyBillsAndSpend = monthlyExpenses || summary.open_credit_card_bills || 0;
  const monthlyLeftover = monthlyIncome - monthlyBillsAndSpend;

  const [monthlySave, setMonthlySave] = useState(() =>
    Math.max(0, Math.round((monthlyLeftover > 0 ? monthlyLeftover * 0.5 : 300) / 50) * 50),
  );

  const effectiveSave = Math.max(0, monthlySave);
  const projectedValue = useMemo(() => {
    return effectiveSave * 4;
  }, [effectiveSave]);

  const bars = useMemo(() => {
    const startMonth = new Date().getMonth();
    const maxVal = Math.max(1, effectiveSave * 4);
    return [1, 2, 3, 4].map((step, idx) => {
      const monthIdx = (startMonth + idx) % 12;
      const ratio = (effectiveSave * step) / maxVal;
      return {
        key: `${MONTH_LABELS[monthIdx]}-${idx}`,
        label: MONTH_LABELS[monthIdx],
        targetHeight: Math.max(10, Math.round(MAX_BAR_HEIGHT * ratio)),
        isHighlighted: idx === 3,
      };
    });
  }, [effectiveSave]);

  const rows = [
    { label: 'Entrada prevista', value: monthlyIncome, tone: colors.acc },
    { label: 'Fatura e gastos previstos', value: monthlyBillsAndSpend, tone: colors.ink },
    {
      label: 'Sobra prevista no mês',
      value: monthlyLeftover,
      tone: monthlyLeftover < 0 ? colors.red : colors.ink,
    },
  ];

  return (
    <View style={styles.container}>
      <Text style={[styles.eyebrow, { color: colors.muted }]}>Metas e projeções</Text>
      <Text style={[styles.heroValue, tabularNumbers, { color: colors.ink }]}>
        {fmtMoney(projectedValue, isPrivacyHidden)}
      </Text>

      <View style={styles.chartRow}>
        {bars.map((bar, idx) => (
          <ProjectionBar
            key={bar.key}
            label={bar.label}
            targetHeight={bar.targetHeight}
            index={idx}
            isHighlighted={bar.isHighlighted}
            reduceMotion={reduceMotion}
            barColor={bar.isHighlighted ? colors.ink : colors.surfaceContainerHighest}
            labelColor={bar.isHighlighted ? colors.ink : colors.muted}
          />
        ))}
      </View>

      <View style={styles.rows}>
        {rows.map((row) => (
          <View
            key={row.label}
            style={[styles.summaryRow, { borderBottomColor: colors.hairline }]}
          >
            <Text style={[styles.summaryLabel, { color: colors.muted }]}>{row.label}</Text>
            <Text style={[styles.summaryValue, tabularNumbers, { color: row.tone }]}>
              {fmtMoney(row.value, isPrivacyHidden)}
            </Text>
          </View>
        ))}
      </View>

      <View style={[styles.saveControl, { borderColor: colors.hairline, backgroundColor: colors.surfaceContainerLow }]}>
        <Text style={[styles.saveLabel, { color: colors.muted }]}>Guardar por mês nas metas</Text>
        <View style={styles.saveRow}>
          <Pressable
            onPress={() => setMonthlySave((v) => Math.max(0, v - 100))}
            accessibilityRole="button"
            accessibilityLabel="Diminuir R$ 100"
            style={[styles.saveBtn, { borderColor: colors.line }]}
          >
            <Text style={[styles.saveBtnText, { color: colors.ink }]}>−100</Text>
          </Pressable>
          <Text style={[styles.saveValue, tabularNumbers, { color: colors.ink }]}>
            {fmtMoney(effectiveSave, isPrivacyHidden)}
          </Text>
          <Pressable
            onPress={() => setMonthlySave((v) => v + 100)}
            accessibilityRole="button"
            accessibilityLabel="Aumentar R$ 100"
            style={[styles.saveBtn, { borderColor: colors.line }]}
          >
            <Text style={[styles.saveBtnText, { color: colors.ink }]}>+100</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  eyebrow: {
    fontSize: 13,
    fontWeight: '500',
  },
  heroValue: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 6,
    paddingBottom: 4,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  barTrack: {
    width: '100%',
    height: MAX_BAR_HEIGHT,
    justifyContent: 'flex-end',
  },
  barFill: {
    width: '100%',
    borderRadius: 10,
  },
  barLabel: {
    fontSize: 12,
    textTransform: 'lowercase',
  },
  rows: {
    marginTop: 2,
  },
  summaryRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  summaryLabel: {
    fontSize: 13.5,
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  saveControl: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 8,
  },
  saveLabel: { fontSize: 12.5, fontWeight: '500' },
  saveRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  saveBtn: {
    minHeight: 36,
    minWidth: 58,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  saveBtnText: { fontSize: 13, fontWeight: '600' },
  saveValue: { fontSize: 18, fontWeight: '700' },
});
