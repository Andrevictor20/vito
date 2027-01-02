import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VitoEmptyState } from '../../../../components/ui';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import type { FinancialSummary } from '../../types/finance';
import {
  fmtMoneyInt,
  fmtMoneyNum,
  formatPctWidth,
  goalArrivalEstimate,
} from '../../utils/financeProtoFormat';
import { FinanceGoalsProjection } from './FinanceGoalsProjection';

export interface LensGoalRowItem {
  id: string;
  title: string;
  current: number;
  target: number;
  monthlyContribution: number;
  deadlineDate?: string;
}

export interface FinanceGoalsTabProps {
  summary: FinancialSummary;
  goals: LensGoalRowItem[];
  freeBalance: number;
  isPrivacyHidden: boolean;
  onSelectGoal: (goal: LensGoalRowItem) => void;
  onOpenNewGoal: () => void;
}

export const FinanceGoalsTab: React.FC<FinanceGoalsTabProps> = ({
  summary,
  goals,
  freeBalance,
  isPrivacyHidden,
  onSelectGoal,
  onOpenNewGoal,
}) => {
  const { colors } = useTheme();
  const totalSaved = useMemo(() => goals.reduce((s, g) => s + g.current, 0), [goals]);

  return (
    <View style={styles.section}>
      <FinanceGoalsProjection
        summary={summary}
        freeBalance={freeBalance}
        defaultMonthlySave={goals.reduce((s, g) => s + g.monthlyContribution, 0) || undefined}
        isPrivacyHidden={isPrivacyHidden}
      />

      <View style={styles.sectionHead}>
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>Suas metas</Text>
        <Text style={[styles.sectionTotal, tabularNumbers, { color: colors.ink }]}>
          {`${fmtMoneyInt(totalSaved, isPrivacyHidden)} guardados`}
        </Text>
      </View>

      {goals.length === 0 ? (
        <VitoEmptyState
          title="Nenhuma meta criada ainda"
          subtitle="Crie uma meta para acompanhar quanto falta e quando você chega lá."
          actionLabel="Nova meta"
          onAction={onOpenNewGoal}
        />
      ) : (
        <View>
          {goals.map((goal, idx) => {
            const pct = goal.target > 0 ? Math.min(100, (goal.current / goal.target) * 100) : 0;
            const remaining = Math.max(0, goal.target - goal.current);
            const arrival = goalArrivalEstimate(goal.current, goal.target, goal.monthlyContribution);
            const iconColor = idx % 2 === 0 ? colors.acc : colors.blue;
            const iconBg = idx % 2 === 0 ? colors.greenBg : colors.blueBg;

            return (
              <Pressable
                key={goal.id}
                onPress={() => onSelectGoal(goal)}
                accessibilityRole="button"
                accessibilityLabel={`Meta ${goal.title}: ${fmtMoneyNum(goal.current)} de ${fmtMoneyNum(goal.target)}, ${Math.round(pct)}%. Toque para ajustar.`}
                style={({ pressed }) => [
                  styles.goalRow,
                  { borderTopColor: colors.hairline, opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <View style={styles.grTop}>
                  <View style={[styles.tile, { backgroundColor: iconBg }]}>
                    <ProtoUiIcon name="track-changes" size={20} color={iconColor} />
                  </View>
                  <View style={styles.flexOne}>
                    <Text style={[styles.goalTitle, { color: colors.ink }]} numberOfLines={1}>
                      {goal.title}
                    </Text>
                    <Text style={[styles.goalSub, tabularNumbers, { color: colors.muted }]}>
                      {isPrivacyHidden
                        ? 'Valores ocultos'
                        : `${fmtMoneyInt(goal.current)} de ${fmtMoneyInt(goal.target)}`}
                    </Text>
                  </View>
                  <Text style={[styles.goalPct, tabularNumbers, { color: colors.ink }]}>
                    {`${Math.round(pct)}%`}
                  </Text>
                </View>

                <View style={[styles.pbar, { backgroundColor: colors.surfaceContainerHighest }]}>
                  <View style={[styles.pbarFill, { width: formatPctWidth(pct), backgroundColor: colors.acc }]} />
                </View>

                <Text style={[styles.grFoot, tabularNumbers, { color: colors.muted }]}>
                  {isPrivacyHidden ? (
                    'Aporte protegido'
                  ) : (
                    <>
                      faltam <Text style={[styles.grBold, { color: colors.ink }]}>{fmtMoneyInt(remaining)}</Text>
                      {' · guardando '}
                      <Text style={[styles.grBold, { color: colors.ink }]}>
                        {`${fmtMoneyInt(goal.monthlyContribution)}/mês`}
                      </Text>
                      {' · chega em '}
                      <Text style={[styles.grBold, { color: colors.ink }]}>{arrival.label}</Text>
                    </>
                  )}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {goals.length > 0 ? (
        <View style={styles.fabRow}>
          <Pressable
            onPress={onOpenNewGoal}
            accessibilityRole="button"
            style={[styles.ghostBtn, { backgroundColor: colors.surfaceContainer }]}
          >
            <ProtoUiIcon name="add" size={18} color={colors.ink} />
            <Text style={[styles.ghostText, { color: colors.ink }]}>Nova meta</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  section: { gap: 12 },
  flexOne: { flex: 1, minWidth: 0 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingHorizontal: 2,
  },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  sectionTotal: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  goalRow: {
    paddingVertical: 14,
    paddingHorizontal: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  grTop: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  tile: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  goalTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600' },
  goalSub: { fontFamily: 'Inter_500Medium', fontSize: 13, marginTop: 2 },
  goalPct: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600' },
  pbar: { height: 6, borderRadius: 999, overflow: 'hidden', marginTop: 10 },
  pbarFill: { height: 6, borderRadius: 999 },
  grFoot: { fontFamily: 'Inter_500Medium', fontSize: 12.5, lineHeight: 18, marginTop: 9 },
  grBold: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  fabRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4 },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: v5Radii.pill,
  },
  ghostText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
});
