import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { buildPublicHandleUrl } from '../../../config/publicUrl';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v5Radii } from '../../../theme/tokens';
import {
  NetworkProfile,
  fetchNetworkProfile,
  updateNetworkProfile,
} from '../services/collaborationsApi';
import { QrCodeSvg } from './QrCodeSvg';

interface MyLinkSheetProps {
  visible: boolean;
  onClose: () => void;
  onUpdated?: (profile: NetworkProfile) => void;
}

export const MyLinkSheet: React.FC<MyLinkSheetProps> = ({ visible, onClose, onUpdated }) => {
  const { colors } = useTheme();
  const [profile, setProfile] = useState<NetworkProfile | null>(null);
  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [publicBooking, setPublicBooking] = useState(false);
  const [globalSearchVisible, setGlobalSearchVisible] = useState(true);
  const [contactsHash, setContactsHash] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    setFeedback(null);
    fetchNetworkProfile()
      .then((p) => {
        setProfile(p);
        setHandle(p.handle_normalized);
        setDisplayName(p.display_name);
        setPublicBooking(p.public_booking_enabled);
        setGlobalSearchVisible(p.discoverable_by !== 'link_only');
        setContactsHash(p.discoverable_by === 'contacts_hash');
      })
      .catch(() => setFeedback('Não foi possível carregar seu perfil.'))
      .finally(() => setLoading(false));
  }, [visible]);

  const currentHandle = (profile?.handle_normalized || handle || 'voce').replace(/^@/, '');
  const publicUrl = buildPublicHandleUrl(currentHandle);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const discoverableBy: NetworkProfile['discoverable_by'] = !globalSearchVisible
        ? 'link_only'
        : contactsHash
          ? 'contacts_hash'
          : 'handle_only';
      const updated = await updateNetworkProfile({
        handle: handle.trim().replace(/^@/, '').toLowerCase(),
        display_name: displayName.trim(),
        public_booking_enabled: publicBooking,
        discoverable_by: discoverableBy,
      });
      setProfile(updated);
      setHandle(updated.handle_normalized);
      onUpdated?.(updated);
      setFeedback('Perfil salvo.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Handle inválido ou indisponível.';
      setFeedback(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    await Clipboard.setStringAsync(publicUrl);
    setFeedback('Link copiado.');
  };

  const handleShare = async () => {
    await Share.share({
      message: `Conecte-se comigo no Vito: ${publicUrl}`,
      url: publicUrl,
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: colors.bg, borderColor: colors.line }]}>
          <View style={[styles.handle, { backgroundColor: colors.line }]} />
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.ink }]}>Meu link</Text>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surf }]}
              accessibilityLabel="Fechar Meu link"
            >
              <ProtoUiIcon name="close" size={18} color={colors.ink} />
            </TouchableOpacity>
          </View>

          {loading ? (
            <ActivityIndicator color={colors.ink} style={styles.loader} />
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
              <View style={[styles.qrCard, { backgroundColor: colors.surf, borderColor: colors.line }]}>
                <QrCodeSvg value={publicUrl} size={120} color={colors.ink} backgroundColor={colors.bg} />
                <Text style={[styles.qrHandle, { color: colors.ink }]}>@{currentHandle}</Text>
                <Text style={[styles.qrUrl, { color: colors.muted }]} numberOfLines={1}>
                  {publicUrl}
                </Text>
                <View style={styles.qrActions}>
                  <TouchableOpacity
                    onPress={() => void handleCopy()}
                    style={[styles.qrBtn, { backgroundColor: colors.bg, borderColor: colors.line }]}
                  >
                    <ProtoUiIcon name="content-copy" size={14} color={colors.ink} />
                    <Text style={[styles.qrBtnText, { color: colors.ink }]}>Copiar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => void handleShare()}
                    style={[styles.qrBtn, { backgroundColor: colors.ink, borderColor: colors.ink }]}
                  >
                    <ProtoUiIcon name="share" size={14} color={colors.bg} />
                    <Text style={[styles.qrBtnText, { color: colors.bg }]}>Compartilhar</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <Text style={[styles.label, { color: colors.muted }]}>Seu @handle na Rede Vito</Text>
              <View style={[styles.inputRow, { backgroundColor: colors.surf, borderColor: colors.line }]}>
                <Text style={[styles.atPrefix, { color: colors.muted }]}>@</Text>
                <TextInput
                  value={handle}
                  onChangeText={setHandle}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.input, { color: colors.ink }]}
                  placeholder="seu_nome"
                  placeholderTextColor={colors.muted}
                />
              </View>

              <Text style={[styles.label, { color: colors.muted }]}>Nome exibido</Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                style={[
                  styles.fullInput,
                  { backgroundColor: colors.surf, borderColor: colors.line, color: colors.ink },
                ]}
                placeholder="Seu nome"
                placeholderTextColor={colors.muted}
              />

              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={[styles.switchTitle, { color: colors.ink }]}>Agendamento público</Text>
                  <Text style={[styles.switchSub, { color: colors.muted }]}>
                    Permite escolher horários livres na sua página pública
                  </Text>
                </View>
                <Switch
                  value={publicBooking}
                  onValueChange={setPublicBooking}
                  trackColor={{ false: colors.line, true: colors.ink }}
                  thumbColor={colors.bg}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={[styles.switchTitle, { color: colors.ink }]}>Aparecer na busca global</Text>
                  <Text style={[styles.switchSub, { color: colors.muted }]}>
                    Desative para impedir que outros pesquisem seu @handle
                  </Text>
                </View>
                <Switch
                  value={globalSearchVisible}
                  onValueChange={setGlobalSearchVisible}
                  trackColor={{ false: colors.line, true: colors.ink }}
                  thumbColor={colors.bg}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={[styles.switchTitle, { color: colors.ink }]}>Encontrar por contatos</Text>
                  <Text style={[styles.switchSub, { color: colors.muted }]}>
                    Matching opt-in usando hash SHA-256 privado
                  </Text>
                </View>
                <Switch
                  value={contactsHash}
                  onValueChange={setContactsHash}
                  trackColor={{ false: colors.line, true: colors.ink }}
                  thumbColor={colors.bg}
                />
              </View>

              {feedback && (
                <Text style={[styles.feedback, { color: colors.ink }]}>{feedback}</Text>
              )}

              <TouchableOpacity
                onPress={() => void handleSave()}
                activeOpacity={0.85}
                style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
              >
                <Text style={[styles.primaryBtnText, { color: colors.bg }]}>
                  {saving ? 'Salvando...' : 'Salvar alterações'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    borderTopLeftRadius: v5Radii.sheet,
    borderTopRightRadius: v5Radii.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 26,
    maxHeight: '88%',
  },
  handle: { width: 36, height: 4, borderRadius: 999, alignSelf: 'center', marginBottom: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  title: { fontFamily: tokens.typography.family.bold, fontSize: 18, letterSpacing: -0.4 },
  closeBtn: { width: 32, height: 32, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  loader: { paddingVertical: 32 },
  body: { gap: 10, paddingBottom: 8 },
  qrCard: {
    alignItems: 'center',
    borderRadius: v5Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 8,
    marginBottom: 4,
  },
  qrHandle: { fontFamily: tokens.typography.family.bold, fontSize: 16, letterSpacing: -0.2 },
  qrUrl: { fontFamily: tokens.typography.family.regular, fontSize: 12 },
  qrActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  qrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  qrBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 12 },
  label: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 4,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
  },
  atPrefix: { fontFamily: tokens.typography.family.semibold, fontSize: 15, marginRight: 4 },
  input: { flex: 1, fontFamily: tokens.typography.family.regular, paddingVertical: 10, fontSize: 15 },
  fullInput: {
    fontFamily: tokens.typography.family.regular,
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  switchText: { flex: 1, paddingRight: 12 },
  switchTitle: { fontFamily: tokens.typography.family.medium, fontSize: 14 },
  switchSub: { fontFamily: tokens.typography.family.regular, fontSize: 12, marginTop: 2 },
  feedback: { fontFamily: tokens.typography.family.medium, fontSize: 13, textAlign: 'center', marginTop: 4 },
  primaryBtn: {
    minHeight: 46,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  primaryBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
});
