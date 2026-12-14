import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../../context/ThemeContext';
import { dataSync } from '../../../../services/dataSync';
import { api } from '../../../../services/api';

interface SpendingLimitFormSheetProps {
  visible: boolean;
  onClose: () => void;
}

export const SpendingLimitFormSheet: React.FC<SpendingLimitFormSheetProps> = ({ visible, onClose }) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [targetText, setTargetText] = useState('');
  const [rolloverEnabled, setRolloverEnabled] = useState(false);
  const [rolloverMode, setRolloverMode] = useState<'POSITIVE_ONLY' | 'CARRY_BOTH'>('POSITIVE_ONLY');
  const [rolloverCapText, setRolloverCapText] = useState('');
  const [saving, setSaving] = useState(false);

  if (!visible) return null;

  const handleSave = async () => {
    const target = Number(targetText.replace(',', '.')) || 0;
    const cleanTitle = title.trim() || category.trim();
    if (!cleanTitle || target <= 0) return;
    const capVal = Number(rolloverCapText.replace(',', '.'));
    setSaving(true);
    try {
      await api.finance.createLimit({
        scope_type: 'CATEGORY',
        title: cleanTitle,
        category_filter: category.trim() || cleanTitle,
        target_amount: target,
        rollover_enabled: rolloverEnabled,
        rollover_mode: rolloverMode,
        rollover_cap: capVal > 0 ? capVal : undefined,
        is_active: true,
      });
      dataSync.notify('refresh_finance');
      setTitle('');
      setCategory('');
      setTargetText('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity
          activeOpacity={1}
          style={[styles.sheet, { backgroundColor: colors.bg, borderColor: colors.hairline, paddingBottom: Math.max(20, insets.bottom + 12) }]}
        >
          <Text style={[styles.title, { color: colors.ink }]}>Novo limite mensal</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Nome do limite (ex.: Delivery, Manutenção)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
          />
          <TextInput
            value={category}
            onChangeText={setCategory}
            placeholder="Categoria (opcional, ex.: Alimentação)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
          />
          <TextInput
            value={targetText}
            onChangeText={setTargetText}
            keyboardType="decimal-pad"
            placeholder="Teto mensal (R$)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
          />

          <View style={[styles.rollRow, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rollTitle, { color: colors.ink }]}>Acumular saldo entre ciclos (Rollover)</Text>
              <Text style={[styles.rollSub, { color: colors.muted }]}>
                Transporta o que sobrar do mês anterior para o teto atual
              </Text>
            </View>
            <Switch value={rolloverEnabled} onValueChange={setRolloverEnabled} />
          </View>

          {rolloverEnabled && (
            <>
              <View style={styles.chipRow}>
                <TouchableOpacity
                  style={[styles.chip, { backgroundColor: rolloverMode === 'POSITIVE_ONLY' ? colors.ink : colors.surf, borderColor: colors.hairline }]}
                  onPress={() => setRolloverMode('POSITIVE_ONLY')}
                >
                  <Text style={[styles.chipText, { color: rolloverMode === 'POSITIVE_ONLY' ? colors.bg : colors.ink }]}>Só sobra</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.chip, { backgroundColor: rolloverMode === 'CARRY_BOTH' ? colors.ink : colors.surf, borderColor: colors.hairline }]}
                  onPress={() => setRolloverMode('CARRY_BOTH')}
                >
                  <Text style={[styles.chipText, { color: rolloverMode === 'CARRY_BOTH' ? colors.bg : colors.ink }]}>Sobra e déficit</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                value={rolloverCapText}
                onChangeText={setRolloverCapText}
                keyboardType="decimal-pad"
                placeholder="Teto máximo de acúmulo (opcional, R$)"
                placeholderTextColor={colors.muted}
                style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
              />
            </>
          )}

          <TouchableOpacity style={[styles.btn, { backgroundColor: colors.ink }]} disabled={saving} onPress={() => void handleSave()}>
            {saving ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={[styles.btnText, { color: colors.bg }]}>Criar limite</Text>}
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, padding: 20, gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
  input: { height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  rollRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1 },
  rollTitle: { fontSize: 13.5, fontWeight: '600' },
  rollSub: { fontSize: 12, marginTop: 2 },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12.5, fontWeight: '600' },
  btn: { height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 14.5, fontWeight: '700' },
});
