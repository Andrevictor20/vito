import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { RoutineRun } from '../services/routines2Api';
import { DayRingCard } from './DayRingCard';

export interface RoutineSeriesPoint {
  label: string;
  value: number;
}

export interface RoutineOverviewTabProps {
  runs: RoutineRun[];
  budgetSummaryPt: string;
  targetLabel?: string;
  series?: RoutineSeriesPoint[];
  targetValue?: number;
}

function outcomeLabel(outcome: RoutineRun['outcome']): string {
  switch (outcome) {
    case 'alert_sent':
      return 'Alerta enviado';
    case 'no_change':
      return 'Sem mudanças';
    case 'baseline_created':
      return 'Baseline criado';
    case 'stale_data':
      return 'Sem dados novos';
    case 'budget_capped':
      return 'Limite diário';
    case 'deferred_busy':
      return 'Adiada (reunião)';
    case 'skipped_window':
      return 'Fora da janela';
    case 'approval_requested':
      return 'Aguardando aprovação';
    default:
      return 'Falha';
  }
}

function outcomeDotColor(
  outcome: RoutineRun['outcome'],
  colors: ReturnType<typeof useTheme>['colors'],
): string {
  switch (outcome) {
    case 'alert_sent':
      return colors.acc;
    case 'approval_requested':
      return colors.orange;
    case 'no_change':
    case 'baseline_created':
      return colors.blue;
    case 'stale_data':
    case 'budget_capped':
    case 'deferred_busy':
    case 'skipped_window':
      return colors.muted;
    default:
      return colors.red;
  }
}

function isGoodOutcome(outcome: RoutineRun['outcome']): boolean {
  return outcome === 'alert_sent' || outcome === 'no_change' || outcome === 'baseline_created';
}

function computeRunWeekValues(runs: RoutineRun[]): number[] {
  const now = new Date();
  const todayIdx = (now.getDay() + 6) % 7;
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(now.getDate() - todayIdx);
  return Array.from({ length: 7 }, (_, i) => {
    const start = new Date(monday);
    start.setDate(monday.getDate() + i);
    const end = new Date(start);
    end.setDate(start.getDate() + 1);
    const dayRuns = runs.filter((r) => {
      const t = new Date(r.ran_at).getTime();
      return !Number.isNaN(t) && t >= start.getTime() && t < end.getTime();
    });
    if (dayRuns.length === 0) return 0;
    return dayRuns.filter((r) => isGoodOutcome(r.outcome)).length / dayRuns.length;
  });
}

