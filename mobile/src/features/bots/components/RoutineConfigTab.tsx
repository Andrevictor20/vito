import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.label}>Onde avisar</Text>
        <Text style={styles.value}>
          {routine.delivery_channel.toUpperCase()}
          {routine.critical_alarm ? ' · Alarme crítico ativo' : ''}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Janela ativa</Text>
        <Text style={styles.value}>
          {routine.active_hours_start && routine.active_hours_end
            ? `${routine.active_hours_start}–${routine.active_hours_end}`
            : 'Sem restrição extra'}{' '}
          · {daysLabel(routine.active_days)}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Se houver evento na agenda</Text>
        <Text style={styles.value}>{conflictLabel(routine.calendar_conflict_policy)}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Orçamento & dados antigos</Text>
        <Text style={styles.value}>{budgetSummaryPt}</Text>
        <Text style={styles.subValue}>
          Aviso de fonte parada após {routine.stale_after_hours}h
        </Text>
      </View>

      <View style={styles.quickRow}>
        <TouchableOpacity
          style={styles.quickChip}
          onPress={() => onQuickCommand('Pausa até segunda')}
        >
          <Text style={styles.quickText}>Pausar até segunda</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.quickChip}
          onPress={() => onQuickCommand('Só dias úteis')}
        >
          <Text style={styles.quickText}>Só dias úteis</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.quickChip}
          onPress={() => onQuickCommand('Se for urgente toca alarme')}
        >
          <Text style={styles.quickText}>Alarme crítico</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  label: { fontSize: 12, color: '#71717A', marginBottom: 4, fontWeight: '500' },
  value: { fontSize: 15, color: '#18181B', fontWeight: '600' },
  subValue: { fontSize: 12, color: '#52525B', marginTop: 4 },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  quickChip: { backgroundColor: '#EFEFF1', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  quickText: { fontSize: 13, color: '#18181B', fontWeight: '500' },
});
