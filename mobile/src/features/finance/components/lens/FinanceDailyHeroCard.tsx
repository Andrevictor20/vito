import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { hapticFeedback } from '../../../../theme/motion';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import type { DailyBudgetResult } from '../../utils/financeInsightsEngine';
import { fmtMoneyInt, fmtMoneyNum } from '../../utils/financeProtoFormat';
import { FinanceRollingNumber } from './FinanceRollingNumber';

export interface FinanceDailyHeroCardProps {
  freeBalance: number;
  bankTotal?: number;
  billsTotal?: number;
  dailyBudget: DailyBudgetResult;
  isPrivacyHidden: boolean;
  onChangePayday: (nextDay: number) => void;
}

/**
 * FinanceDailyHeroCard — resposta acionável logo no topo da aba Geral:
 * saldo livre depois das faturas + "Você pode gastar R$ X/dia até o dia Y"
 * com ajuste inline do dia de recebimento.
 */
export const FinanceDailyHeroCard: React.FC<FinanceDailyHeroCardProps> = ({
  freeBalance,
  bankTotal = 0,
  billsTotal = 0,
  dailyBudget,
  isPrivacyHidden,
  onChangePayday,
}) => {
  const { colors } = useTheme();
  const {
    payday,
    daysUntilPayday,
    netAvailable,
    dailyAllowance,
    upcomingNames,
    upcomingBeforePaydayTotal,
  } = dailyBudget;

  const adjustPayday = (delta: number) => {
    const next = Math.min(28, Math.max(1, payday + delta));
    if (next !== payday) {
      hapticFeedback.selection();
      onChangePayday(next);
    }
  };

  const isTight = netAvailable <= 0 || dailyAllowance <= 0;
  const isCaution = !isTight && dailyAllowance < 30;
  const statusColor = isTight ? colors.red : isCaution ? colors.fin : colors.acc;
  const statusBg = isTight
    ? 'rgba(255, 84, 104, 0.14)'
    : isCaution
      ? 'rgba(245, 158, 11, 0.14)'
      : 'rgba(46, 209, 128, 0.14)';
  const statusLabel = isTight ? 'Apertado' : isCaution ? 'Atenção' : 'Folgado';

  const freeSeg = Math.max(0, netAvailable);
  const billsSeg = Math.max(0, billsTotal);
  const fixedSeg = Math.max(0, upcomingBeforePaydayTotal);
  const showBar = !isPrivacyHidden && (bankTotal > 0 || freeSeg + billsSeg + fixedSeg > 0);

  const reservedNote = isPrivacyHidden
    ? 'Valores ocultos'
    : upcomingNames.length > 0
      ? `em ${daysUntilPayday} ${daysUntilPayday === 1 ? 'dia' : 'dias'}, separando ${upcomingNames.slice(0, 2).join(' e ')}${upcomingNames.length > 2 ? ` +${upcomingNames.length - 2}` : ''} (${fmtMoneyNum(upcomingBeforePaydayTotal)})`
      : `em ${daysUntilPayday} ${daysUntilPayday === 1 ? 'dia' : 'dias'}, sem contas fixas previstas antes do salário`;

  return (
    <View style={[styles.hero, { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline }]}>
      <View style={styles.topRow}>
        <Text style={[styles.label, { color: colors.muted }]}>Livre depois das faturas</Text>
        <View style={[styles.statusPill, { backgroundColor: statusBg }]}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text style={[styles.statusText, { color: statusColor }]}>
            {`${statusLabel} · ${daysUntilPayday}d`}
          </Text>
        </View>
      </View>

      <FinanceRollingNumber
        value={freeBalance}
        decimals={2}
        isPrivacyHidden={isPrivacyHidden}
        style={[styles.heroValue, { color: freeBalance < 0 ? colors.red : colors.ink }]}
      />

      {showBar ? (
        <View style={styles.compWrap}>
          <View style={[styles.compBar, { backgroundColor: colors.surfaceContainerHighest }]}>
            {freeSeg > 0 ? <View style={[styles.compSeg, { flex: freeSeg, backgroundColor: colors.acc }]} /> : null}
            {fixedSeg > 0 ? <View style={[styles.compSeg, { flex: fixedSeg, backgroundColor: colors.fin }]} /> : null}
            {billsSeg > 0 ? <View style={[styles.compSeg, { flex: billsSeg, backgroundColor: colors.blue }]} /> : null}
          </View>
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: colors.acc }]} />
              <Text style={[styles.legendText, tabularNumbers, { color: colors.muted }]}>{`Livre ${fmtMoneyInt(freeSeg)}`}</Text>
            </View>
            {fixedSeg > 0 ? (
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: colors.fin }]} />
                <Text style={[styles.legendText, tabularNumbers, { color: colors.muted }]}>{`Fixas ${fmtMoneyInt(fixedSeg)}`}</Text>
              </View>
            ) : null}
            {billsSeg > 0 ? (
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: colors.blue }]} />
                <Text style={[styles.legendText, tabularNumbers, { color: colors.muted }]}>{`Faturas ${fmtMoneyInt(billsSeg)}`}</Text>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

      <View style={styles.dailyRow}>
        <View style={styles.dailyTextCol}>
          <Text style={[styles.dailyLabel, { color: colors.muted }]}>Você pode gastar por dia</Text>
          <Text style={[styles.dailyAmount, tabularNumbers, { color: statusColor }]} numberOfLines={1}>
            {fmtMoneyNum(dailyAllowance, isPrivacyHidden)}
            <Text style={[styles.dailySuffix, { color: colors.muted }]}> /dia</Text>
          </Text>
        </View>

        <View style={[styles.paydayStepper, { backgroundColor: colors.bg, borderColor: colors.hairline }]}>
          <Pressable
            onPress={() => adjustPayday(-1)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Diminuir dia do salário"
            style={({ pressed }) => [styles.stepBtn, { opacity: pressed ? 0.55 : 1 }]}
          >
            <Text style={[styles.stepGlyph, { color: colors.ink }]}>−</Text>
          </Pressable>
          <View style={styles.paydayCenter}>
            <Text style={[styles.paydayCaption, { color: colors.muted }]}>dia</Text>
            <Text style={[styles.paydayValue, tabularNumbers, { color: colors.ink }]}>{payday}</Text>
          </View>
          <Pressable
            onPress={() => adjustPayday(1)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Aumentar dia do salário"
            style={({ pressed }) => [styles.stepBtn, { opacity: pressed ? 0.55 : 1 }]}
          >
            <Text style={[styles.stepGlyph, { color: colors.ink }]}>+</Text>
          </Pressable>
        </View>
      </View>

      <Text style={[styles.footnote, { color: colors.muted }]}>{reservedNote}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  hero: {
    borderRadius: 24,
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: v5Radii.pill,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontFamily: 'Inter_600SemiBold', fontSize: 11.5, fontWeight: '600' },
  compWrap: { gap: 7, marginTop: 4 },
  compBar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 },
  compSeg: { height: 8, borderRadius: 4 },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 7, height: 7, borderRadius: 4 },
  legendText: { fontFamily: 'Inter_500Medium', fontSize: 11.5 },
  stepGlyph: { fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 20, fontWeight: '600' },
  label: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
    fontWeight: '500',
  },
  heroValue: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '600',
    letterSpacing: -0.8,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
  },
  dailyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  dailyTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  dailyLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
  },
  dailyAmount: {
    fontFamily: 'Inter_700Bold',
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  dailySuffix: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    fontWeight: '500',
  },
  paydayStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
    height: 40,
    gap: 2,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paydayCenter: {
    alignItems: 'center',
    minWidth: 28,
  },
  paydayCaption: {
    fontFamily: 'Inter_400Regular',
    fontSize: 9,
    lineHeight: 10,
  },
  paydayValue: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    lineHeight: 16,
    fontWeight: '600',
  },
  footnote: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 2,
  },
});