export const RoutineOverviewTab = React.memo(function RoutineOverviewTab({
  runs,
  budgetSummaryPt,
  targetLabel,
  series = [],
  targetValue,
}: RoutineOverviewTabProps) {
  const { colors } = useTheme();
  const todayStats = useMemo(() => {
    const todayKey = new Date().toDateString();
    const todayRuns = runs.filter((r) => new Date(r.ran_at).toDateString() === todayKey);
    const doneCount = todayRuns.filter((r) => isGoodOutcome(r.outcome)).length;
    return { doneCount, totalCount: todayRuns.length };
  }, [runs]);
  const weekValues = useMemo(() => computeRunWeekValues(runs), [runs]);
  const maxVal = Math.max(
    targetValue ?? 0,
    ...series.map((p) => p.value),
    1,
  );
  const minVal = Math.min(
    targetValue ?? Infinity,
    ...series.map((p) => p.value),
  );
  const range = Math.max(maxVal - (Number.isFinite(minVal) ? minVal : 0), 1);
  const baseMin = Number.isFinite(minVal) ? minVal : 0;
  const targetPct =
    targetValue !== undefined
      ? Math.max(8, Math.min(92, ((targetValue - baseMin) / range) * 100))
      : 50;

  return (
    <View style={styles.container}>
      <DayRingCard
        completed={todayStats.doneCount}
        total={todayStats.totalCount}
        title="Execuções de hoje"
        weekValues={weekValues}
      />
      <View style={[styles.chartCard, { backgroundColor: colors.bg }]}>
        <View style={styles.chartHeader}>
          <Text style={[styles.chartTitle, { color: colors.ink }]}>Acompanhamento</Text>
          {targetLabel ? <Text style={[styles.targetText, { color: colors.accents.emeraldText }]}>Meta: {targetLabel}</Text> : null}
        </View>
        <View style={styles.chartArea}>
          <View style={[styles.targetLine, { bottom: `${targetPct}%`, borderBottomColor: colors.muted }]} />
          {series.length > 0 ? (
            <View style={styles.barsRow}>
              {series.slice(-8).map((pt, idx) => {
                const hPct = Math.max(12, ((pt.value - baseMin) / range) * 100);
                const hit = targetValue !== undefined && pt.value <= targetValue;
                return (
                  <View key={`${pt.label}-${idx}`} style={styles.barCol}>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            height: `${hPct}%`,
                            backgroundColor: hit ? colors.acc : colors.surfaceContainerHigh,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.barLabel, { color: colors.muted }]} numberOfLines={1}>
                      {pt.label}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
        <Text style={[styles.budgetText, { color: colors.muted }]}>{budgetSummaryPt}</Text>
      </View>

      <View style={[styles.historyCard, { backgroundColor: colors.bg }]}>
        <Text style={[styles.sectionTitle, { color: colors.ink }]}>Execuções recentes</Text>
        {runs.length === 0 ? (
          <Text style={[styles.empty, { color: colors.muted }]}>Nenhuma execução registrada ainda.</Text>
        ) : (
          runs.map((run, idx) => (
            <View
              key={run.id}
              style={[
                styles.runRow,
                idx < runs.length - 1 && {
                  borderBottomColor: colors.line,
                  borderBottomWidth: StyleSheet.hairlineWidth,
                },
              ]}
            >
              <View style={styles.runLeft}>
                <View style={styles.runOutcomeRow}>
                  <View
                    style={[
                      styles.runDot,
                      { backgroundColor: outcomeDotColor(run.outcome, colors) },
                    ]}
                  />
                  <Text style={[styles.runOutcome, { color: colors.ink }]}>
                    {outcomeLabel(run.outcome)}
                  </Text>
                </View>
                <Text style={[styles.runSummary, { color: colors.muted }]} numberOfLines={2}>
                  {run.summary}
                </Text>
              </View>
              <Text style={[styles.runTime, { color: colors.muted }]}>
                {new Date(run.ran_at).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
            </View>
          ))
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: { gap: 12 },
  chartCard: {
    borderRadius: 20,
    padding: 16,
  },
  chartHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chartTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  targetText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500', fontVariant: ['tabular-nums'] },
  chartArea: { height: 112, marginVertical: 14, justifyContent: 'flex-end', position: 'relative' },
  targetLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    zIndex: 1,
  },
  barsRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: '100%', gap: 6 },
  barCol: { flex: 1, alignItems: 'center', height: '100%', justifyContent: 'flex-end' },
  barTrack: { flex: 1, width: '70%', justifyContent: 'flex-end' },
  barFill: { width: '100%', borderRadius: 4 },
  barLabel: { fontFamily: 'Inter_400Regular', fontSize: 10, marginTop: 4, fontVariant: ['tabular-nums'] },
  budgetText: { fontFamily: 'Inter_400Regular', fontSize: 13, fontVariant: ['tabular-nums'] },
  historyCard: {
    borderRadius: 20,
    padding: 16,
  },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600', marginBottom: 4 },
  empty: { fontFamily: 'Inter_400Regular', fontSize: 13, paddingVertical: 8 },
  runRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: 10,
  },
  runLeft: { flex: 1 },
  runOutcomeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  runDot: { width: 6, height: 6, borderRadius: 3 },
  runOutcome: { fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
  runSummary: { fontFamily: 'Inter_400Regular', fontSize: 12.5, marginTop: 2, paddingLeft: 12 },
  runTime: { fontFamily: 'Inter_400Regular', fontSize: 12, fontVariant: ['tabular-nums'] },
});
