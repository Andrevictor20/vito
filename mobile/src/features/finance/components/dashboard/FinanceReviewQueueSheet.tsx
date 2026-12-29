import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { useTheme } from '../../../../context/ThemeContext';
import { financeV3Api, formatBRLFromCents, PendingReviewItem } from '../../services/financeV3Api';

interface FinanceReviewQueueSheetProps {
  visible: boolean;
  isPrivacyHidden?: boolean;
  onClose: () => void;
}

export const FinanceReviewQueueSheet: React.FC<FinanceReviewQueueSheetProps> = ({
  visible,
  isPrivacyHidden = false,
  onClose,
}) => {
  const { colors } = useTheme();
  const [items, setItems] = useState<PendingReviewItem[]>([]);

  const load = () => {
    financeV3Api
      .listReviewQueue('pending')
      .then((res) => setItems(res.items ?? []))
      .catch(() => setItems([]));
  };

  useEffect(() => {
    if (visible) load();
  }, [visible]);

  const handleResolve = async (id: string, action: 'confirm' | 'dismiss') => {
    await financeV3Api.resolveReview(id, action);
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  return (
    <VitoSheet visible={visible} onClose={onClose} title="Para revisar">
      <ScrollView style={styles.list}>
        {items.length === 0 ? (
          <Text style={[styles.muted, { color: colors.muted }]}>Tudo revisado por aqui.</Text>
        ) : (
          items.map((it) => (
            <View key={it.id} style={[styles.card, { backgroundColor: colors.surf }]}>
              <View style={styles.row}>
                <Text style={[styles.merchant, { color: colors.ink }]}>{it.merchant_clean || it.raw_description}</Text>
                <Text style={[styles.amount, { color: colors.ink }]}>
                  {formatBRLFromCents(it.amount_cents, isPrivacyHidden)}
                </Text>
              </View>
              <Text style={[styles.meta, { color: colors.muted }]}>
                {it.category_pt} · {it.space_scope === 'business' ? 'PJ' : 'Pessoal'}
              </Text>
              <View style={styles.actions}>
                <TouchableOpacity
                  style={[styles.confirmBtn, { backgroundColor: colors.acc }]}
                  onPress={() => handleResolve(it.id, 'confirm')}
                >
                  <Text style={[styles.confirmText, { color: colors.onSuccess }]}>Confirmar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.dismissBtn, { backgroundColor: colors.btn }]}
                  onPress={() => handleResolve(it.id, 'dismiss')}
                >
                  <Text style={[styles.dismissText, { color: colors.ink }]}>Descartar</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  list: { maxHeight: 420 },
  muted: { fontFamily: 'Inter_400Regular', fontSize: 14, paddingVertical: 14 },
  card: { borderRadius: 12, padding: 12, marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  merchant: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600', flex: 1 },
  amount: { fontFamily: 'Inter_700Bold', fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  meta: { fontFamily: 'Inter_400Regular', fontSize: 12, marginBottom: 10 },
  actions: { flexDirection: 'row', gap: 8 },
  confirmBtn: { borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  confirmText: { fontFamily: 'Inter_700Bold', fontSize: 13, fontWeight: '700' },
  dismissBtn: { borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  dismissText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
});
