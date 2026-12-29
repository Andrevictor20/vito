import React, { useEffect, useState } from 'react';
import { Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Rect } from 'react-native-svg';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { VitoSwitch } from '../../../components/ui/VitoSwitch';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { hapticFeedback } from '../../../theme/motion';
import { v6Radii } from '../../../theme/tokens';
import { PressableScale } from '../../../theme/vitoMotion';
import { copyToClipboard } from '../../../utils/device/clipboard';

const MEU_LINK_STORAGE_KEY = '@vito/meu_link_prefs_v1';

export interface MeuLinkState {
  handle: string;
  displayName: string;
  publicBooking: boolean;
  globalSearch: boolean;
  contactMatch: boolean;
}

interface MeuLinkSheetProps {
  visible: boolean;
  defaultName: string;
  defaultEmail?: string;
  onClose: () => void;
  onOpenBooking?: () => void;
}

const sanitizeHandle = (raw: string): string =>
  raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 24) || 'usuario';

const QrMatrixPreview: React.FC = () => (
  <View style={styles.qrFrame}>
    <Svg width={128} height={128} viewBox="0 0 100 100">
      <Rect width={100} height={100} fill="#FFFFFF" />
      <Rect x={6} y={6} width={24} height={24} rx={4} fill="#111113" />
      <Rect x={12} y={12} width={12} height={12} rx={2} fill="#FFFFFF" />
      <Rect x={15} y={15} width={6} height={6} fill="#111113" />
      <Rect x={70} y={6} width={24} height={24} rx={4} fill="#111113" />
      <Rect x={76} y={12} width={12} height={12} rx={2} fill="#FFFFFF" />
      <Rect x={79} y={15} width={6} height={6} fill="#111113" />
      <Rect x={6} y={70} width={24} height={24} rx={4} fill="#111113" />
      <Rect x={12} y={76} width={12} height={12} rx={2} fill="#FFFFFF" />
      <Rect x={15} y={79} width={6} height={6} fill="#111113" />
      <Rect x={40} y={8} width={8} height={8} fill="#111113" />
      <Rect x={54} y={14} width={8} height={8} fill="#111113" />
      <Rect x={40} y={24} width={8} height={8} fill="#111113" />
      <Rect x={8} y={40} width={8} height={8} fill="#111113" />
      <Rect x={24} y={48} width={8} height={8} fill="#111113" />
      <Rect x={40} y={40} width={20} height={20} rx={4} fill="#111113" />
      <Rect x={46} y={46} width={8} height={8} fill="#FFFFFF" />
      <Rect x={68} y={42} width={8} height={8} fill="#111113" />
      <Rect x={84} y={50} width={8} height={8} fill="#111113" />
      <Rect x={42} y={70} width={8} height={8} fill="#111113" />
      <Rect x={56} y={80} width={8} height={8} fill="#111113" />
      <Rect x={72} y={70} width={8} height={8} fill="#111113" />
      <Rect x={86} y={84} width={8} height={8} fill="#111113" />
      <Rect x={70} y={86} width={8} height={8} fill="#111113" />
      <Rect x={40} y={88} width={8} height={8} fill="#111113" />
    </Svg>
  </View>
);

/**
 * Folha "Meu link" (paridade com #sheetMeuLink do protótipo):
 * QR Code do @handle, ações rápidas Copiar/Compartilhar, edição de handle/nome
 * e controles de privacidade da negociação entre Vitos.
 */
