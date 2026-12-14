import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
import type { FinanceAccount } from '../../types/finance';

interface ManualWalletFormSheetProps {
  visible: boolean;
  onClose: () => void;
}

const SUBTYPES: ReadonlyArray<{ key: 'MEAL_VOUCHER' | 'FOOD_VOUCHER' | 'CASH'; label: string }> = [
  { key: 'MEAL_VOUCHER', label: 'VR (Refeição)' },
  { key: 'FOOD_VOUCHER', label: 'VA (Alimentação)' },
  { key: 'CASH', label: 'Dinheiro' },
];

export const ManualWalletFormSheet: React.FC<ManualWalletFormSheetProps> = ({ visible, onClose }) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [subtype, setSubtype] = useState<'MEAL_VOUCHER' | 'FOOD_VOUCHER' | 'CASH'>('MEAL_VOUCHER');
  const [name, setName] = useState('');
  const [balanceText, setBalanceText] = useState('');
  const [saving, setSaving] = useState(false);

  if (!visible) return null;

  const handleSave = async () => {
    const cleanName = name.trim() || (subtype === 'CASH' ? 'Carteira em Dinheiro' : subtype === 'MEAL_VOUCHER' ? 'VR' : 'VA');
    const bal = Number(balanceText.replace(',', '.')) || 0;
    setSaving(true);
    try {
      await api.finance.upsertManualAccount({
        name: cleanName,
        account_subtype: subtype,
        brand_key: cleanName,
        balance: bal,
      });
      dataSync.notify('refresh_finance');
      setName('');
      setBalanceText('');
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
          <Text style={[styles.title, { color: colors.ink }]}>Nova carteira manual</Text>
          <View style={styles.chipRow}>
            {SUBTYPES.map((st) => {
              const active = subtype === st.key;
              return (
                <TouchableOpacity
                  key={st.key}
                  style={[styles.chip, { backgroundColor: active ? colors.ink : colors.surf, borderColor: colors.hairline }]}
                  onPress={() => setSubtype(st.key)}
                >
                  <Text style={[styles.chipText, { color: active ? colors.bg : colors.ink }]}>{st.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Nome (ex.: VR Flash, Caju, Dinheiro)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
          />
          <TextInput
            value={balanceText}
            onChangeText={setBalanceText}
            keyboardType="decimal-pad"
            placeholder="Saldo inicial (R$)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
          />
          <TouchableOpacity style={[styles.btn, { backgroundColor: colors.ink }]} disabled={saving} onPress={() => void handleSave()}>
            {saving ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={[styles.btnText, { color: colors.bg }]}>Criar carteira</Text>}
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};

interface QuickManualExpenseSheetProps {
  visible: boolean;
  accounts: FinanceAccount[];
  onClose: () => void;
}

export const QuickManualExpenseSheet: React.FC<QuickManualExpenseSheetProps> = ({
  visible,
  accounts,
  onClose,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const manualAccounts = accounts.filter((a) => a.source === 'MANUAL');
  const pool = manualAccounts.length > 0 ? manualAccounts : accounts.filter((a) => a.account_type === 'BANK');
  const [accountId, setAccountId] = useState(pool[0]?.id || '');
  const [desc, setDesc] = useState('');
  const [amountText, setAmountText] = useState('');
  const [category, setCategory] = useState('Alimentação');
  const [saving, setSaving] = useState(false);

  if (!visible) return null;

  const effectiveAccId = accountId || pool[0]?.id || '';

  const handleSave = async () => {
    const amt = Number(amountText.replace(',', '.')) || 0;
    if (!effectiveAccId || !desc.trim() || amt <= 0) return;
    setSaving(true);
    try {
      await api.finance.createManualTransaction({
        account_id: effectiveAccId,
        description: desc.trim(),
        amount: amt,
        transaction_type: 'DEBIT',
        category: category.trim() || 'Alimentação',
      });
      dataSync.notify('refresh_finance');
      setDesc('');
      setAmountText('');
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
          <Text style={[styles.title, { color: colors.ink }]}>Gasto manual</Text>
          <View style={styles.chipRow}>
            {pool.slice(0, 4).map((acc) => {
              const active = effectiveAccId === acc.id;
              return (
                <TouchableOpacity
                  key={acc.id}
                  style={[styles.chip, { backgroundColor: active ? colors.ink : colors.surf, borderColor: colors.hairline }]}
                  onPress={() => setAccountId(acc.id)}
                >
                  <Text style={[styles.chipText, { color: active ? colors.bg : colors.ink }]}>{acc.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TextInput
            value={desc}
            onChangeText={setDesc}
            placeholder="Descrição (ex.: Almoço executivo)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
          />
          <TextInput
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="decimal-pad"
            placeholder="Valor (R$)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
          />
          <TextInput
            value={category}
            onChangeText={setCategory}
            placeholder="Categoria"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
          />
          <TouchableOpacity style={[styles.btn, { backgroundColor: colors.ink }]} disabled={saving} onPress={() => void handleSave()}>
            {saving ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={[styles.btnText, { color: colors.bg }]}>Registrar gasto</Text>}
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
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12.5, fontWeight: '600' },
  input: { height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  btn: { height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 14.5, fontWeight: '700' },
});
