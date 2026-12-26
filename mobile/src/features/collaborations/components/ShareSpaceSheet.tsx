import React, { useState } from 'react';
import {
  Linking,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { buildPublicSpaceUrl } from '../../../config/publicUrl';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v5Radii } from '../../../theme/tokens';
import {
  addSpaceMember,
  inviteSpaceByEmail,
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
  const [inviteInput, setInviteInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!space) return null;

  const publicUrl = buildPublicSpaceUrl(space.slug);
  const existingMembers = (space.members ?? []).filter((m) => m.role !== 'owner');
  const memberByUserId = new Map(
    existingMembers.filter((m) => m.user_id).map((m) => [m.user_id as string, m]),
  );

  const handleCopy = async () => {
    await Clipboard.setStringAsync(publicUrl);
    onUpdated('Link copiado.');
  };

  const handleWhatsApp = async () => {
    const text = encodeURIComponent(`Participe de "${space.title}" comigo: ${publicUrl}`);
    const url = `https://wa.me/?text=${text}`;
    await Linking.openURL(url).catch(() =>
      Share.share({ message: `Participe de "${space.title}": ${publicUrl}`, url: publicUrl }),
    );
  };

  const handleNativeShare = async () => {
    await Share.share({ message: `Participe de "${space.title}": ${publicUrl}`, url: publicUrl });
  };

  const handleInviteDirect = async () => {
    const raw = inviteInput.trim();
    if (!raw) return;
    setBusyId('direct');
    try {
      if (raw.includes('@') && raw.includes('.')) {
        await inviteSpaceByEmail(space.slug, { email: raw, role });
        onUpdated(`Convite enviado por e-mail para ${raw}.`);
      } else {
        await addSpaceMember(space.slug, { handle: raw.replace(/^@/, ''), role });
        onUpdated(`Compartilhado com @${raw.replace(/^@/, '')}.`);
      }
      setInviteInput('');
    } catch (err: unknown) {
      onUpdated(err instanceof Error ? err.message : 'Erro ao enviar convite.');
    } finally {
      setBusyId(null);
    }
  };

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
        <View style={[styles.sheet, { backgroundColor: colors.bg, borderColor: colors.line }]}>
          <View style={[styles.handle, { backgroundColor: colors.line }]} />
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
              style={[styles.closeBtn, { backgroundColor: colors.surf }]}
              accessibilityLabel="Fechar compartilhamento"
            >
              <ProtoUiIcon name="close" size={18} color={colors.ink} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            <Text style={[styles.sectionLabel, { color: colors.muted }]}>Link & WhatsApp</Text>
            <View style={styles.shareActions}>
              <TouchableOpacity
                onPress={() => void handleCopy()}
                style={[styles.shareBtn, { backgroundColor: colors.surf }]}
              >
                <ProtoUiIcon name="content-copy" size={15} color={colors.ink} />
                <Text style={[styles.shareBtnText, { color: colors.ink }]}>Copiar link</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleWhatsApp()}
                style={[styles.shareBtn, { backgroundColor: colors.ink }]}
              >
                <ProtoUiIcon name="send" size={15} color={colors.bg} />
                <Text style={[styles.shareBtnText, { color: colors.bg }]}>WhatsApp</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleNativeShare()}
                style={[styles.iconBtn, { backgroundColor: colors.surf }]}
                accessibilityLabel="Mais opções de compartilhamento"
              >
                <ProtoUiIcon name="share" size={16} color={colors.ink} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.sectionLabel, { color: colors.muted, marginTop: 16 }]}>
              Convidar por @handle ou e-mail
            </Text>
            <View style={[styles.inviteRow, { backgroundColor: colors.surf, borderColor: colors.line }]}>
              <TextInput
                value={inviteInput}
                onChangeText={setInviteInput}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="@amigo ou email@exemplo.com"
                placeholderTextColor={colors.muted}
                style={[styles.inviteInput, { color: colors.ink }]}
                onSubmitEditing={() => void handleInviteDirect()}
              />
              <TouchableOpacity
                disabled={busyId === 'direct' || !inviteInput.trim()}
                onPress={() => void handleInviteDirect()}
                style={[styles.inviteSendBtn, { backgroundColor: colors.ink }]}
              >
                <Text style={[styles.inviteSendText, { color: colors.bg }]}>
                  {busyId === 'direct' ? '...' : 'Enviar'}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.sectionLabel, { color: colors.muted, marginTop: 16 }]}>
              Papel do convidado
            </Text>
            <View style={styles.roleRow}>
              {ROLE_OPTIONS.map((opt) => {
                const active = role === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    onPress={() => setRole(opt.value)}
                    style={[
                      styles.rolePill,
                      {
                        backgroundColor: active ? colors.ink : colors.surf,
                        borderColor: active ? colors.ink : colors.line,
                      },
                    ]}
                  >
                    <Text style={[styles.roleText, { color: active ? colors.bg : colors.ink }]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.sectionLabel, { color: colors.muted }]}>
              Rede Vito ({connections.length})
            </Text>
            {connections.length === 0 ? (
              <View style={[styles.emptyBox, { backgroundColor: colors.surf }]}>
                <Text style={[styles.emptyText, { color: colors.muted }]}>
                  Nenhuma conexão aceita ainda. Use o link ou e-mail acima para convidar qualquer pessoa.
                </Text>
              </View>
            ) : (
              connections.map((conn) => {
                const existing = memberByUserId.get(conn.peer_user_id);
                const isBusy = busyId === conn.peer_user_id || (existing ? busyId === existing.id : false);
                return (
                  <View key={conn.id} style={[styles.row, { backgroundColor: colors.surf }]}>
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
                        onPress={() => void handleRemove(existing.id)}
                        style={[styles.rowBtn, { backgroundColor: colors.redBg }]}
                      >
                        <Text style={[styles.rowBtnText, { color: colors.red }]}>
                          {isBusy ? '...' : 'Remover'}
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        disabled={isBusy}
                        onPress={() => void handleAdd(conn)}
                        style={[styles.rowBtn, { backgroundColor: colors.ink }]}
                      >
                        <Text style={[styles.rowBtnText, { color: colors.bg }]}>
                          {isBusy ? '...' : 'Convidar'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>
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
    maxHeight: '82%',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 26,
  },
  handle: { width: 36, height: 4, borderRadius: 999, alignSelf: 'center', marginBottom: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  title: { fontFamily: tokens.typography.family.bold, fontSize: 18, letterSpacing: -0.4 },
  subtitle: { fontFamily: tokens.typography.family.regular, fontSize: 13, marginTop: 2 },
  closeBtn: { width: 32, height: 32, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  sectionLabel: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  shareActions: { flexDirection: 'row', gap: 8 },
  shareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: 999,
    paddingHorizontal: 12,
  },
  shareBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
  iconBtn: { width: 40, height: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 14,
    paddingRight: 5,
    paddingVertical: 5,
    gap: 8,
  },
  inviteInput: { flex: 1, fontFamily: tokens.typography.family.regular, fontSize: 14 },
  inviteSendBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  inviteSendText: { fontFamily: tokens.typography.family.semibold, fontSize: 12 },
  roleRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  rolePill: {
    flex: 1,
    minHeight: 36,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleText: { fontFamily: tokens.typography.family.semibold, fontSize: 12 },
  list: { flexGrow: 0 },
  emptyBox: { borderRadius: v5Radii.md, padding: 14 },
  emptyText: { fontFamily: tokens.typography.family.regular, fontSize: 13, lineHeight: 19 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: v5Radii.md,
    padding: 12,
    marginBottom: 8,
    gap: 10,
  },
  rowInfo: { flex: 1 },
  rowTitle: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  rowSub: { fontFamily: tokens.typography.family.regular, fontSize: 12, marginTop: 2 },
  rowBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  rowBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 12 },
});
