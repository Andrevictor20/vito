import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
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
import { formatBRL, formatShortTxDate } from '../../utils/financeHelpers';
import type { FinanceTransaction } from '../../types/finance';

interface LinkReimbursementSheetProps {
  visible: boolean;
  transaction: FinanceTransaction | null;
  onClose: () => void;
}

export const LinkReimbursementSheet: React.FC<LinkReimbursementSheetProps> = ({
  visible,
  transaction,
  onClose,
}) => {
  const { colors } = useTheme();
  const [candidates, setCandidates] = useState<FinanceTransaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [manualAmount, setManualAmount] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible || !transaction) return;
    setLoading(true);
    setManualAmount('');
    void api.finance
      .getReimbursementCandidates(transaction.id)
      .then(setCandidates)
      .catch(() => setCandidates([]))
      .finally(() => setLoading(false));
  }, [visible, transaction]);

  if (!transaction) return null;

  const linkCredit = async (creditTx?: FinanceTransaction) => {
    const amt = creditTx
      ? Math.min(Math.abs(transaction.amount), Math.abs(creditTx.amount))
      : Number(manualAmount.replace(',', '.')) || 0;
    if (amt <= 0) return;
    setSaving(true);
    try {
      await api.finance.linkReimbursement(transaction.id, {
        credit_tx_id: creditTx?.id,
        reimbursed_amount: amt,
        note: creditTx ? creditTx.description : 'Reembolso manual',
      });
      dataSync.notify('refresh_finance');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Vincular reembolso"
      subtitle={`Despesa: ${transaction.clean_merchant_name || transaction.description} (${formatBRL(transaction.amount)})`}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator size="small" color={colors.ink} />
        ) : candidates.length > 0 ? (
          <ScrollView style={{ maxHeight: 190 }}>
            {candidates.map((c) => (
              <TouchableOpacity
                key={c.id}
                style={[styles.candRow, { backgroundColor: colors.surf, borderColor: colors.hairline }]}
                disabled={saving}
                onPress={() => void linkCredit(c)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.candTitle, { color: colors.ink }]} numberOfLines={1}>
                    {c.clean_merchant_name || c.description}
                  </Text>
                  <Text style={[styles.candSub, { color: colors.muted }]}>
                    {formatShortTxDate(c.occurred_at)}
                  </Text>
                </View>
                <Text style={[styles.candAmt, { color: colors.acc }]}>+{formatBRL(c.amount)}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : (
          <Text style={[styles.sub, { color: colors.muted }]}>
            Nenhum Pix ou crédito recebido em ±14 dias. Informe o valor manualmente:
          </Text>
        )}

        <View style={styles.manualRow}>
          <TextInput
            value={manualAmount}
            onChangeText={setManualAmount}
            keyboardType="decimal-pad"
            placeholder="Valor reembolsado (R$)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
          />
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: colors.ink }]}
            disabled={saving}
            onPress={() => void linkCredit(undefined)}
          >
            <Text style={[styles.btnText, { color: colors.bg }]}>Vincular</Text>
          </TouchableOpacity>
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  content: { gap: 12 },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 13 },
  candRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 14, borderWidth: 1, marginBottom: 8, gap: 10 },
  candTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  candSub: { fontFamily: 'Inter_400Regular', fontSize: 12, marginTop: 2 },
  candAmt: { fontFamily: 'Inter_700Bold', fontSize: 14, fontWeight: '700' },
  manualRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontFamily: 'Inter_400Regular', fontSize: 14 },
  btn: { height: 42, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center' },
  btnText: { fontFamily: 'Inter_700Bold', fontSize: 13.5, fontWeight: '700' },
});
