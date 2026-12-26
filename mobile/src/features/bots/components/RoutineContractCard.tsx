import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { RoutineContractBlock } from '../services/routines2Api';

export interface RoutineContractCardProps {
  contract: RoutineContractBlock;
  onActivate: () => void;
  onAdjust: () => void;
}

export function RoutineContractCard({
  contract,
  onActivate,
  onAdjust,
}: RoutineContractCardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.iconBox}>
          <ProtoUiIcon name="file" size={18} color="#2563EB" />
        </View>
        <Text style={styles.kicker}>Contrato da Rotina (Simulação)</Text>
      </View>

      <Text style={styles.title}>{contract.title}</Text>

      <View style={styles.pillsRow}>
        <View style={styles.pill}>
          <Text style={styles.pillText}>{contract.flow_label}</Text>
        </View>
        <View style={styles.pill}>
          <Text style={styles.pillText}>{contract.schedule_label}</Text>
        </View>
        {contract.only_on_change && (
          <View style={styles.pill}>
            <Text style={styles.pillText}>Só se mudar</Text>
          </View>
        )}
      </View>

      <View style={styles.sampleBox}>
        <Text style={styles.sampleText}>{contract.dry_run_summary}</Text>
      </View>

      {contract.clarification_ask ? (
        <Text style={styles.clarify}>{contract.clarification_ask}</Text>
      ) : null}

      <View style={styles.buttonsRow}>
        <TouchableOpacity style={styles.primaryBtn} onPress={onActivate}>
          <Text style={styles.primaryText}>Ativar rotina</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryBtn} onPress={onAdjust}>
          <Text style={styles.secondaryText}>Ajustar</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: { fontSize: 13, fontWeight: '500', color: '#52525B' },
  title: { fontSize: 18, fontWeight: '700', color: '#18181B', marginBottom: 10 },
  pillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  pill: { backgroundColor: '#F4F4F5', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 12, color: '#3F3F46', fontWeight: '500' },
  sampleBox: { backgroundColor: '#F4F4F5', borderRadius: 12, padding: 12, marginBottom: 12 },
  sampleText: { fontSize: 13, color: '#3F3F46', lineHeight: 19 },
  clarify: { fontSize: 13, color: '#B45309', marginBottom: 10 },
  buttonsRow: { flexDirection: 'row', gap: 10 },
  primaryBtn: { flex: 1, backgroundColor: '#18181B', borderRadius: 999, paddingVertical: 11, alignItems: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  secondaryBtn: { flex: 1, backgroundColor: '#F4F4F5', borderRadius: 999, paddingVertical: 11, alignItems: 'center' },
  secondaryText: { color: '#18181B', fontSize: 14, fontWeight: '600' },
});
