import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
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
  const [subtype, setSubtype] = useState<'MEAL_VOUCHER' | 'FOOD_VOUCHER' | 'CASH'>('MEAL_VOUCHER');
  const [name, setName] = useState('');
  const [balanceText, setBalanceText] = useState('');
  const [saving, setSaving] = useState(false);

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
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Nova carteira manual"
      subtitle="Acompanhe VR, VA ou dinheiro fora do Open Finance"
    >
      <View style={styles.body}>
        <View style={styles.chipRow}>
          {SUBTYPES.map((st) => {
            const active = subtype === st.key;
            return (
              <TouchableOpacity
                key={st.key}
                style={[styles.chip, { backgroundColor: active ? colors.ink : colors.surf, borderColor: colors.line }]}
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
          style={[styles.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surf }]}
        />
        <TextInput
          value={balanceText}
          onChangeText={setBalanceText}
          keyboardType="decimal-pad"
          placeholder="Saldo inicial (R$)"
          placeholderTextColor={colors.muted}
          style={[styles.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surf }]}
        />
        <TouchableOpacity style={[styles.btn, { backgroundColor: colors.ink }]} disabled={saving} onPress={() => void handleSave()}>
          {saving ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={[styles.btnText, { color: colors.bg }]}>Criar carteira</Text>}
        </TouchableOpacity>
      </View>
    </VitoSheet>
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
  const manualAccounts = accounts.filter((a) => a.source === 'MANUAL');
  const pool = manualAccounts.length > 0 ? manualAccounts : accounts.filter((a) => a.account_type === 'BANK');
  const [accountId, setAccountId] = useState(pool[0]?.id || '');
  const [desc, setDesc] = useState('');
  const [amountText, setAmountText] = useState('');
  const [category, setCategory] = useState('Alimentação');
  const [saving, setSaving] = useState(false);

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
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Gasto manual"
      subtitle="Registre uma despesa rápida em uma carteira"
    >
      <View style={styles.body}>
        <View style={styles.chipRow}>
          {pool.slice(0, 4).map((acc) => {
            const active = effectiveAccId === acc.id;
            return (
              <TouchableOpacity
                key={acc.id}
                style={[styles.chip, { backgroundColor: active ? colors.ink : colors.surf, borderColor: colors.line }]}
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
          style={[styles.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surf }]}
        />
        <TextInput
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="decimal-pad"
          placeholder="Valor (R$)"
          placeholderTextColor={colors.muted}
          style={[styles.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surf }]}
        />
        <TextInput
          value={category}
          onChangeText={setCategory}
          placeholder="Categoria"
          placeholderTextColor={colors.muted}
          style={[styles.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surf }]}
        />
        <TouchableOpacity style={[styles.btn, { backgroundColor: colors.ink }]} disabled={saving} onPress={() => void handleSave()}>
          {saving ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={[styles.btnText, { color: colors.bg }]}>Registrar gasto</Text>}
        </TouchableOpacity>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  body: { gap: 12, paddingTop: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  input: { height: 42, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, fontFamily: 'Inter_400Regular', fontSize: 14 },
  btn: { height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  btnText: { fontFamily: 'Inter_700Bold', fontSize: 14.5, fontWeight: '700' },
});
