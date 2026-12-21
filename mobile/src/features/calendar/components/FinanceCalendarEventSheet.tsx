import React, { useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { dataSync } from '../../../services/dataSync';
import type { Event } from '../../../types';

interface FinanceCalendarEventSheetProps {
  visible: boolean;
  event: Event | null;
  onClose: () => void;
  onOpenFinance: () => void;
  onAskVito: (prompt: string) => void;
}

export const FinanceCalendarEventSheet: React.FC<FinanceCalendarEventSheetProps> = ({
  visible,
  event,
  onClose,
  onOpenFinance,
  onAskVito,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [paidHint, setPaidHint] = useState(false);
  if (!visible || !event) return null;

  const dateStr = event.start_at ? event.start_at.slice(0, 10) : '';
  const isPaid = paidHint || (event.title || '').toLowerCase().includes('pago');

  const handleMarkPaid = () => {
    setPaidHint(true);
    dataSync.notify('refresh_events');
    dataSync.notify('refresh_finance');
    onClose();
    onOpenFinance();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity
          activeOpacity={1}
          style={[
            styles.sheet,
            { backgroundColor: colors.bg, borderColor: colors.hairline, paddingBottom: Math.max(20, insets.bottom + 12) },
          ]}
        >
          <View style={styles.head}>
            <View style={[styles.badge, { backgroundColor: colors.greenBg }]}>
              <ProtoUiIcon name="payments" size={16} color={colors.acc} />
              <Text style={[styles.badgeText, { color: colors.acc }]}>MARCO FINANCEIRO</Text>
            </View>
            <TouchableOpacity onPress={onClose}>
              <ProtoUiIcon name="close" size={20} color={colors.muted} />
            </TouchableOpacity>
          </View>

          <Text style={[styles.title, { color: colors.ink }]}>{event.title}</Text>
          <View style={styles.metaRow}>
            {!!dateStr && (
              <Text style={[styles.meta, { color: colors.muted }]}>Data prevista: {dateStr}</Text>
            )}
            <View style={[styles.reminderPill, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
              <ProtoUiIcon name="notifications" size={12} color={colors.muted} />
              <Text style={[styles.reminderText, { color: colors.muted }]}>Lembrete D-2 e D-0</Text>
            </View>
          </View>
          {!!event.description && (
            <View style={[styles.descBox, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
              <Text style={[styles.descText, { color: colors.ink }]}>{event.description}</Text>
            </View>
          )}

          {!isPaid && (
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: colors.acc }]}
              onPress={handleMarkPaid}
            >
              <ProtoUiIcon name="check" size={18} color={colors.bg} />
              <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Marcar como pago</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[isPaid ? styles.primaryBtn : styles.outlineBtn, isPaid ? { backgroundColor: colors.ink } : { borderColor: colors.hairline }]}
            onPress={() => {
              onClose();
              onOpenFinance();
            }}
          >
            <ProtoUiIcon name="account-balance-wallet" size={18} color={isPaid ? colors.bg : colors.ink} />
            <Text style={[isPaid ? styles.primaryBtnText : styles.outlineBtnText, { color: isPaid ? colors.bg : colors.ink }]}>Abrir em Finanças</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.outlineBtn, { borderColor: colors.hairline }]}
            onPress={() => {
              onClose();
              onAskVito(`Me ajude com este vencimento financeiro da minha agenda: "${event.title}" (${dateStr}).`);
            }}
          >
            <ProtoUiIcon name="auto-awesome" size={16} color={colors.ink} />
            <Text style={[styles.outlineBtnText, { color: colors.ink }]}>Perguntar ao Vito</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, padding: 20, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  title: { fontSize: 18, fontWeight: '700' },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  meta: { fontSize: 13 },
  reminderPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  reminderText: { fontSize: 11, fontWeight: '600' },
  descBox: { borderRadius: 14, borderWidth: 1, padding: 12 },
  descText: { fontSize: 14, lineHeight: 20 },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: 22 },
  primaryBtnText: { fontSize: 14, fontWeight: '700' },
  outlineBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 42, borderRadius: 21, borderWidth: 1 },
  outlineBtnText: { fontSize: 13.5, fontWeight: '600' },
});
