import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { Routine2 } from '../services/routines2Api';

export interface RoutineConfigTabProps {
  routine: Routine2;
  budgetSummaryPt: string;
  onQuickCommand: (command: string) => void;
}

function conflictLabel(policy: Routine2['calendar_conflict_policy']): string {
  switch (policy) {
    case 'skip_if_busy':
      return 'Pular se estiver ocupado';
    case 'deliver_normally':
      return 'Avisar mesmo assim';
    default:
      return 'Adiar até ficar livre';
  }
}

function daysLabel(days: string): string {
  switch (days) {
    case 'weekdays':
      return 'Dias úteis';
    case 'weekends':
      return 'Fins de semana';
    case 'daily':
      return 'Todos os dias';
    default:
      return days;
  }
}

export function RoutineConfigTab({
  routine,
  budgetSummaryPt,
  onQuickCommand,
}: RoutineConfigTabProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.container}>
      <View style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}>
        <Text style={[styles.label, { color: colors.muted }]}>Onde avisar</Text>
        <Text style={[styles.value, { color: colors.ink }]}>
          {routine.delivery_channel.toUpperCase()}
          {routine.critical_alarm ? ' · Alarme crítico ativo' : ''}
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}>
        <Text style={[styles.label, { color: colors.muted }]}>Janela ativa</Text>
        <Text style={[styles.value, { color: colors.ink }]}>
          {routine.active_hours_start && routine.active_hours_end
            ? `${routine.active_hours_start}–${routine.active_hours_end}`
            : 'Sem restrição extra'}{' '}
          · {daysLabel(routine.active_days)}
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}>
        <Text style={[styles.label, { color: colors.muted }]}>Se houver evento na agenda</Text>
        <Text style={[styles.value, { color: colors.ink }]}>{conflictLabel(routine.calendar_conflict_policy)}</Text>
      </View>

      <View style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}>
        <Text style={[styles.label, { color: colors.muted }]}>Orçamento & dados antigos</Text>
        <Text style={[styles.value, { color: colors.ink }]}>{budgetSummaryPt}</Text>
        <Text style={[styles.subValue, { color: colors.muted }]}>
          Aviso de fonte parada após {routine.stale_after_hours}h
        </Text>
      </View>

      <View style={styles.quickRow}>
        <TouchableOpacity
          style={[styles.quickChip, { backgroundColor: colors.surf }]}
          onPress={() => onQuickCommand('Pausa até segunda')}
        >
          <Text style={[styles.quickText, { color: colors.ink }]}>Pausar até segunda</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.quickChip, { backgroundColor: colors.surf }]}
          onPress={() => onQuickCommand('Só dias úteis')}
        >
          <Text style={[styles.quickText, { color: colors.ink }]}>Só dias úteis</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.quickChip, { backgroundColor: colors.surf }]}
          onPress={() => onQuickCommand('Se for urgente toca alarme')}
        >
          <Text style={[styles.quickText, { color: colors.ink }]}>Alarme crítico</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  card: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
  },
  label: { fontFamily: 'Inter_500Medium', fontSize: 12, marginBottom: 4, fontWeight: '500' },
  value: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  subValue: { fontFamily: 'Inter_400Regular', fontSize: 12, marginTop: 4 },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  quickChip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  quickText: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500' },
});
