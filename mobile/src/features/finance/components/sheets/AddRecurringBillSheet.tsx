import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { useTheme } from '../../../../context/ThemeContext';
import { v5Radii } from '../../../../theme/tokens';
import type { RecurringBillKind } from '../../../../services/recurringBillsApi';

interface AddRecurringBillSheetProps {
  visible: boolean;
  onClose: () => void;
  onSave: (payload: {
    name: string;
    kind: RecurringBillKind;
    expected_amount_cents: number;
    due_day: number;
    is_variable: boolean;
  }) => Promise<void>;
}

const KIND_OPTIONS: Array<{ id: RecurringBillKind; label: string; isVar: boolean }> = [
  { id: 'subscription', label: 'Assinatura', isVar: false },
  { id: 'telecom', label: 'Telefonia e internet', isVar: true },
  { id: 'utility', label: 'Água, luz e casa', isVar: true },
  { id: 'card_bill', label: 'Fatura de cartão', isVar: true },
  { id: 'manual', label: 'Outra conta', isVar: false },
];

const QUICK_PRESETS: Array<{ name: string; kind: RecurringBillKind; isVar: boolean }> = [
  { name: 'Spotify', kind: 'subscription', isVar: false },
  { name: 'Claro', kind: 'telecom', isVar: true },
  { name: 'Nio', kind: 'telecom', isVar: true },
  { name: 'Conta de água', kind: 'utility', isVar: true },
  { name: 'Conta de luz', kind: 'utility', isVar: true },
];

export const AddRecurringBillSheet: React.FC<AddRecurringBillSheetProps> = ({
  visible,
  onClose,
  onSave,
}) => {
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<RecurringBillKind>('subscription');
  const [amountText, setAmountText] = useState('');
  const [dueDayText, setDueDayText] = useState('');
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setName('');
    setAmountText('');
    setDueDayText('');
    setKind('subscription');
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName || saving) return;
    const num = parseFloat(amountText.replace(/\./g, '').replace(',', '.')) || 0;
    const day = Math.min(31, Math.max(1, parseInt(dueDayText, 10) || 10));
    const isVar = KIND_OPTIONS.find((k) => k.id === kind)?.isVar ?? false;
    setSaving(true);
    try {
      await onSave({
        name: cleanName,
        kind,
        expected_amount_cents: Math.round(num * 100),
        due_day: day,
        is_variable: isVar,
      });
      reset();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <VitoSheet visible={visible} onClose={onClose} title="Nova conta fixa">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            <Text style={[styles.label, { color: colors.muted }]}>Atalhos rápidos</Text>
            <View style={styles.chipsWrap}>
              {QUICK_PRESETS.map((p) => (
                <TouchableOpacity
                  key={p.name}
                  style={[styles.presetChip, { backgroundColor: colors.btn, borderColor: colors.line }]}
                  onPress={() => {
                    setName(p.name);
                    setKind(p.kind);
                  }}
                >
                  <Text style={[styles.presetText, { color: colors.ink }]}>{p.name}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: colors.muted }]}>Nome da conta</Text>
              <TextInput
                style={[styles.input, { color: colors.ink, backgroundColor: colors.btn, borderColor: colors.line }]}
                placeholder="Ex.: Spotify, Claro, Água..."
                placeholderTextColor={colors.muted}
                value={name}
                onChangeText={setName}
              />
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: colors.muted }]}>Tipo</Text>
              <View style={styles.chipsWrap}>
                {KIND_OPTIONS.map((opt) => {
                  const active = opt.id === kind;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: active ? colors.ink : colors.btn,
                          borderColor: active ? colors.ink : colors.line,
                        },
                      ]}
                      onPress={() => setKind(opt.id)}
                    >
                      <Text style={[styles.presetText, { color: active ? colors.bg : colors.ink }]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.rowInputs}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={[styles.label, { color: colors.muted }]}>Valor médio (R$)</Text>
                <TextInput
                  style={[styles.input, { color: colors.ink, backgroundColor: colors.btn, borderColor: colors.line }]}
                  placeholder="0,00"
                  placeholderTextColor={colors.muted}
                  keyboardType="decimal-pad"
                  value={amountText}
                  onChangeText={setAmountText}
                />
              </View>
              <View style={{ width: 110, gap: 6 }}>
                <Text style={[styles.label, { color: colors.muted }]}>Dia de venc.</Text>
                <TextInput
                  style={[styles.input, { color: colors.ink, backgroundColor: colors.btn, borderColor: colors.line }]}
                  placeholder="10"
                  placeholderTextColor={colors.muted}
                  keyboardType="number-pad"
                  maxLength={2}
                  value={dueDayText}
                  onChangeText={setDueDayText}
                />
              </View>
            </View>

            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: colors.ink, opacity: !name.trim() || saving ? 0.5 : 1 }]}
              onPress={() => void handleSave()}
              disabled={!name.trim() || saving}
            >
              <Text style={[styles.saveBtnText, { color: colors.bg }]}>
                {saving ? 'Salvando...' : 'Salvar conta fixa'}
              </Text>
            </TouchableOpacity>
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  presetText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontFamily: 'Inter_400Regular', fontSize: 15,
  },
  rowInputs: { flexDirection: 'row', gap: 10 },
  saveBtn: {
    marginTop: 6,
    height: 48,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { fontFamily: 'Inter_700Bold', fontSize: 15, fontWeight: '700' },
});
