import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { VitoSwitch } from '../../../components/ui/VitoSwitch';
import * as Clipboard from 'expo-clipboard';
import { buildPublicHandleUrl } from '../../../config/publicUrl';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v6Radii } from '../../../theme/tokens';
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
    <VitoSheet visible={visible} onClose={onClose} title="Meu link">
      {loading ? (
        <ActivityIndicator color={colors.ink} style={styles.loader} />
      ) : (
        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
          <View style={[styles.qrCard, { borderBottomColor: colors.hairline }]}>
            <QrCodeSvg value={publicUrl} size={120} color={colors.ink} backgroundColor={colors.bg} />
            <Text style={[styles.qrHandle, { color: colors.ink }]}>@{currentHandle}</Text>
            <Text style={[styles.qrUrl, { color: colors.muted }]} numberOfLines={1}>
              {publicUrl}
            </Text>
            <View style={styles.qrActions}>
              <TouchableOpacity
                onPress={() => void handleCopy()}
                style={[styles.qrBtn, { backgroundColor: colors.surfaceContainer }]}
              >
                <ProtoUiIcon name="content-copy" size={14} color={colors.ink} />
                <Text style={[styles.qrBtnText, { color: colors.ink }]}>Copiar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleShare()}
                style={[styles.qrBtn, { backgroundColor: colors.primary }]}
              >
                <ProtoUiIcon name="share" size={14} color={colors.onPrimary} />
                <Text style={[styles.qrBtnText, { color: colors.onPrimary }]}>Compartilhar</Text>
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
            <VitoSwitch
              value={publicBooking}
              onValueChange={setPublicBooking}
              accessibilityLabel="Agendamento público"
            />
          </View>

          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={[styles.switchTitle, { color: colors.ink }]}>Aparecer na busca global</Text>
              <Text style={[styles.switchSub, { color: colors.muted }]}>
                Desative para impedir que outros pesquisem seu @handle
              </Text>
            </View>
            <VitoSwitch
              value={globalSearchVisible}
              onValueChange={setGlobalSearchVisible}
              accessibilityLabel="Aparecer na busca global"
            />
          </View>

          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={[styles.switchTitle, { color: colors.ink }]}>Encontrar por contatos</Text>
              <Text style={[styles.switchSub, { color: colors.muted }]}>
                Matching opt-in usando hash SHA-256 privado
              </Text>
            </View>
            <VitoSwitch
              value={contactsHash}
              onValueChange={setContactsHash}
              accessibilityLabel="Encontrar por contatos"
            />
          </View>

          <View style={[styles.switchRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline, paddingTop: 10 }]}>
            <View style={[styles.shieldIcon, { backgroundColor: colors.greenBg }]}>
              <ProtoUiIcon name="shield" size={16} color={colors.acc} />
            </View>
            <View style={styles.switchText}>
              <Text style={[styles.switchTitle, { color: colors.ink }]}>Só com aprovação</Text>
              <Text style={[styles.switchSub, { color: colors.muted }]}>
                Toda negociação pede seu ok antes de fechar
              </Text>
            </View>
            <View style={[styles.alwaysPill, { backgroundColor: colors.greenBg }]}>
              <Text style={[styles.alwaysPillText, { color: colors.acc }]}>Sempre</Text>
            </View>
          </View>

          {feedback && (
            <Text style={[styles.feedback, { color: colors.ink }]}>{feedback}</Text>
          )}
        </ScrollView>
      )}
      {!loading && (
        <View style={[styles.footerRow, { borderTopColor: colors.hairline }]}>
          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.85}
            style={[styles.secondaryBtn, { backgroundColor: colors.surfaceContainer }]}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Cancelar</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => void handleSave()}
            activeOpacity={0.85}
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>
              {saving ? 'Salvando...' : 'Salvar alterações'}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  scroll: { maxHeight: 440 },
  loader: { paddingVertical: 32 },
  body: { gap: 10, paddingBottom: 8 },
  qrCard: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
    paddingBottom: 18,
    gap: 8,
    marginBottom: 6,
  },
  qrHandle: { fontFamily: tokens.typography.family.bold, fontSize: 16, letterSpacing: -0.2 },
  qrUrl: { fontFamily: tokens.typography.family.regular, fontSize: 13 },
  qrActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  qrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    minHeight: 42,
    borderRadius: 999,
  },
  qrBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
  label: {
    fontFamily: tokens.typography.family.medium,
    fontSize: 13,
    marginTop: 4,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: v6Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
  },
  atPrefix: { fontFamily: tokens.typography.family.semibold, fontSize: 15, marginRight: 4 },
  input: { flex: 1, fontFamily: tokens.typography.family.regular, paddingVertical: 11, fontSize: 15 },
  fullInput: {
    fontFamily: tokens.typography.family.regular,
    borderRadius: v6Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, gap: 10 },
  shieldIcon: { width: 34, height: 34, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  alwaysPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  alwaysPillText: { fontFamily: tokens.typography.family.semibold, fontSize: 12 },
  switchText: { flex: 1, paddingRight: 8 },
  switchTitle: { fontFamily: tokens.typography.family.semibold, fontSize: 14.5 },
  switchSub: { fontFamily: tokens.typography.family.regular, fontSize: 12.5, marginTop: 2 },
  feedback: { fontFamily: tokens.typography.family.medium, fontSize: 13, textAlign: 'center', marginTop: 4 },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontFamily: tokens.typography.family.medium, fontSize: 14 },
  primaryBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
});
