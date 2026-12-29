import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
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
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}>
      <View style={styles.header}>
        <View style={[styles.iconBox, { backgroundColor: colors.blueBg }]}>
          <ProtoUiIcon name="file" size={18} color={colors.blue} />
        </View>
        <Text style={[styles.kicker, { color: colors.muted }]}>Contrato da Rotina (Simulação)</Text>
      </View>

      <Text style={[styles.title, { color: colors.ink }]}>{contract.title}</Text>

      <View style={styles.pillsRow}>
        <View style={[styles.pill, { backgroundColor: colors.surf }]}>
          <Text style={[styles.pillText, { color: colors.ink }]}>{contract.flow_label}</Text>
        </View>
        <View style={[styles.pill, { backgroundColor: colors.surf }]}>
          <Text style={[styles.pillText, { color: colors.ink }]}>{contract.schedule_label}</Text>
        </View>
        {contract.only_on_change && (
          <View style={[styles.pill, { backgroundColor: colors.surf }]}>
            <Text style={[styles.pillText, { color: colors.ink }]}>Só se mudar</Text>
          </View>
        )}
      </View>

      <View style={[styles.sampleBox, { backgroundColor: colors.surf }]}>
        <Text style={[styles.sampleText, { color: colors.ink }]}>{contract.dry_run_summary}</Text>
      </View>

      {contract.clarification_ask ? (
        <Text style={[styles.clarify, { color: colors.accents.amberText }]}>{contract.clarification_ask}</Text>
      ) : null}

      <View style={styles.buttonsRow}>
        <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: colors.ink }]} onPress={onActivate}>
          <Text style={[styles.primaryText, { color: colors.bg }]}>Ativar rotina</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.secondaryBtn, { backgroundColor: colors.surf }]} onPress={onAdjust}>
          <Text style={[styles.secondaryText, { color: colors.ink }]}>Ajustar</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500' },
  title: { fontFamily: 'Inter_700Bold', fontSize: 18, fontWeight: '700', marginBottom: 10 },
  pillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  sampleBox: { borderRadius: 12, padding: 12, marginBottom: 12 },
  sampleText: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  clarify: { fontFamily: 'Inter_400Regular', fontSize: 13, marginBottom: 10 },
  buttonsRow: { flexDirection: 'row', gap: 10 },
  primaryBtn: { flex: 1, borderRadius: 999, paddingVertical: 11, alignItems: 'center' },
  primaryText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  secondaryBtn: { flex: 1, borderRadius: 999, paddingVertical: 11, alignItems: 'center' },
  secondaryText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
});
