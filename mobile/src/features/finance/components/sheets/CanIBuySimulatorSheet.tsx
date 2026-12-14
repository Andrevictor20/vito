import React, { useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../../context/ThemeContext';
import { api } from '../../../../services/api';
import { formatBRL, maskBRL } from '../../utils/financeHelpers';
import type { PurchaseAdvisorResponse } from '../../types/finance';

interface CanIBuySimulatorSheetProps {
  visible: boolean;
  isPrivacyHidden: boolean;
  onClose: () => void;
}

export const CanIBuySimulatorSheet: React.FC<CanIBuySimulatorSheetProps> = ({
  visible,
  isPrivacyHidden,
  onClose,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [amountText, setAmountText] = useState('');
  const [installments, setInstallments] = useState(1);
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PurchaseAdvisorResponse | null>(null);

  if (!visible) return null;

  const handleSimulate = async () => {
    const amt = Number(amountText.replace(',', '.')) || 0;
    if (amt <= 0) return;
    setLoading(true);
    try {
      const res = await api.finance.evaluateCanIBuy({
        amount: amt,
        installments,
        category: category.trim() || undefined,
      });
      setResult(res);
    } finally {
      setLoading(false);
    }
  };

  const verdictColor =
    result?.verdict === 'BREACH' ? colors.red : result?.verdict === 'CAUTION' ? colors.orange : colors.acc;
  const verdictLabel =
    result?.verdict === 'BREACH' ? 'Estoura limite' : result?.verdict === 'CAUTION' ? 'Atenção' : 'Pode ir';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity
          activeOpacity={1}
          style={[styles.sheet, { backgroundColor: colors.bg, borderColor: colors.hairline, paddingBottom: Math.max(20, insets.bottom + 12) }]}
        >
          <Text style={[styles.title, { color: colors.ink }]}>Posso comprar?</Text>
          <TextInput
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="decimal-pad"
            placeholder="Valor da compra (R$)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
          />
          <View style={styles.chipRow}>
            {[1, 2, 3, 6, 10, 12].map((n) => {
              const active = installments === n;
              return (
                <TouchableOpacity
                  key={n}
                  style={[styles.chip, { backgroundColor: active ? colors.ink : colors.surf, borderColor: colors.hairline }]}
                  onPress={() => setInstallments(n)}
                >
                  <Text style={[styles.chipText, { color: active ? colors.bg : colors.ink }]}>
                    {n === 1 ? 'À vista' : `${n}x`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TextInput
            value={category}
            onChangeText={setCategory}
            placeholder="Categoria (opcional, ex.: Mercado, Lazer)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
          />

          <TouchableOpacity style={[styles.btn, { backgroundColor: colors.ink }]} disabled={loading} onPress={() => void handleSimulate()}>
            {loading ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={[styles.btnText, { color: colors.bg }]}>Simular impacto</Text>}
          </TouchableOpacity>

          {result && (
            <View style={[styles.resCard, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
              <Text style={[styles.verdict, { color: verdictColor }]}>{verdictLabel}</Text>
              <Text style={{ fontSize: 13.5, color: colors.ink }}>{result.summary}</Text>
              <Text style={{ fontSize: 12.5, color: colors.muted }}>
                Safe-to-Spend: {maskBRL(isPrivacyHidden, formatBRL(result.safe_to_spend_before))} →{' '}
                {maskBRL(isPrivacyHidden, formatBRL(result.safe_to_spend_after))}/dia
              </Text>
              {result.recommended_card && (
                <Text style={{ fontSize: 12.5, color: colors.acc, fontWeight: '600' }}>
                  Melhor cartão hoje: {result.recommended_card.reason}
                </Text>
              )}
            </View>
          )}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, padding: 20, gap: 10 },
  title: { fontSize: 18, fontWeight: '700' },
  input: { height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: '600' },
  btn: { height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 14, fontWeight: '700' },
  resCard: { padding: 14, borderRadius: 14, borderWidth: 1, gap: 6, marginTop: 4 },
  verdict: { fontSize: 15, fontWeight: '800' },
});
