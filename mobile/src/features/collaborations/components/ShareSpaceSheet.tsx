import React, { useState } from 'react';
import {
  Linking,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import * as Clipboard from 'expo-clipboard';
import { buildPublicSpaceUrl } from '../../../config/publicUrl';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v6Radii } from '../../../theme/tokens';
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
    <VitoSheet visible={visible} onClose={onClose} title="Compartilhar" subtitle={space.title}>
      <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>Link & WhatsApp</Text>
        <View style={styles.shareActions}>
          <TouchableOpacity
            onPress={() => void handleCopy()}
            style={[styles.shareBtn, { backgroundColor: colors.surfaceContainer }]}
          >
            <ProtoUiIcon name="content-copy" size={15} color={colors.ink} />
            <Text style={[styles.shareBtnText, { color: colors.ink }]}>Copiar link</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => void handleWhatsApp()}
            style={[styles.shareBtn, { backgroundColor: colors.primary }]}
          >
            <ProtoUiIcon name="send" size={15} color={colors.onPrimary} />
            <Text style={[styles.shareBtnText, { color: colors.onPrimary }]}>WhatsApp</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => void handleNativeShare()}
            style={[styles.iconBtn, { backgroundColor: colors.surfaceContainer }]}
            accessibilityLabel="Mais opções de compartilhamento"
          >
            <ProtoUiIcon name="share" size={16} color={colors.ink} />
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionLabel, { color: colors.muted, marginTop: 16 }]}>
          Convidar por @handle ou e-mail
        </Text>
        <View style={[styles.inviteRow, { backgroundColor: colors.surfaceContainerHigh }]}>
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
            style={[styles.inviteSendBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.inviteSendText, { color: colors.onPrimary }]}>
              {busyId === 'direct' ? '...' : 'Enviar'}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionLabel, { color: colors.muted, marginTop: 16 }]}>
          Papel do convidado
        </Text>
        <View style={styles.roleRow}>
          <VitoOrgControl
            variant="segmented"
            value={role}
            onChange={(val) => setRole(val)}
            options={ROLE_OPTIONS.map((opt) => ({ key: opt.value, label: opt.label }))}
          />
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
          connections.map((conn, idx) => {
            const existing = memberByUserId.get(conn.peer_user_id);
            const isBusy = busyId === conn.peer_user_id || (existing ? busyId === existing.id : false);
            return (
              <View
                key={conn.id}
                style={[
                  styles.row,
                  idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                ]}
              >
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
                    style={[styles.rowBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={[styles.rowBtnText, { color: colors.onPrimary }]}>
                      {isBusy ? '...' : 'Convidar'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  sectionLabel: {
    fontFamily: tokens.typography.family.medium,
    fontSize: 13,
    marginBottom: 8,
  },
  shareActions: { flexDirection: 'row', gap: 8 },
  shareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    borderRadius: 999,
    paddingHorizontal: 12,
  },
  shareBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
  iconBtn: { width: 42, height: 42, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    paddingLeft: 16,
    paddingRight: 5,
    paddingVertical: 5,
    gap: 8,
  },
  inviteInput: { flex: 1, fontFamily: tokens.typography.family.regular, fontSize: 14.5 },
  inviteSendBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  inviteSendText: { fontFamily: tokens.typography.family.semibold, fontSize: 12.5 },
  roleRow: { marginBottom: 16 },
  list: { flexGrow: 0 },
  emptyBox: { borderRadius: v6Radii.md, padding: 14 },
  emptyText: { fontFamily: tokens.typography.family.regular, fontSize: 13, lineHeight: 19 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 2,
    gap: 10,
  },
  rowInfo: { flex: 1 },
  rowTitle: { fontFamily: tokens.typography.family.semibold, fontSize: 14.5 },
  rowSub: { fontFamily: tokens.typography.family.regular, fontSize: 12.5, marginTop: 2 },
  rowBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  rowBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 12.5 },
});
