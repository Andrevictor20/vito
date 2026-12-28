import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { VitoSwitch } from '../../../../components/ui/VitoSwitch';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';

export interface EditableBudgetItem {
  id?: string;
  category: string;
  limit: number;
  spent: number;
  alertAt80?: boolean;
}

export interface FinanceBudgetSheetProps {
  visible: boolean;
  budget: EditableBudgetItem | null;
  onClose: () => void;
  onSave: (payload: { category: string; limit: number; alertAt80: boolean }) => void;
  onRemove?: (category: string) => void;
}

function fmtMoney(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const FinanceBudgetSheet: React.FC<FinanceBudgetSheetProps> = ({
  visible,
  budget,
  onClose,
  onSave,
  onRemove,
}) => {
  const { colors } = useTheme();
  const [category, setCategory] = useState('');
  const [limitText, setLimitText] = useState('500');
  const [alertAt80, setAlertAt80] = useState(true);

  useEffect(() => {
    if (!visible) return;
    setCategory(budget?.category ?? '');
    setLimitText(String(Math.max(0, Math.round(budget?.limit ?? 500))));
    setAlertAt80(budget?.alertAt80 ?? true);
  }, [visible, budget]);

  const parsedLimit = Math.max(0, Number(limitText.replace(/[^\d.,]/g, '').replace(',', '.')) || 0);
  const spent = budget?.spent ?? 0;
  const remaining = parsedLimit - spent;
  const isEditing = Boolean(budget?.category);

  const adjustLimit = (delta: number) => {
    const next = Math.max(0, parsedLimit + delta);
    setLimitText(String(Math.round(next)));
  };

  const handleSave = () => {
    const cat = category.trim();
    if (!cat || parsedLimit <= 0) return;
    onSave({ category: cat, limit: parsedLimit, alertAt80 });
    onClose();
  };

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={isEditing ? `Orçamento · ${budget?.category}` : 'Novo orçamento'}
      subtitle="Ajuste o limite mensal para esta categoria"
    >
      <View style={styles.container}>
        {!isEditing ? (
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.muted }]}>Categoria</Text>
            <TextInput
              value={category}
              onChangeText={setCategory}
              placeholder="Ex.: Alimentação, Mercado, Transporte"
              placeholderTextColor={colors.muted}
              style={[
                styles.input,
                { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surfaceContainerLow },
              ]}
            />
          </View>
        ) : null}

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.muted }]}>Limite mensal (R$)</Text>
          <View style={styles.stepperRow}>
            <Pressable
              onPress={() => adjustLimit(-50)}
              accessibilityRole="button"
              style={[styles.stepBtn, { borderColor: colors.line }]}
            >
              <Text style={[styles.stepText, { color: colors.ink }]}>−50</Text>
            </Pressable>
            <TextInput
              value={limitText}
              onChangeText={setLimitText}
              keyboardType="numeric"
              style={[
                styles.limitInput,
                tabularNumbers,
                { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surfaceContainerLow },
              ]}
            />
            <Pressable
              onPress={() => adjustLimit(50)}
              accessibilityRole="button"
              style={[styles.stepBtn, { borderColor: colors.line }]}
            >
              <Text style={[styles.stepText, { color: colors.ink }]}>+50</Text>
            </Pressable>
            <Pressable
              onPress={() => adjustLimit(100)}
              accessibilityRole="button"
              style={[styles.stepBtn, { borderColor: colors.line }]}
            >
              <Text style={[styles.stepText, { color: colors.ink }]}>+100</Text>
            </Pressable>
          </View>
        </View>

        <View style={[styles.summaryRow, { borderTopColor: colors.hairline, borderBottomColor: colors.hairline }]}>
          <View style={styles.summaryCol}>
            <Text style={[styles.summaryLabel, { color: colors.muted }]}>Gasto</Text>
            <Text style={[styles.summaryValue, tabularNumbers, { color: colors.ink }]}>
              {fmtMoney(spent)}
            </Text>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
          <View style={styles.summaryCol}>
            <Text style={[styles.summaryLabel, { color: colors.muted }]}>Ainda resta</Text>
            <Text
              style={[
                styles.summaryValue,
                tabularNumbers,
                { color: remaining < 0 ? colors.red : colors.acc },
              ]}
            >
              {fmtMoney(remaining)}
            </Text>
          </View>
        </View>

        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { color: colors.ink }]}>Avisar ao chegar em 80%</Text>
          <VitoSwitch
            value={alertAt80}
            onValueChange={setAlertAt80}
            accessibilityLabel="Avisar ao chegar em 80%"
          />
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={handleSave}
            accessibilityRole="button"
            style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
          >
            <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Salvar limite</Text>
          </Pressable>
          {isEditing && onRemove && budget?.category ? (
            <Pressable
              onPress={() => {
                onRemove(budget.category);
                onClose();
              }}
              accessibilityRole="button"
              style={[styles.removeBtn, { borderColor: colors.hairline }]}
            >
              <Text style={[styles.removeBtnText, { color: colors.red }]}>Remover orçamento</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  container: { gap: 16, paddingBottom: 12 },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '500' },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  limitInput: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  stepBtn: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 13, fontWeight: '600' },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 16,
  },
  summaryCol: { flex: 1, gap: 2 },
  divider: { width: StyleSheet.hairlineWidth, height: 32 },
  summaryLabel: { fontSize: 12.5 },
  summaryValue: { fontSize: 17, fontWeight: '700' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchLabel: { fontSize: 14.5, fontWeight: '500' },
  actions: { gap: 10, marginTop: 4 },
  primaryBtn: {
    minHeight: 48,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontSize: 15, fontWeight: '600' },
  removeBtn: {
    minHeight: 44,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtnText: { fontSize: 14, fontWeight: '600' },
});
