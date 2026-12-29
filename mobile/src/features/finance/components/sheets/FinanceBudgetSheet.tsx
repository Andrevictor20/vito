import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { VitoDialog } from '../../../../components/ui/VitoDialog';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { VitoSwitch } from '../../../../components/ui/VitoSwitch';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import { MONTHS_FULL_PT, fmtMoneyInt, fmtMoneyNum } from '../../utils/financeProtoFormat';
import { FinanceSlider } from '../lens/FinanceProtoPrimitives';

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
  const [limitValue, setLimitValue] = useState(300);
  const [limitText, setLimitText] = useState('300');
  const [alertAt80, setAlertAt80] = useState(true);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const init = Math.max(50, Math.round(budget?.limit ?? 300));
    setCategory(budget?.category ?? '');
    setLimitValue(init);
    setLimitText(String(init));
    setAlertAt80(budget?.alertAt80 ?? true);
    setConfirmRemove(false);
  }, [visible, budget]);

  const spent = budget?.spent ?? 0;
  const remaining = limitValue - spent;
  const pct = limitValue > 0 ? Math.min(100, Math.round((spent / limitValue) * 100)) : 0;
  const rawPct = limitValue > 0 ? (spent / limitValue) * 100 : 0;
  const barColor = rawPct >= 100 ? colors.red : rawPct >= 80 ? colors.fin : colors.ink;
  const monthName = MONTHS_FULL_PT[new Date().getMonth()].toLowerCase();
  const sliderMax = Math.max(1500, Math.ceil((Math.max(limitValue, spent) * 1.4) / 100) * 100);
  const isEditing = Boolean(budget?.category);

  const handleSlider = (next: number) => {
    setLimitValue(next);
    setLimitText(String(next));
  };

  const handleLimitText = (raw: string) => {
    setLimitText(raw);
    const parsed = parseFloat(raw.replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) setLimitValue(Math.round(parsed));
  };

  const handleSave = () => {
    const cat = category.trim();
    if (!cat || limitValue <= 0) return;
    onSave({ category: cat, limit: limitValue, alertAt80 });
    onClose();
  };

  return (
    <>
      <VitoSheet
        visible={visible}
        onClose={onClose}
        title={isEditing ? `Orçamento · ${budget?.category}` : 'Nova categoria de orçamento'}
        subtitle={
          isEditing
            ? 'Limite seu no Vito · gasto via Pluggy'
            : 'O gasto é calculado dos lançamentos do Pluggy'
        }
      >
        <View style={styles.container}>
          {!isEditing ? (
            <>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.muted }]}>Categoria</Text>
                <TextInput
                  value={category}
                  onChangeText={setCategory}
                  placeholder="Ex.: Lazer"
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.input,
                    { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surfaceContainerLow },
                  ]}
                />
              </View>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.muted }]}>Limite mensal (R$)</Text>
                <TextInput
                  value={limitText}
                  onChangeText={handleLimitText}
                  keyboardType="numeric"
                  placeholder="Ex.: 300"
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.input,
                    tabularNumbers,
                    { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surfaceContainerLow },
                  ]}
                />
              </View>
            </>
          ) : (
            <>
              <View style={styles.summaryRow}>
                <View style={styles.summaryCol}>
                  <Text style={[styles.summaryLabel, { color: colors.muted }]}>{`Gasto em ${monthName}`}</Text>
                  <Text style={[styles.summaryValue, tabularNumbers, { color: colors.ink }]}>
                    {fmtMoneyNum(spent)}
                  </Text>
                </View>
                <View style={styles.summaryCol}>
                  <Text style={[styles.summaryLabel, { color: colors.muted }]}>
                    {remaining >= 0 ? 'Ainda resta' : 'Passou do limite'}
                  </Text>
                  <Text
                    style={[
                      styles.summaryValue,
                      tabularNumbers,
                      { color: remaining < 0 ? colors.red : colors.ink },
                    ]}
                  >
                    {fmtMoneyNum(Math.abs(remaining))}
                  </Text>
                </View>
              </View>

              <View style={[styles.pbar, { backgroundColor: colors.surfaceContainerHighest }]}>
                <View style={[styles.pbarFill, { width: `${pct}%`, backgroundColor: barColor }]} />
              </View>

              <View style={styles.rangeHead}>
                <Text style={[styles.rangeLabel, { color: colors.muted }]}>Limite mensal desta categoria</Text>
                <Text style={[styles.rangeVal, tabularNumbers, { color: colors.ink }]}>
                  {fmtMoneyInt(limitValue)}
                </Text>
              </View>

              <FinanceSlider
                value={limitValue}
                min={50}
                max={sliderMax}
                step={10}
                onChange={handleSlider}
                accessibilityLabel={`Limite mensal de ${budget?.category || 'categoria'}, em reais`}
              />

              <View style={[styles.switchRow, { borderTopColor: colors.hairline }]}>
                <View style={[styles.bellTile, { backgroundColor: colors.finBg }]}>
                  <ProtoUiIcon name="notifications" size={20} color={colors.fin} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.switchLabel, { color: colors.ink }]}>Avisar ao chegar em 80%</Text>
                  <Text style={[styles.switchSub, { color: colors.muted }]}>
                    O Vito avisa antes de estourar o limite
                  </Text>
                </View>
                <VitoSwitch
                  value={alertAt80}
                  onValueChange={setAlertAt80}
                  accessibilityLabel={`Avisar ao chegar em 80% em ${budget?.category}`}
                />
              </View>

              <Text style={[styles.originCaption, { color: colors.muted }]}>
                O limite é regra sua no Vito. O gasto vem dos lançamentos do Pluggy e não é editável.
              </Text>
            </>
          )}

          <View style={styles.actions}>
            <Pressable
              onPress={handleSave}
              accessibilityRole="button"
              style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
            >
              <Text style={[styles.primaryBtnText, { color: colors.bg }]}>
                {isEditing ? 'Salvar limite' : 'Adicionar categoria'}
              </Text>
            </Pressable>
            {isEditing && onRemove && budget?.category ? (
              <Pressable
                onPress={() => setConfirmRemove(true)}
                accessibilityRole="button"
                style={[styles.removeBtn, { backgroundColor: colors.surfaceContainerHigh }]}
              >
                <ProtoUiIcon name="delete" size={18} color={colors.red} />
                <Text style={[styles.removeBtnText, { color: colors.red }]}>Remover orçamento</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </VitoSheet>

      <VitoDialog
        visible={confirmRemove}
        title="Remover orçamento?"
        message={`“${budget?.category}” sai do orçamento de ${monthName}. Os lançamentos continuam no extrato.`}
        confirmLabel="Remover"
        destructive
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => {
          setConfirmRemove(false);
          if (budget?.category && onRemove) onRemove(budget.category);
          onClose();
        }}
      />
    </>
  );
};

const styles = StyleSheet.create({
  container: { gap: 16, paddingBottom: 12 },
  field: { gap: 6 },
  label: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500' },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontFamily: 'Inter_400Regular', fontSize: 15,
  },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  limitInput: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontFamily: 'Inter_700Bold', fontSize: 17,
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
  stepText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  summaryCol: { flex: 1, gap: 2 },
  summaryLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500' },
  summaryValue: { fontFamily: 'Inter_600SemiBold', fontSize: 17, fontWeight: '600' },
  pbar: { height: 6, borderRadius: 999, overflow: 'hidden' },
  pbarFill: { height: 6, borderRadius: 999 },
  rangeHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginTop: 4 },
  rangeLabel: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
  rangeVal: { fontFamily: 'Inter_600SemiBold', fontSize: 18, fontWeight: '600' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bellTile: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  switchLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  switchSub: { fontFamily: 'Inter_400Regular', fontSize: 13, marginTop: 2 },
  originCaption: { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 19 },
  actions: { gap: 10, marginTop: 4 },
  primaryBtn: {
    minHeight: 52,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  removeBtn: {
    minHeight: 50,
    borderRadius: v5Radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  removeBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
});
