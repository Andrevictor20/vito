import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import type { BotAgendaItem, BotFinanceResult } from '../../types/routines';

export const RoutineFinanceWidget: React.FC<{
  finance: BotFinanceResult;
  fallbackSummary?: string;
}> = ({ finance, fallbackSummary }) => {
  const { colors } = useTheme();
  const ratio =
    typeof finance.progress_ratio === 'number'
      ? Math.max(0, Math.min(1, finance.progress_ratio))
      : undefined;

  return (
    <View style={styles.wrap}>
      {!!finance.headline_value && (
        <View style={styles.headlineRow}>
          <View>
            <Text style={[styles.label, { color: colors.muted }]}>
              {finance.headline_label || 'Resumo financeiro'}
            </Text>
            <Text style={[styles.kpiValue, { color: colors.ink }]}>{finance.headline_value}</Text>
          </View>
          {!!finance.limit_label && (
            <Text style={[styles.limitText, { color: colors.muted }]}>{finance.limit_label}</Text>
          )}
        </View>
      )}
      {typeof ratio === 'number' && ratio > 0 && (
        <View style={[styles.progressTrack, { backgroundColor: colors.surf }]}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${Math.round(ratio * 100)}%`,
                backgroundColor: ratio > 0.85 ? colors.red : colors.acc,
              },
            ]}
          />
        </View>
      )}
      {finance.items && finance.items.length > 0 ? (
        <View>
          {finance.items.map((item, idx) => (
            <View
              key={`${item.label}-${idx}`}
              style={[
                styles.metricRow,
                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
              ]}
            >
              <Text style={[styles.metricLabel, { color: colors.muted }]}>
                {item.label}
              </Text>
              <Text style={[styles.metricValue, { color: colors.ink }]}>{item.value}</Text>
            </View>
          ))}
        </View>
      ) : (
        !!fallbackSummary && (
          <Text style={[styles.fallback, { color: colors.ink }]}>{fallbackSummary}</Text>
        )
      )}
    </View>
  );
};

export const RoutineAgendaWidget: React.FC<{
  items: BotAgendaItem[];
  fallbackSummary?: string;
}> = ({ items, fallbackSummary }) => {
  const { colors } = useTheme();
  if (items.length === 0) {
    return (
      <Text style={[styles.fallback, { color: colors.ink }]}>
        {fallbackSummary || 'Nenhum compromisso listado na última execução.'}
      </Text>
    );
  }
  return (
    <View style={styles.wrap}>
      {items.map((item, idx) => (
        <View
          key={`${item.title}-${idx}`}
          style={[
            styles.agendaRow,
            idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
          ]}
        >
          {!!item.time && (
            <View style={[styles.timeBadge, { backgroundColor: colors.blueBg }]}>
              <Text style={[styles.timeText, { color: colors.blue }]}>{item.time}</Text>
            </View>
          )}
          <View style={styles.agendaCol}>
            <Text style={[styles.agendaTitle, { color: colors.ink }]}>{item.title}</Text>
            {!!item.subtitle && (
              <Text style={[styles.agendaSub, { color: colors.muted }]}>{item.subtitle}</Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
};

export const RoutineGeneralWidget: React.FC<{
  summary: string;
  verified: string[];
  actionsDone: string[];
}> = ({ summary, verified, actionsDone }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      {!!summary && <Text style={[styles.fallback, { color: colors.ink }]}>{summary}</Text>}
      {verified.slice(0, 4).map((line, idx) => (
        <View key={`v-${idx}`} style={styles.bulletRow}>
          <ProtoUiIcon name="check-circle" size={14} color={colors.acc} />
          <Text style={[styles.bulletText, { color: colors.muted }]}>{line}</Text>
        </View>
      ))}
      {actionsDone.slice(0, 3).map((line, idx) => (
        <View key={`a-${idx}`} style={styles.bulletRow}>
          <ProtoUiIcon name="bolt" size={14} color={colors.blue} />
          <Text style={[styles.bulletText, { color: colors.ink }]}>{line}</Text>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  headlineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  label: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  kpiValue: { fontFamily: 'Inter_700Bold', fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
  limitText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  progressTrack: { height: 7, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
  metricRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, gap: 10 },
  metricLabel: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13 },
  metricValue: { fontFamily: 'Inter_700Bold', fontSize: 13.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  agendaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  timeBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  timeText: { fontFamily: 'Inter_700Bold', fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  agendaCol: { flex: 1, gap: 2 },
  agendaTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  agendaSub: { fontFamily: 'Inter_400Regular', fontSize: 12.5 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bulletText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  fallback: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20 },
});
