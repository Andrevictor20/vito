import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../../context/ThemeContext';
import { dataSync } from '../../../../services/dataSync';
import { api } from '../../../../services/api';
import { formatBRL } from '../../utils/financeHelpers';
import type { FinanceTransaction } from '../../types/finance';

interface TransactionSplitSheetProps {
  visible: boolean;
  transaction: FinanceTransaction | null;
  onClose: () => void;
}

interface SplitRow {
  category: string;
  amountText: string;
}

export const TransactionSplitSheet: React.FC<TransactionSplitSheetProps> = ({
  visible,
  transaction,
  onClose,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<SplitRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const totalAbs = transaction ? Math.abs(transaction.amount) : 0;

  useEffect(() => {
    if (!visible || !transaction) return;
    setErr('');
    const half = (totalAbs / 2).toFixed(2);
    const rest = (totalAbs - Number(half)).toFixed(2);
    setRows([
      { category: transaction.category || 'Mercado', amountText: half },
      { category: 'Casa', amountText: rest },
    ]);
  }, [visible, transaction, totalAbs]);

  if (!visible || !transaction) return null;

  const parsedSum = rows.reduce((acc, r) => acc + (Number(r.amountText.replace(',', '.')) || 0), 0);
  const diff = Math.round((totalAbs - parsedSum) * 100) / 100;

  const handleSave = async () => {
    if (Math.abs(diff) > 0.01) {
      setErr(`A soma deve ser exata (${formatBRL(totalAbs)}). Diferença: ${formatBRL(diff)}`);
      return;
    }
    const payload = rows
      .map((r) => ({ category: r.category.trim(), amount: Number(r.amountText.replace(',', '.')) || 0 }))
      .filter((r) => r.category && r.amount > 0);
    if (payload.length < 2) {
      setErr('Informe pelo menos 2 categorias válidas.');
      return;
    }
    setSaving(true);
    setErr('');
    try {
      await api.finance.putTransactionSplits(transaction.id, payload);
      dataSync.notify('refresh_finance');
      onClose();
    } catch {
      setErr('Não foi possível salvar a divisão.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity
          activeOpacity={1}
          style={[
            styles.sheet,
            { backgroundColor: colors.bg, borderColor: colors.hairline, paddingBottom: Math.max(20, insets.bottom + 12) },
          ]}
        >
          <Text style={[styles.title, { color: colors.ink }]}>Dividir categoria</Text>
          <Text style={[styles.sub, { color: colors.muted }]}>
            Total original: {formatBRL(totalAbs)} · Restante: {formatBRL(diff)}
          </Text>

          <ScrollView style={{ maxHeight: 240 }}>
            {rows.map((r, idx) => (
              <View key={idx} style={styles.row}>
                <TextInput
                  value={r.category}
                  onChangeText={(txt) =>
                    setRows((prev) => prev.map((it, i) => (i === idx ? { ...it, category: txt } : it)))
                  }
                  placeholder="Categoria"
                  placeholderTextColor={colors.muted}
                  style={[styles.catInput, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
                />
                <TextInput
                  value={r.amountText}
                  onChangeText={(txt) =>
                    setRows((prev) => prev.map((it, i) => (i === idx ? { ...it, amountText: txt } : it)))
                  }
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={colors.muted}
                  style={[styles.amtInput, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
                />
              </View>
            ))}
          </ScrollView>

          <TouchableOpacity
            style={[styles.addBtn, { borderColor: colors.hairline }]}
            onPress={() => setRows((prev) => [...prev, { category: '', amountText: diff > 0 ? diff.toFixed(2) : '' }])}
          >
            <Text style={[styles.addBtnText, { color: colors.ink }]}>+ Adicionar linha</Text>
          </TouchableOpacity>

          {!!err && <Text style={[styles.err, { color: colors.red }]}>{err}</Text>}

          <TouchableOpacity
            style={[styles.saveBtn, { backgroundColor: colors.ink }]}
            disabled={saving}
            onPress={() => void handleSave()}
          >
            {saving ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={[styles.saveText, { color: colors.bg }]}>Salvar divisão</Text>}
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
  sub: { fontSize: 13 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  catInput: { flex: 1.5, height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  amtInput: { flex: 1, height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  addBtn: { height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  addBtnText: { fontSize: 13, fontWeight: '600' },
  err: { fontSize: 12.5, fontWeight: '600' },
  saveBtn: { height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontSize: 14.5, fontWeight: '700' },
});
