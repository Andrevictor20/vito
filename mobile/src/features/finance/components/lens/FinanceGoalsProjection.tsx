import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { VitoMascot } from '../../../../components/common/VitoMascot';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers } from '../../../../theme/tokens';
import { useReduceMotion } from '../../../../theme/useReduceMotion';
import type { FinancialSummary } from '../../types/finance';
import {
  MONTHS_FULL_PT,
  MONTHS_SHORT_PT,
  fmtMoneyInt,
} from '../../utils/financeProtoFormat';
import { FinanceSheetKV, FinanceSlider } from './FinanceProtoPrimitives';

const MAX_BAR_HEIGHT = 82;

interface ProjectionBarProps {
  label: string;
  valueLabel: string;
  targetHeight: number;
  index: number;
  isHighlighted: boolean;
  reduceMotion: boolean;
  barColor: string;
  labelColor: string;
  valColor: string;
}

const ProjectionBar: React.FC<ProjectionBarProps> = ({
  label,
  valueLabel,
  targetHeight,
  index,
  isHighlighted,
  reduceMotion,
  barColor,
  labelColor,
  valColor,
}) => {
  const height = useSharedValue(reduceMotion ? targetHeight : 14);

  useEffect(() => {
    if (reduceMotion) {
      height.value = targetHeight;
      return;
    }
    height.value = withDelay(
      index * 55,
      withSpring(targetHeight, { damping: 16, stiffness: 140 }),
    );
  }, [height, index, reduceMotion, targetHeight]);

  const animStyle = useAnimatedStyle(() => ({
    height: height.value,
  }));

  return (
    <View style={styles.barCol}>
      <Text style={[styles.barValue, tabularNumbers, { color: valColor }]} numberOfLines={1}>
        {valueLabel}
      </Text>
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
          { color: labelColor, fontWeight: isHighlighted ? '600' : '600' },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

export interface FinanceGoalsProjectionProps {
  summary: FinancialSummary;
  freeBalance: number;
  defaultMonthlySave?: number;
  isPrivacyHidden: boolean;
}

export const FinanceGoalsProjection: React.FC<FinanceGoalsProjectionProps> = ({
  summary,
  freeBalance,
  defaultMonthlySave,
  isPrivacyHidden,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();

  const monthlyIncome = summary.month_income ?? 0;
  const monthlyExpenses = summary.month_expenses ?? summary.monthly_spend_actual ?? 0;
  const monthlyBillsAndSpend = monthlyExpenses || summary.open_credit_card_bills || 0;
  const monthlySurplus = monthlyIncome - monthlyBillsAndSpend;

  const initialSave = useMemo(() => {
    if (typeof defaultMonthlySave === 'number' && defaultMonthlySave > 0) {
      return Math.round(defaultMonthlySave / 50) * 50;
    }
    if (monthlySurplus > 0) {
      return Math.max(50, Math.round((monthlySurplus * 0.35) / 50) * 50);
    }
    return 0;
  }, [defaultMonthlySave, monthlySurplus]);

  const [monthlySave, setMonthlySave] = useState(initialSave);

  useEffect(() => {
    if (typeof defaultMonthlySave === 'number' && defaultMonthlySave > 0) {
      setMonthlySave(Math.round(defaultMonthlySave / 50) * 50);
    }
  }, [defaultMonthlySave]);

  const effectiveSave = Math.max(0, monthlySave);
  const netGrowthPerMonth = monthlySurplus - effectiveSave;
  const sliderMax = Math.max(2000, Math.ceil(Math.max(monthlySurplus, effectiveSave) / 100) * 100);

  const now = new Date();
  const curMonth = now.getMonth();
  const nextMonthName = MONTHS_FULL_PT[(curMonth + 1) % 12].toLowerCase();
  const horizonMonthName = MONTHS_FULL_PT[(curMonth + 3) % 12].toLowerCase();

  const points = useMemo(() => {
    return [0, 1, 2, 3].map((step) => ({
      short: MONTHS_SHORT_PT[(curMonth + step) % 12],
      amount: freeBalance + netGrowthPerMonth * step,
      isHighlighted: step === 3,
    }));
  }, [curMonth, freeBalance, netGrowthPerMonth]);

  const bars = useMemo(() => {
    const vals = points.map((p) => p.amount);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const range = Math.max(1, max - min);
    return points.map((p) => {
      const ratio = (p.amount - min) / range;
      return {
        ...p,
        targetHeight: Math.round(22 + (MAX_BAR_HEIGHT - 22) * ratio),
      };
    });
  }, [points]);

  const projectedEnd = points[3]?.amount ?? freeBalance;
  const billSharePct = monthlyIncome > 0
    ? Math.round((monthlyBillsAndSpend / monthlyIncome) * 100)
    : 0;

  return (
    <View style={styles.container}>
      <View style={styles.finPlain}>
        <Text style={[styles.eyebrow, { color: colors.muted }]}>
          {`Metas e projeções · saldo livre no fim de ${horizonMonthName}`}
        </Text>
        <Text style={[styles.heroValue, tabularNumbers, { color: colors.ink }]} numberOfLines={1}>
          {fmtMoneyInt(projectedEnd, isPrivacyHidden)}
        </Text>
        <Text style={[styles.note, { color: colors.muted }]}>
          {isPrivacyHidden
            ? 'Valores ocultos'
            : `Guardando ${fmtMoneyInt(effectiveSave)}/mês nas metas, o saldo livre ${
                netGrowthPerMonth >= 0
                  ? `cresce ${fmtMoneyInt(netGrowthPerMonth)}/mês`
                  : `cai ${fmtMoneyInt(-netGrowthPerMonth)}/mês`
              }`}
        </Text>
      </View>

      <View style={styles.chartRow}>
        {bars.map((bar, idx) => (
          <ProjectionBar
            key={`${bar.short}-${idx}`}
            label={bar.short}
            valueLabel={fmtMoneyInt(bar.amount, isPrivacyHidden)}
            targetHeight={bar.targetHeight}
            index={idx}
            isHighlighted={bar.isHighlighted}
            reduceMotion={reduceMotion}
            barColor={bar.isHighlighted ? colors.ink : colors.surfaceContainerHighest}
            labelColor={bar.isHighlighted ? colors.ink : colors.muted}
            valColor={bar.isHighlighted ? colors.ink : colors.muted}
          />
        ))}
      </View>

      <View style={styles.rangeHead}>
        <Text style={[styles.rangeLabel, { color: colors.muted }]}>Guardar por mês nas metas</Text>
        <Text style={[styles.rangeVal, tabularNumbers, { color: colors.ink }]}>
          {fmtMoneyInt(effectiveSave, isPrivacyHidden)}
        </Text>
      </View>
      <FinanceSlider
        value={effectiveSave}
        min={0}
        max={sliderMax}
        step={50}
        onChange={setMonthlySave}
        accessibilityLabel="Quanto guardar por mês nas metas, em reais"
      />

      <View style={styles.kvGroup}>
        <FinanceSheetKV
          isFirst
          label={`Entrada prevista em ${nextMonthName}`}
          value={fmtMoneyInt(monthlyIncome, isPrivacyHidden)}
        />
        <FinanceSheetKV
          label="Fatura e gastos previstos"
          value={isPrivacyHidden ? 'R$ ••••' : `−${fmtMoneyInt(monthlyBillsAndSpend)}`}
        />
        <FinanceSheetKV
          label="Sobra prevista no mês"
          value={fmtMoneyInt(monthlySurplus, isPrivacyHidden)}
          valueColor={monthlySurplus < 0 ? colors.red : colors.ink}
        />
      </View>

      <View style={styles.recapLine}>
        <VitoMascot size={34} state="idle" animated />
        <Text style={[styles.recapText, { color: colors.muted }]}>
          {monthlyIncome > 0 ? (
            <>
              {`A fatura e gastos de ${nextMonthName} consomem `}
              <Text style={[styles.recapStrong, { color: colors.ink }]}>{`${billSharePct}% da entrada.`}</Text>
              {netGrowthPerMonth >= 0
                ? ' No ritmo atual, as metas andam sem apertar o mês.'
                : ' Ajuste o aporte acima se quiser manter o saldo livre subindo.'}
            </>
          ) : (
            'Conecte suas contas ou registre suas entradas para simular a sobra mensal automaticamente.'
          )}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 10 },
  finPlain: { paddingHorizontal: 2, gap: 4 },
  eyebrow: { fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
  heroValue: {
    fontFamily: 'Inter_500Medium',
    fontSize: 40,
    lineHeight: 44,
    fontWeight: '500',
    letterSpacing: -1.1,
  },
  note: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 19, fontWeight: '500' },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 10,
    height: 128,
    marginTop: 8,
  },
  barCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
  },
  barValue: { fontFamily: 'Inter_600SemiBold', fontSize: 11.5, fontWeight: '600', marginBottom: 6 },
  barTrack: {
    width: '100%',
    maxWidth: 46,
    height: MAX_BAR_HEIGHT,
    justifyContent: 'flex-end',
  },
  barFill: {
    width: '100%',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  barLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, marginTop: 7, textTransform: 'lowercase' },
  rangeHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginTop: 8 },
  rangeLabel: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
  rangeVal: { fontFamily: 'Inter_600SemiBold', fontSize: 18, fontWeight: '600' },
  kvGroup: { marginTop: 2 },
  recapLine: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  recapText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, fontWeight: '500' },
  recapStrong: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
});
