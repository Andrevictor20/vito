import React from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v6Radii } from '../../../theme/tokens';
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
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={connection.peer_name || `@${connection.peer_handle}`}
      subtitle={`@${connection.peer_handle}`}
    >
      <View>
        <TouchableOpacity
          onPress={() => {
            onClose();
            onStartNeg(connection);
          }}
          style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
        >
          <ProtoUiIcon name="calendar-today" size={16} color={colors.onPrimary} />
          <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>Marcar encontro</Text>
        </TouchableOpacity>

        <Text style={[styles.sectionLabel, { color: colors.muted }]}>Nível de confiança</Text>
        {TIER_INFO.map((item, idx) => {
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
                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                active && { backgroundColor: colors.surfaceContainer, borderRadius: v6Radii.md },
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
            style={[styles.dangerBtn, { backgroundColor: colors.surfaceContainer }]}
          >
            <Text style={[styles.dangerText, { color: colors.red }]}>Remover da rede</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={confirmBlock}
            style={[styles.dangerBtn, { backgroundColor: colors.redBg }]}
          >
            <Text style={[styles.dangerText, { color: colors.red }]}>Bloquear</Text>
          </TouchableOpacity>
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 999,
    minHeight: 46,
    marginBottom: 16,
  },
  primaryBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  sectionLabel: {
    fontFamily: tokens.typography.family.medium,
    fontSize: 13,
    marginBottom: 6,
  },
  tierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 12,
  },
  tierTitle: { fontFamily: tokens.typography.family.semibold, fontSize: 14.5 },
  tierDesc: { fontFamily: tokens.typography.family.regular, fontSize: 12.5, lineHeight: 18, marginTop: 2 },
  dangerRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  dangerBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerText: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
});
