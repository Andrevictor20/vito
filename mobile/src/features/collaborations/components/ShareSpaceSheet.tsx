import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { VitoGlassSurface } from '../../../components/glass';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import {
  addSpaceMember,
  removeSpaceMember,
  type ConnectionView,
  type Space,
  type SpaceMemberRole,
} from '../services/collaborationsApi';

interface ShareSpaceSheetProps {
  visible: boolean;
  space: Space | null;
  connections: ConnectionView[];
  onClose: () => void;
  onUpdated: (msg: string) => void;
}

const ROLE_OPTIONS: { value: SpaceMemberRole; label: string }[] = [
  { value: 'editor', label: 'Editor' },
  { value: 'voter', label: 'Votante' },
  { value: 'viewer', label: 'Leitor' },
];

export const ShareSpaceSheet: React.FC<ShareSpaceSheetProps> = ({
  visible,
  space,
  connections,
  onClose,
  onUpdated,
}) => {
  const { colors } = useTheme();
  const [role, setRole] = useState<SpaceMemberRole>('editor');
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!space) return null;

  const existingMembers = (space.members ?? []).filter((m) => m.role !== 'owner');
  const memberByUserId = new Map(
    existingMembers.filter((m) => m.user_id).map((m) => [m.user_id as string, m]),
  );

  const handleAdd = async (conn: ConnectionView) => {
    setBusyId(conn.peer_user_id);
    try {
      await addSpaceMember(space.slug, { user_id: conn.peer_user_id, role });
      onUpdated(`Compartilhado com @${conn.peer_handle}.`);
    } catch (err: unknown) {
      onUpdated(err instanceof Error ? err.message : 'Erro ao compartilhar.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (memberId: string) => {
    setBusyId(memberId);
    try {
      await removeSpaceMember(space.slug, memberId);
      onUpdated('Participante removido.');
    } catch (err: unknown) {
      onUpdated(err instanceof Error ? err.message : 'Erro ao remover.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <VitoGlassSurface
          variant="card"
          borderRadius={28}
          style={[styles.sheet, { backgroundColor: colors.page }]}
        >
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
                Compartilhar
              </Text>
              <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
                {space.title}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.btn }]}
              accessibilityLabel="Fechar compartilhamento"
            >
              <ProtoUiIcon name="close" size={18} color={colors.ink} />
            </TouchableOpacity>
          </View>

          <Text style={[styles.sectionLabel, { color: colors.muted }]}>Permissão ao compartilhar</Text>
          <View style={styles.roleRow}>
            {ROLE_OPTIONS.map((opt) => {
              const active = role === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => setRole(opt.value)}
                  style={[
                    styles.rolePill,
                    { backgroundColor: active ? colors.blue : colors.surf },
                  ]}
                >
                  <Text style={[styles.roleText, { color: active ? '#FFFFFF' : colors.ink }]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            <Text style={[styles.sectionLabel, { color: colors.muted }]}>
              Suas conexões ({connections.length})
            </Text>
            {connections.length === 0 ? (
              <View style={[styles.emptyBox, { backgroundColor: colors.bg }]}>
                <Text style={[styles.emptyText, { color: colors.muted }]}>
                  Nenhuma conexão aceita ainda. Adicione amigos na aba Rede para compartilhar direto no app.
                </Text>
              </View>
            ) : (
              connections.map((conn) => {
                const existing = memberByUserId.get(conn.peer_user_id);
                const isBusy = busyId === conn.peer_user_id || (existing ? busyId === existing.id : false);
                return (
                  <View key={conn.id} style={[styles.row, { backgroundColor: colors.bg }]}>
                    <View style={styles.rowInfo}>
                      <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                        {conn.peer_name}
                      </Text>
                      <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={1}>
                        @{conn.peer_handle}{existing ? ` · ${existing.role}` : ''}
                      </Text>
                    </View>
                    {existing ? (
                      <TouchableOpacity
                        disabled={isBusy}
                        onPress={() => handleRemove(existing.id)}
                        style={[styles.rowBtn, { backgroundColor: colors.redBg }]}
                      >
                        <Text style={[styles.rowBtnText, { color: colors.red }]}>
                          {isBusy ? '...' : 'Remover'}
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        disabled={isBusy}
                        onPress={() => handleAdd(conn)}
                        style={[styles.rowBtn, { backgroundColor: colors.blueBg }]}
                      >
                        <Text style={[styles.rowBtnText, { color: colors.blue }]}>
                          {isBusy ? '...' : 'Enviar'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>
        </VitoGlassSurface>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '72%',
    padding: 20,
    paddingBottom: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  roleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  rolePill: {
    flex: 1,
    minHeight: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleText: {
    fontSize: 13,
    fontWeight: '600',
  },
  list: {
    flexGrow: 0,
  },
  emptyBox: {
    borderRadius: 16,
    padding: 16,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 12,
    marginBottom: 8,
    gap: 10,
  },
  rowInfo: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
    marginTop: 2,
  },
  rowBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  rowBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
