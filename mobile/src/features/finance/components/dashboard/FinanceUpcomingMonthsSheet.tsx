import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { useTheme } from '../../../../context/ThemeContext';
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
  const { colors } = useTheme();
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
    <VitoSheet visible={visible} onClose={onClose} title="Próximos Meses">
      <ScrollView style={styles.list}>
        {loading ? (
          <Text style={[styles.muted, { color: colors.muted }]}>Calculando parcelas e contas fixas...</Text>
        ) : !data || data.months.length === 0 ? (
          <Text style={[styles.muted, { color: colors.muted }]}>Nenhum compromisso futuro encontrado.</Text>
        ) : (
          data.months.map((m) => (
            <View key={m.month} style={[styles.monthCard, { backgroundColor: colors.surf }]}>
              <View style={styles.monthRow}>
                <Text style={[styles.monthLabel, { color: colors.ink }]}>{m.month}</Text>
                <Text style={[styles.monthTotal, { color: colors.ink }]}>
                  {formatBRLFromCents(m.total_committed_cents, isPrivacyHidden)}
                </Text>
              </View>
              <Text style={[styles.monthSub, { color: colors.muted }]}>
                Parcelas: {formatBRLFromCents(m.installments_cents, isPrivacyHidden)} · Fixas:{' '}
                {formatBRLFromCents(m.recurring_bills_cents, isPrivacyHidden)}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  list: { gap: 10, maxHeight: 420 },
  muted: { fontFamily: 'Inter_400Regular', fontSize: 14, paddingVertical: 16 },
  monthCard: { borderRadius: 12, padding: 12, marginBottom: 10 },
  monthRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  monthLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  monthTotal: { fontFamily: 'Inter_700Bold', fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  monthSub: { fontFamily: 'Inter_400Regular', fontSize: 12, fontVariant: ['tabular-nums'] },
});