export const MeuLinkSheet: React.FC<MeuLinkSheetProps> = ({
  visible,
  defaultName,
  defaultEmail,
  onClose,
  onOpenBooking,
}) => {
  const { colors } = useTheme();
  const baseHandle = sanitizeHandle(defaultName || defaultEmail?.split('@')[0] || 'usuario');

  const [state, setState] = useState<MeuLinkState>({
    handle: baseHandle,
    displayName: defaultName || 'Usuário',
    publicBooking: true,
    globalSearch: true,
    contactMatch: true,
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setCopied(false);
    void AsyncStorage.getItem(MEU_LINK_STORAGE_KEY).then((raw) => {
      if (!raw) {
        setState((prev) => ({
          ...prev,
          handle: baseHandle,
          displayName: defaultName || prev.displayName,
        }));
        return;
      }
      try {
        const parsed = JSON.parse(raw) as Partial<MeuLinkState>;
        setState((prev) => ({
          handle: parsed.handle ? sanitizeHandle(parsed.handle) : baseHandle,
          displayName: parsed.displayName ?? (defaultName || prev.displayName),
          publicBooking: parsed.publicBooking ?? prev.publicBooking,
          globalSearch: parsed.globalSearch ?? prev.globalSearch,
          contactMatch: parsed.contactMatch ?? prev.contactMatch,
        }));
      } catch {
        // fallback para valores iniciais
      }
    });
  }, [visible, baseHandle, defaultName]);

  const cleanHandle = sanitizeHandle(state.handle);
  const publicUrl = `https://vito.rasppi.cloud/@${cleanHandle}`;

  const handleCopy = async () => {
    hapticFeedback.medium();
    await copyToClipboard(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    hapticFeedback.light();
    await Share.share({
      message: `Converse e combine horários com meu Vito em ${publicUrl}`,
    }).catch(() => {});
  };

  const handleSave = async () => {
    hapticFeedback.selection();
    const nextState: MeuLinkState = {
      ...state,
      handle: cleanHandle,
      displayName: state.displayName.trim() || defaultName || 'Usuário',
    };
    setState(nextState);
    await AsyncStorage.setItem(MEU_LINK_STORAGE_KEY, JSON.stringify(nextState)).catch(() => {});
    onClose();
  };

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Meu link"
      subtitle="Quem pode negociar com o seu Vito"
    >
      <View style={styles.body}>
        <View style={[styles.qrCard, { borderBottomColor: colors.hairline }]}>
          <QrMatrixPreview />
          <Text style={[styles.handleText, { color: colors.ink }]}>@{cleanHandle}</Text>
          <Text style={[styles.urlText, { color: colors.muted }]}>{publicUrl}</Text>
          <View style={styles.qrActions}>
            <PressableScale
              style={[styles.ghostBtn, { borderColor: colors.hairline }]}
              onPress={() => void handleCopy()}
              accessibilityRole="button"
            >
              <ProtoUiIcon name={copied ? 'check' : 'content-copy'} size={17} color={colors.ink} />
              <Text style={[styles.ghostBtnText, { color: colors.ink }]}>
                {copied ? 'Copiado' : 'Copiar'}
              </Text>
            </PressableScale>
            <PressableScale
              style={[styles.darkBtn, { backgroundColor: colors.ink }]}
              onPress={() => void handleShare()}
              accessibilityRole="button"
            >
              <ProtoUiIcon name="share" size={17} color={colors.bg} />
              <Text style={[styles.darkBtnText, { color: colors.bg }]}>Compartilhar</Text>
            </PressableScale>
          </View>
        </View>

        <View style={styles.fieldsWrap}>
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: colors.muted }]}>Seu @handle na rede Vito</Text>
            <TextInput
              style={[styles.input, { borderColor: colors.hairline, backgroundColor: colors.surfaceContainerLow, color: colors.ink }]}
              value={state.handle}
              onChangeText={(val) => setState((prev) => ({ ...prev, handle: val }))}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="seu-handle"
              placeholderTextColor={colors.muted}
            />
            <Text style={[styles.supportText, { color: colors.muted }]}>
              Aparece no seu link público de agendamento
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: colors.muted }]}>Nome exibido</Text>
            <TextInput
              style={[styles.input, { borderColor: colors.hairline, backgroundColor: colors.surfaceContainerLow, color: colors.ink }]}
              value={state.displayName}
              onChangeText={(val) => setState((prev) => ({ ...prev, displayName: val }))}
              placeholder="Seu nome na rede"
              placeholderTextColor={colors.muted}
            />
          </View>
        </View>

        <View style={styles.togglesList}>
          <View style={styles.toggleRow}>
            <ProtoUiIcon name="calendar-today" size={20} color={colors.muted} />
            <View style={styles.toggleText}>
              <Text style={[styles.toggleTitle, { color: colors.ink }]}>Agendamento público</Text>
              <Text style={[styles.toggleSub, { color: colors.muted }]}>
                Permite escolher horários livres na sua página pública
              </Text>
            </View>
            <VitoSwitch
              value={state.publicBooking}
              onValueChange={(v) => setState((prev) => ({ ...prev, publicBooking: v }))}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

          <View style={styles.toggleRow}>
            <ProtoUiIcon name="search" size={20} color={colors.muted} />
            <View style={styles.toggleText}>
              <Text style={[styles.toggleTitle, { color: colors.ink }]}>Aparecer na busca global</Text>
              <Text style={[styles.toggleSub, { color: colors.muted }]}>
                Desative para impedir que outros pesquisem seu @handle
              </Text>
            </View>
            <VitoSwitch
              value={state.globalSearch}
              onValueChange={(v) => setState((prev) => ({ ...prev, globalSearch: v }))}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

          <View style={styles.toggleRow}>
            <ProtoUiIcon name="groups" size={20} color={colors.muted} />
            <View style={styles.toggleText}>
              <Text style={[styles.toggleTitle, { color: colors.ink }]}>Encontrar por contatos</Text>
              <Text style={[styles.toggleSub, { color: colors.muted }]}>
                Matching opt-in usando hash SHA-256 privado
              </Text>
            </View>
            <VitoSwitch
              value={state.contactMatch}
              onValueChange={(v) => setState((prev) => ({ ...prev, contactMatch: v }))}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

          <View style={styles.toggleRow}>
            <ProtoUiIcon name="shield" size={20} color={colors.acc} />
            <View style={styles.toggleText}>
              <Text style={[styles.toggleTitle, { color: colors.ink }]}>Só com aprovação</Text>
              <Text style={[styles.toggleSub, { color: colors.muted }]}>
                Toda negociação pede seu ok antes de fechar
              </Text>
            </View>
            <Text style={[styles.alwaysTag, { color: colors.acc }]}>Sempre</Text>
          </View>
        </View>

        {onOpenBooking ? (
          <TouchableOpacity
            style={[styles.bookingLinkRow, { borderTopColor: colors.hairline }]}
            onPress={() => {
              onClose();
              onOpenBooking();
            }}
            activeOpacity={0.7}
          >
            <Text style={[styles.bookingLinkText, { color: colors.ink }]}>
              Gerenciar links e horários de agendamento
            </Text>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </TouchableOpacity>
        ) : null}

        <View style={styles.actionsRow}>
          <PressableScale
            style={[styles.cancelBtn, { borderColor: colors.hairline }]}
            onPress={onClose}
            accessibilityRole="button"
          >
            <Text style={[styles.cancelBtnText, { color: colors.ink }]}>Cancelar</Text>
          </PressableScale>
          <PressableScale
            style={[styles.saveBtn, { backgroundColor: colors.ink }]}
            onPress={() => void handleSave()}
            accessibilityRole="button"
          >
            <Text style={[styles.saveBtnText, { color: colors.bg }]}>Salvar alterações</Text>
          </PressableScale>
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingBottom: 24, gap: 14 },
  qrCard: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  qrFrame: {
    width: 156,
    height: 156,
    borderRadius: v6Radii.lg,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  handleText: { fontFamily: 'Inter_700Bold', fontSize: 16, fontWeight: '700' },
  urlText: { fontFamily: 'Inter_500Medium', fontSize: 13.5, marginTop: 3, marginBottom: 14 },
  qrActions: { flexDirection: 'row', gap: 10 },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 46,
    paddingHorizontal: 18,
    borderRadius: v6Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  ghostBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14.5, fontWeight: '600' },
  darkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 46,
    paddingHorizontal: 18,
    borderRadius: v6Radii.pill,
  },
  darkBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14.5, fontWeight: '600' },
  fieldsWrap: { gap: 12 },
  field: { gap: 6 },
  fieldLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  input: {
    minHeight: 50,
    borderRadius: v6Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontFamily: 'Inter_400Regular',
    fontSize: 15.5,
  },
  supportText: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  togglesList: { marginTop: 2 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    minHeight: 60,
  },
  toggleText: { flex: 1, minWidth: 0 },
  toggleTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15.5, fontWeight: '600' },
  toggleSub: { fontFamily: 'Inter_400Regular', fontSize: 13.5, marginTop: 2, lineHeight: 18 },
  divider: { height: StyleSheet.hairlineWidth },
  alwaysTag: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  bookingLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bookingLinkText: { fontFamily: 'Inter_600SemiBold', fontSize: 14.5, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelBtn: {
    flex: 1,
    minHeight: 52,
    borderRadius: v6Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  saveBtn: {
    flex: 1.4,
    minHeight: 52,
    borderRadius: v6Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
});
