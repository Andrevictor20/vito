import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { RoutineRun } from '../services/routines2Api';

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

export function RoutineOverviewTab({
  runs,
  budgetSummaryPt,
  targetLabel,
  series = [],
  targetValue,
}: RoutineOverviewTabProps) {
  const { colors } = useTheme();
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
      <View style={[styles.chartCard, { backgroundColor: colors.bg, borderColor: colors.line }]}>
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
                            backgroundColor: hit ? colors.acc : colors.line,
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

      <View style={[styles.historyCard, { backgroundColor: colors.bg, borderColor: colors.line }]}>
        <Text style={[styles.sectionTitle, { color: colors.ink }]}>Execuções recentes</Text>
        {runs.length === 0 ? (
          <Text style={[styles.empty, { color: colors.muted }]}>Nenhuma execução registrada ainda.</Text>
        ) : (
          runs.map((run) => (
            <View key={run.id} style={[styles.runRow, { borderBottomColor: colors.line }]}>
              <View style={styles.runLeft}>
                <Text style={[styles.runOutcome, { color: colors.ink }]}>{outcomeLabel(run.outcome)}</Text>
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
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  chartCard: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
  },
  chartHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chartTitle: { fontSize: 15, fontWeight: '600' },
  targetText: { fontSize: 12, fontWeight: '600' },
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
  barLabel: { fontSize: 10, marginTop: 4 },
  budgetText: { fontSize: 13 },
  historyCard: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
  },
  sectionTitle: { fontSize: 15, fontWeight: '600', marginBottom: 8 },
  empty: { fontSize: 13, paddingVertical: 8 },
  runRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  runLeft: { flex: 1 },
  runOutcome: { fontSize: 14, fontWeight: '600' },
  runSummary: { fontSize: 12, marginTop: 2 },
  runTime: { fontSize: 12 },
});
