import React from 'react';
import { Alert, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v5Radii } from '../../../theme/tokens';
import { ConnectionTier, ConnectionView, TIER_LABELS } from '../services/collaborationsApi';

interface ConnectionTierSheetProps {
  visible: boolean;
  connection: ConnectionView | null;
  onClose: () => void;
  onSelectTier: (conn: ConnectionView, tier: ConnectionTier) => void;
  onStartNeg: (conn: ConnectionView) => void;
  onRemove: (id: string) => void;
  onBlock: (id: string) => void;
}

const TIER_INFO: Array<{ tier: ConnectionTier; desc: string }> = [
  {
    tier: 'work',
    desc: 'Negocia apenas horários comerciais livres, sem revelar detalhes da sua agenda.',
  },
  {
    tier: 'friend',
    desc: 'Pode negociar encontros em qualquer dia livre e participar de votações e roteiros.',
  },
  {
    tier: 'inner_circle',
    desc: 'Prioridade máxima para encontros, sugestões proativas e compartilhamento rápido.',
  },
];

export const ConnectionTierSheet: React.FC<ConnectionTierSheetProps> = ({
  visible,
  connection,
  onClose,
  onSelectTier,
  onStartNeg,
  onRemove,
  onBlock,
}) => {
  const { colors } = useTheme();
  if (!connection) return null;

  const confirmRemove = () => {
    Alert.alert(
      'Remover conexão',
      `Deseja remover ${connection.peer_name || '@' + connection.peer_handle} da sua Rede Vito?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: () => {
            onClose();
            onRemove(connection.id);
          },
        },
      ],
    );
  };

  const confirmBlock = () => {
    Alert.alert(
      'Bloquear usuário',
      `Bloquear @${connection.peer_handle}? Essa pessoa não poderá mais enviar convites ou negociar horários com você.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Bloquear',
          style: 'destructive',
          onPress: () => {
            onClose();
            onBlock(connection.id);
          },
        },
      ],
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: colors.bg, borderColor: colors.line }]}>
          <View style={[styles.handle, { backgroundColor: colors.line }]} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.ink }]}>
                {connection.peer_name || `@${connection.peer_handle}`}
              </Text>
              <Text style={[styles.sub, { color: colors.muted }]}>@{connection.peer_handle}</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surf }]}
              accessibilityLabel="Fechar"
            >
              <ProtoUiIcon name="close" size={18} color={colors.ink} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={() => {
              onClose();
              onStartNeg(connection);
            }}
            style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
          >
            <ProtoUiIcon name="calendar-today" size={16} color={colors.bg} />
            <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Marcar encontro</Text>
          </TouchableOpacity>

          <Text style={[styles.sectionLabel, { color: colors.muted }]}>Nível de confiança</Text>
          {TIER_INFO.map((item) => {
            const active = connection.my_tier === item.tier;
            return (
              <TouchableOpacity
                key={item.tier}
                onPress={() => {
                  onSelectTier(connection, item.tier);
                  onClose();
                }}
                style={[
                  styles.tierRow,
                  {
                    backgroundColor: active ? colors.surf : colors.bg,
                    borderColor: active ? colors.ink : colors.line,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.tierTitle, { color: colors.ink }]}>
                    {TIER_LABELS[item.tier]}
                  </Text>
                  <Text style={[styles.tierDesc, { color: colors.muted }]}>{item.desc}</Text>
                </View>
                {active && <ProtoUiIcon name="check" size={18} color={colors.ink} />}
              </TouchableOpacity>
            );
          })}

          <View style={styles.dangerRow}>
            <TouchableOpacity
              onPress={confirmRemove}
              style={[styles.dangerBtn, { backgroundColor: colors.surf }]}
            >
              <Text style={[styles.dangerText, { color: colors.red }]}>Remover conexão</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={confirmBlock}
              style={[styles.dangerBtn, { backgroundColor: colors.redBg }]}
            >
              <Text style={[styles.dangerText, { color: colors.red }]}>Bloquear</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: v5Radii.sheet,
    borderTopRightRadius: v5Radii.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 26,
  },
  handle: { width: 36, height: 4, borderRadius: 999, alignSelf: 'center', marginBottom: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  title: { fontFamily: tokens.typography.family.bold, fontSize: 18, letterSpacing: -0.4 },
  sub: { fontFamily: tokens.typography.family.regular, fontSize: 13, marginTop: 2 },
  closeBtn: { width: 32, height: 32, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 999,
    minHeight: 44,
    marginBottom: 16,
  },
  primaryBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  sectionLabel: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 8,
  },
  tierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 8,
  },
  tierTitle: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  tierDesc: { fontFamily: tokens.typography.family.regular, fontSize: 12, lineHeight: 17, marginTop: 2 },
  dangerRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  dangerBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerText: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
});
