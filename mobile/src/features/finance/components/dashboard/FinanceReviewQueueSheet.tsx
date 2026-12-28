import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Para revisar</Text>
            <TouchableOpacity onPress={onClose} accessibilityRole="button">
              <Text style={styles.closeText}>Fechar</Text>
            </TouchableOpacity>
          </View>
          <ScrollView>
            {items.length === 0 ? (
              <Text style={styles.muted}>Tudo revisado por aqui.</Text>
            ) : (
              items.map((it) => (
                <View key={it.id} style={styles.card}>
                  <View style={styles.row}>
                    <Text style={styles.merchant}>{it.merchant_clean || it.raw_description}</Text>
                    <Text style={styles.amount}>
                      {formatBRLFromCents(it.amount_cents, isPrivacyHidden)}
                    </Text>
                  </View>
                  <Text style={styles.meta}>
                    {it.category_pt} · {it.space_scope === 'business' ? 'PJ' : 'Pessoal'}
                  </Text>
                  <View style={styles.actions}>
                    <TouchableOpacity
                      style={styles.confirmBtn}
                      onPress={() => handleResolve(it.id, 'confirm')}
                    >
                      <Text style={styles.confirmText}>Confirmar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.dismissBtn}
                      onPress={() => handleResolve(it.id, 'dismiss')}
                    >
                      <Text style={styles.dismissText}>Descartar</Text>
                    </TouchableOpacity>
                  </View>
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
  muted: { color: '#9AA3B2', fontSize: 14, paddingVertical: 14 },
  card: { backgroundColor: '#1A1F29', borderRadius: 12, padding: 12, marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  merchant: { color: '#F4F6FA', fontSize: 15, fontWeight: '600', flex: 1 },
  amount: { color: '#F4F6FA', fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  meta: { color: '#9AA3B2', fontSize: 12, marginBottom: 10 },
  actions: { flexDirection: 'row', gap: 8 },
  confirmBtn: { backgroundColor: '#6EE7B7', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  confirmText: { color: '#0B1220', fontSize: 13, fontWeight: '700' },
  dismissBtn: { backgroundColor: '#2A3140', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  dismissText: { color: '#E2E7F0', fontSize: 13, fontWeight: '600' },
});
