import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { financeV3Api, formatBRLFromCents, UpcomingMonthsResponse } from '../../services/financeV3Api';

interface FinanceUpcomingMonthsSheetProps {
  visible: boolean;
  isPrivacyHidden?: boolean;
  onClose: () => void;
}

export const FinanceUpcomingMonthsSheet: React.FC<FinanceUpcomingMonthsSheetProps> = ({
  visible,
  isPrivacyHidden = false,
  onClose,
}) => {
  const [data, setData] = useState<UpcomingMonthsResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    financeV3Api
      .getUpcomingMonths(6, 'all')
      .then((res) => setData(res))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Próximos Meses</Text>
            <TouchableOpacity onPress={onClose} accessibilityRole="button">
              <Text style={styles.closeText}>Fechar</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.list}>
            {loading ? (
              <Text style={styles.muted}>Calculando parcelas e contas fixas...</Text>
            ) : !data || data.months.length === 0 ? (
              <Text style={styles.muted}>Nenhum compromisso futuro encontrado.</Text>
            ) : (
              data.months.map((m) => (
                <View key={m.month} style={styles.monthCard}>
                  <View style={styles.monthRow}>
                    <Text style={styles.monthLabel}>{m.month}</Text>
                    <Text style={styles.monthTotal}>
                      {formatBRLFromCents(m.total_committed_cents, isPrivacyHidden)}
                    </Text>
                  </View>
                  <Text style={styles.monthSub}>
                    Parcelas: {formatBRLFromCents(m.installments_cents, isPrivacyHidden)} · Fixas:{' '}
                    {formatBRLFromCents(m.recurring_bills_cents, isPrivacyHidden)}
                  </Text>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#12151C', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '78%' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  title: { color: '#F4F6FA', fontSize: 18, fontWeight: '700' },
  closeText: { color: '#8AB4F8', fontSize: 14, fontWeight: '600' },
  list: { gap: 10 },
  muted: { color: '#9AA3B2', fontSize: 14, paddingVertical: 16 },
  monthCard: { backgroundColor: '#1A1F29', borderRadius: 12, padding: 12, marginBottom: 10 },
  monthRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  monthLabel: { color: '#F4F6FA', fontSize: 15, fontWeight: '600' },
  monthTotal: { color: '#F4F6FA', fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  monthSub: { color: '#9AA3B2', fontSize: 12, fontVariant: ['tabular-nums'] },
});
