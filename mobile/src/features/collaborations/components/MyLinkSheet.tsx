import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import {
  NetworkProfile,
  fetchNetworkProfile,
  updateNetworkProfile,
} from '../services/collaborationsApi';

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
    const h = (profile?.handle_normalized || handle).replace(/^@/, '');
    if (!h) return;
    await Clipboard.setStringAsync(`https://vito.app/@${h}`);
    setFeedback('Link copiado.');
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.ink }]}>Meu link</Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Fechar Meu link">
              <ProtoUiIcon name="close" size={22} color={colors.muted} />
            </TouchableOpacity>
          </View>

          {loading ? (
            <ActivityIndicator color={colors.accent} style={styles.loader} />
          ) : (
            <View style={styles.body}>
              <Text style={[styles.label, { color: colors.muted }]}>Seu @handle na Rede Vito</Text>
              <View style={[styles.inputRow, { backgroundColor: colors.bg, borderColor: colors.line }]}>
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
                style={[styles.fullInput, { backgroundColor: colors.bg, borderColor: colors.line, color: colors.ink }]}
                placeholder="Seu nome"
                placeholderTextColor={colors.muted}
              />

              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={[styles.switchTitle, { color: colors.ink }]}>Agendamento público</Text>
                  <Text style={[styles.switchSub, { color: colors.muted }]}>
                    Permite que externos marquem via vito.app/@{handle || 'voce'}
                  </Text>
                </View>
                <Switch value={publicBooking} onValueChange={setPublicBooking} />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={[styles.switchTitle, { color: colors.ink }]}>Aparecer na busca global</Text>
                  <Text style={[styles.switchSub, { color: colors.muted }]}>
                    Desative para impedir que outros pesquisem seu @handle
                  </Text>
                </View>
                <Switch value={globalSearchVisible} onValueChange={setGlobalSearchVisible} />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={[styles.switchTitle, { color: colors.ink }]}>Encontrar por contatos</Text>
                  <Text style={[styles.switchSub, { color: colors.muted }]}>
                    Matching opt-in usando hash SHA-256 privado
                  </Text>
                </View>
                <Switch value={contactsHash} onValueChange={setContactsHash} />
              </View>

              {feedback && (
                <Text style={[styles.feedback, { color: colors.accent }]}>{feedback}</Text>
              )}

              <View style={styles.actions}>
                <TouchableOpacity
                  onPress={handleCopy}
                  activeOpacity={0.8}
                  style={[styles.secondaryBtn, { borderColor: colors.line }]}
                >
                  <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Copiar link</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleSave}
                  activeOpacity={0.8}
                  style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
                >
                  <Text style={[styles.primaryBtnText, { color: colors.bg }]}>
                    {saving ? 'Salvando...' : 'Salvar'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, padding: 20, paddingBottom: 32 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  title: { fontSize: 18, fontWeight: '700' },
  loader: { paddingVertical: 32 },
  body: { gap: 12 },
  label: { fontSize: 12, fontWeight: '600', marginTop: 4 },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, paddingHorizontal: 12 },
  atPrefix: { fontSize: 16, fontWeight: '600', marginRight: 4 },
  input: { flex: 1, paddingVertical: 10, fontSize: 15 },
  fullInput: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  switchText: { flex: 1, paddingRight: 12 },
  switchTitle: { fontSize: 14, fontWeight: '600' },
  switchSub: { fontSize: 12, marginTop: 2 },
  feedback: { fontSize: 13, fontWeight: '500', textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  secondaryBtn: { flex: 1, minHeight: 46, borderWidth: 1, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  secondaryBtnText: { fontSize: 14, fontWeight: '600' },
  primaryBtn: { flex: 1, minHeight: 46, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { fontSize: 14, fontWeight: '700' },
});
