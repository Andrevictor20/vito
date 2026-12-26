import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { VitoGlassSurface } from '../../../../components/glass';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import { formatBRL, withHexAlpha } from '../../utils/financeHelpers';
import type { RecurringBillItem, RecurringBillKind } from '../../../../services/recurringBillsApi';

interface RecurringBillsHubCardProps {
  items: RecurringBillItem[];
  monthlyTotalCents: number;
  isPrivacyHidden: boolean;
  onAddPress: () => void;
  onConfirm: (id: string) => void;
  onDismiss: (id: string) => void;
}

const GROUP_META: Array<{ kind: RecurringBillKind; label: string; colorKey: 'blue' | 'orange' | 'acc' | 'purple' | 'muted' }> = [
  { kind: 'card_bill', label: 'Cartões', colorKey: 'blue' },
  { kind: 'telecom', label: 'Telefonia e internet', colorKey: 'orange' },
  { kind: 'utility', label: 'Água, luz e casa', colorKey: 'acc' },
  { kind: 'subscription', label: 'Assinaturas', colorKey: 'purple' },
  { kind: 'manual', label: 'Outras contas', colorKey: 'muted' },
];

export const RecurringBillsHubCard: React.FC<RecurringBillsHubCardProps> = ({
  items,
  monthlyTotalCents,
  isPrivacyHidden,
  onAddPress,
  onConfirm,
  onDismiss,
}) => {
  const { colors, isDark } = useTheme();
  const [detailOpen, setDetailOpen] = useState(false);
  const activeItems = items.filter((it) => it.status === 'active');
  const suggestedItems = items.filter((it) => it.status === 'suggested');
  const previewItems = activeItems.slice(0, 3);
  const mask = (cents: number) => (isPrivacyHidden ? 'R$ ••••' : formatBRL(cents / 100));

  const grouped = GROUP_META.map((g) => ({
    ...g,
    color: colors[g.colorKey],
    rows: activeItems.filter((it) => it.kind === g.kind),
  })).filter((g) => g.rows.length > 0);

  return (
    <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.card}>
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.ink }]}>Contas fixas e assinaturas</Text>
          <Text style={[styles.sub, tabularNumbers, { color: colors.muted }]}>
            Total previsto: {mask(monthlyTotalCents)}/mês
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.addBtn, { backgroundColor: colors.btn, borderColor: colors.line }]}
          onPress={onAddPress}
        >
          <Text style={[styles.addBtnText, { color: colors.ink }]}>+ Adicionar</Text>
        </TouchableOpacity>
      </View>

      {/* Sugestões detectadas para confirmação em 1 toque */}
      {suggestedItems.slice(0, 2).map((sug) => (
        <View
          key={sug.id}
          style={[styles.suggestBox, { backgroundColor: withHexAlpha(colors.orange, isDark ? 0.16 : 0.1), borderColor: withHexAlpha(colors.orange, 0.35) }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.suggestTitle, { color: colors.ink }]}>{sug.name} é conta fixa?</Text>
            <Text style={[styles.suggestSub, { color: colors.muted }]}>
              Detectamos cobrança de {mask(sug.expected_amount_cents)}
            </Text>
          </View>
          <TouchableOpacity style={[styles.okBtn, { backgroundColor: colors.ink }]} onPress={() => onConfirm(sug.id)}>
            <Text style={[styles.okBtnText, { color: colors.bg }]}>Sim</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.noBtn, { borderColor: colors.line }]} onPress={() => onDismiss(sug.id)}>
            <Text style={[styles.noBtnText, { color: colors.muted }]}>Não</Text>
          </TouchableOpacity>
        </View>
      ))}

      {activeItems.length === 0 ? (
        <Text style={[styles.empty, { color: colors.muted }]}>
          Salve suas contas de Spotify, Claro, Nio, água, luz e faturas para acompanhar o valor fixo do mês.
        </Text>
      ) : (
        <View style={{ gap: 2 }}>
          {previewItems.map((row) => {
            const meta = GROUP_META.find((g) => g.kind === row.kind);
            const dotColor = colors[meta?.colorKey ?? 'muted'];
            return (
              <View key={row.id} style={[styles.row, { borderTopColor: colors.line }]}>
                <View style={[styles.groupDot, { backgroundColor: dotColor }]} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.rowName, { color: colors.ink }]} numberOfLines={1}>
                    {row.name}
                  </Text>
                  <Text style={[styles.rowMeta, { color: colors.muted }]}>
                    {row.due_day > 0 ? `Todo dia ${row.due_day}` : 'Mensal'}
                  </Text>
                </View>
                <Text style={[styles.rowVal, tabularNumbers, { color: colors.ink }]}>
                  {mask(row.expected_amount_cents)}
                </Text>
              </View>
            );
          })}
          {activeItems.length > 3 && (
            <TouchableOpacity
              style={{ paddingTop: 6, alignItems: 'center' }}
              onPress={() => setDetailOpen(true)}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.muted }}>
                Ver todas ({activeItems.length}) ›
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <Modal visible={detailOpen} transparent animationType="slide" onRequestClose={() => setDetailOpen(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDetailOpen(false)} />
          <View
            style={{
              backgroundColor: colors.surf,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              paddingHorizontal: 20,
              paddingTop: 14,
              paddingBottom: 28,
              maxHeight: '78%',
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={[styles.title, { color: colors.ink }]}>Contas fixas ({activeItems.length})</Text>
              <TouchableOpacity onPress={() => setDetailOpen(false)}>
                <ProtoUiIcon name="close" size={22} color={colors.muted} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {grouped.map((g) => (
                <View key={g.kind} style={{ gap: 4 }}>
                  <View style={styles.groupHd}>
                    <View style={[styles.groupDot, { backgroundColor: g.color }]} />
                    <Text style={[styles.groupLabel, { color: g.color }]}>{g.label}</Text>
                  </View>
                  {g.rows.map((row) => (
                    <View key={row.id} style={[styles.row, { borderTopColor: colors.line }]}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.rowName, { color: colors.ink }]} numberOfLines={1}>
                          {row.name}
                        </Text>
                        <Text style={[styles.rowMeta, { color: colors.muted }]}>
                          {row.due_day > 0 ? `Todo dia ${row.due_day}` : 'Mensal'}
                          {row.is_variable ? ' · valor varia' : ''}
                        </Text>
                      </View>
                      <Text style={[styles.rowVal, tabularNumbers, { color: colors.ink }]}>
                        {mask(row.expected_amount_cents)}
                      </Text>
                    </View>
                  ))}
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </VitoGlassSurface>
  );
};

const styles = StyleSheet.create({
  card: { padding: 14, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { fontSize: 15, fontWeight: '700' },
  sub: { fontSize: 12, marginTop: 2 },
  addBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  addBtnText: { fontSize: 12, fontWeight: '700' },
  suggestBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  suggestTitle: { fontSize: 13, fontWeight: '700' },
  suggestSub: { fontSize: 11, marginTop: 1 },
  okBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: v5Radii.pill },
  okBtnText: { fontSize: 11, fontWeight: '700' },
  noBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: v5Radii.pill, borderWidth: StyleSheet.hairlineWidth },
  noBtnText: { fontSize: 11, fontWeight: '600' },
  groupHd: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  groupDot: { width: 8, height: 8, borderRadius: 4 },
  groupLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  rowName: { fontSize: 14, fontWeight: '600' },
  rowMeta: { fontSize: 11, marginTop: 1 },
  rowVal: { fontSize: 14, fontWeight: '700' },
  empty: { fontSize: 12, lineHeight: 18 },
});
