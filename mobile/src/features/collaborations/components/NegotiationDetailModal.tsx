import React, { useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VitoArea } from '../../../components/ui/VitoArea';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { chatPromptBus } from '../../../services/dataSync';
import { tokens, v6Radii } from '../../../theme/tokens';
import type { ConnectionView, Negotiation } from '../services/collaborationsApi';
import { CollaborationActionSheet } from './CollaborationActionSheet';

interface NegotiationDetailModalProps {
  visible: boolean;
  negotiation: Negotiation | null;
  connection?: ConnectionView | null;
  onClose: () => void;
  onApprove: (id: string) => void;
  onDecline: (id: string) => void;
  onReschedule: () => void;
  onOpenMyLink: () => void;
}

function formatSlotLabel(startIso?: string): string {
  if (!startIso) return 'Horário em definição entre os Vitos';
  try {
    return new Date(startIso).toLocaleString('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return startIso;
  }
}

/**
 * Detalhe e linha do tempo viva de uma negociação Vito <-> Vito (paridade com viewColabDetail).
 */
export const NegotiationDetailModal: React.FC<NegotiationDetailModalProps> = ({
  visible,
  negotiation,
  connection,
  onClose,
  onApprove,
  onDecline,
  onReschedule,
  onOpenMyLink,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: winWidth } = useWindowDimensions();
  const webOverlayWidth = Math.min(winWidth, 520);
  const [menuVisible, setMenuVisible] = useState(false);

  if (!negotiation) return null;

  const isConfirmed = negotiation.status === 'confirmed';
  const isWaiting = negotiation.status === 'awaiting_approval';
  const peerLabel = connection?.peer_name || (connection ? `@${connection.peer_handle}` : 'seu contato');
  const slotText = formatSlotLabel(negotiation.selected_slot?.start);

  const statusBadge = isConfirmed
    ? 'Confirmado'
    : isWaiting
      ? 'Aguardando'
      : negotiation.status === 'open'
        ? 'Em troca'
        : 'Encerrada';

  const topPad =
    Platform.OS === 'android'
      ? Math.max((StatusBar.currentHeight || 0) + 12, insets.top + 8, 36)
      : Math.max(insets.top + 8, 16);

  const handleShare = () => {
    void Share.share({
      message: `Negociação Vito ⇄ Vito: ${negotiation.topic} — ${slotText}`,
    });
  };

  const handleAskVito = () => {
    onClose();
    chatPromptBus.askAssistant(`O que preparar para "${negotiation.topic}" (${slotText})?`);
  };

  const handleMenu = () => {
    setMenuVisible(true);
  };

  const step3Title = isConfirmed
    ? 'Confirmado na agenda dos dois'
    : isWaiting
      ? negotiation.initiator_approved && !negotiation.responder_approved
        ? 'Você aprovou · aguardando o outro lado'
        : 'Aguardando sua confirmação'
      : negotiation.status === 'open'
        ? 'Buscando janela compatível'
        : 'Negociação encerrada';

  const step3Sub = isConfirmed
    ? `${slotText} · lembrete 1h antes`
    : isWaiting
      ? `${slotText} · toque em Confirmar para fechar`
      : `Duração prevista de ${negotiation.duration_min} min`;

  const step3Bg = isConfirmed ? colors.greenBg : isWaiting ? colors.finBg : colors.surfaceContainerHigh;
  const step3Fg = isConfirmed ? colors.acc : isWaiting ? colors.fin : colors.muted;
  const step3Icon = isConfirmed ? 'check' : isWaiting ? 'schedule' : 'close';

  const content = (
    <VitoArea
      visible={visible}
      onBack={onClose}
      style={{
        backgroundColor: colors.bg,
        width: Platform.OS === 'web' ? webOverlayWidth : '100%',
        alignSelf: 'center',
        flex: 1,
      }}
    >
      <View style={[styles.root, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { paddingTop: topPad, borderBottomColor: colors.hairline }]}>
          <TouchableOpacity onPress={onClose} style={styles.iconBtn} accessibilityLabel="Voltar">
            <ProtoUiIcon name="chevron-left" size={22} color={colors.ink} />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={[styles.headerTitle, { color: colors.ink }]} numberOfLines={1}>
              {negotiation.topic}
            </Text>
            <View style={styles.liveRow}>
              <View
                style={[
                  styles.liveDot,
                  { backgroundColor: isConfirmed || isWaiting ? colors.acc : colors.muted },
                ]}
              />
              <Text style={[styles.headerSub, { color: colors.muted }]}>
                {isConfirmed ? 'Ao vivo' : statusBadge} · 2 participante(s)
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={handleShare} style={styles.iconBtn} accessibilityLabel="Compartilhar">
            <ProtoUiIcon name="share" size={18} color={colors.ink} />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleMenu} style={styles.iconBtn} accessibilityLabel="Mais opções">
            <ProtoUiIcon name="more-horiz" size={18} color={colors.ink} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <View style={styles.kickerRow}>
            <Text style={[styles.kickerText, { color: colors.muted }]}>Negociação entre Vitos</Text>
            <View style={[styles.countBadge, { backgroundColor: colors.surfaceContainerHigh }]}>
              <Text style={[styles.countBadgeText, { color: colors.ink }]}>{statusBadge}</Text>
            </View>
          </View>

          <View style={styles.timeline}>
            <View style={styles.tlRow}>
              <View style={[styles.tlConnector, { backgroundColor: colors.hairline }]} />
              <View style={[styles.tile, { backgroundColor: colors.purpleBg }]}>
                <ProtoUiIcon name="groups" size={18} color={colors.purple} />
              </View>
              <View style={styles.tlGrow}>
                <Text style={[styles.tlTitle, { color: colors.ink }]}>Seu Vito propôs</Text>
                <Text style={[styles.tlSub, { color: colors.muted }]}>
                  {negotiation.topic} · {negotiation.duration_min} min
                </Text>
              </View>
              <Text style={[styles.tlTime, { color: colors.muted }]}>
                {negotiation.round_count > 1 ? `rodada ${negotiation.round_count}` : 'enviado'}
              </Text>
            </View>

            <View style={styles.tlRow}>
              <View style={[styles.tlConnector, { backgroundColor: colors.hairline }]} />
              <View style={[styles.tile, { backgroundColor: colors.blueBg }]}>
                <ProtoUiIcon name="chat" size={18} color={colors.blue} />
              </View>
              <View style={styles.tlGrow}>
                <Text style={[styles.tlTitle, { color: colors.ink }]}>
                  O Vito de {peerLabel} respondeu
                </Text>
                <Text style={[styles.tlSub, { color: colors.muted }]}>{slotText}</Text>
              </View>
              <Text style={[styles.tlTime, { color: colors.muted }]}>sincronizado</Text>
            </View>

            <View style={[styles.tlRow, styles.tlRowLast]}>
              <View style={[styles.tile, { backgroundColor: step3Bg }]}>
                <ProtoUiIcon name={step3Icon} size={18} color={step3Fg} />
              </View>
              <View style={styles.tlGrow}>
                <Text style={[styles.tlTitle, { color: colors.ink }]}>{step3Title}</Text>
                <Text style={[styles.tlSub, { color: colors.muted }]}>{step3Sub}</Text>
              </View>
              <Text style={[styles.tlTime, { color: colors.muted }]}>agenda</Text>
            </View>
          </View>

          {isWaiting && (
            <View style={styles.approveRow}>
              <TouchableOpacity
                onPress={() => {
                  onApprove(negotiation.id);
                  onClose();
                }}
                style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>Confirmar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  onDecline(negotiation.id);
                  onClose();
                }}
                style={[styles.softBtn, { backgroundColor: colors.surfaceContainer }]}
              >
                <Text style={[styles.softBtnText, { color: colors.ink }]}>Recusar</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.duoActions}>
            <TouchableOpacity
              onPress={() => {
                onClose();
                onReschedule();
              }}
              style={[styles.ghostAction, { backgroundColor: colors.surfaceContainer }]}
            >
              <ProtoUiIcon name="calendar-today" size={16} color={colors.ink} />
              <Text style={[styles.ghostActionText, { color: colors.ink }]}>Remarcar</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleAskVito}
              style={[styles.ghostAction, { backgroundColor: colors.surfaceContainer }]}
            >
              <ProtoUiIcon name="auto-awesome" size={16} color={colors.ink} />
              <Text style={[styles.ghostActionText, { color: colors.ink }]}>Perguntar ao Vito</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={() => {
              onClose();
              onOpenMyLink();
            }}
            style={[styles.fullGhostBtn, { backgroundColor: colors.surfaceContainer }]}
          >
            <ProtoUiIcon name="link" size={16} color={colors.ink} />
            <Text style={[styles.ghostActionText, { color: colors.ink }]}>Meu link de colaboração</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
      <CollaborationActionSheet
        visible={menuVisible}
        target={menuVisible ? { kind: 'neg', neg: negotiation } : null}
        onClose={() => setMenuVisible(false)}
        onRescheduleNeg={() => {
          setMenuVisible(false);
          onReschedule();
        }}
        onDeclineNeg={(id) => {
          onDecline(id);
          onClose();
        }}
      />
    </VitoArea>
  );

  if (Platform.OS === 'web') {
    if (!visible) return null;
    return <View style={styles.webOverlay}>{content}</View>;
  }

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      {content}
    </Modal>
  );
};

const styles = StyleSheet.create({
  webOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1100,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, minWidth: 0 },
  headerTitle: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 18,
    letterSpacing: -0.3,
  },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  liveDot: { width: 7, height: 7, borderRadius: 999 },
  headerSub: { fontFamily: tokens.typography.family.regular, fontSize: 12.5 },
  body: { padding: 18, paddingBottom: 40, gap: 14 },
  kickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginTop: 4,
  },
  kickerText: { fontFamily: tokens.typography.family.medium, fontSize: 14 },
  countBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  countBadgeText: { fontFamily: tokens.typography.family.semibold, fontSize: 12 },
  timeline: { marginTop: 4 },
  tlRow: { flexDirection: 'row', gap: 14, position: 'relative', paddingBottom: 22 },
  tlRowLast: { paddingBottom: 4 },
  tlConnector: {
    position: 'absolute',
    left: 19,
    top: 44,
    bottom: 0,
    width: 2,
  },
  tile: {
    width: 40,
    height: 40,
    borderRadius: v6Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  tlGrow: { flex: 1, minWidth: 0, paddingTop: 2 },
  tlTitle: { fontFamily: tokens.typography.family.semibold, fontSize: 15.5, lineHeight: 20 },
  tlSub: { fontFamily: tokens.typography.family.regular, fontSize: 13.5, marginTop: 2, lineHeight: 19 },
  tlTime: { fontFamily: tokens.typography.family.semibold, fontSize: 12, paddingTop: 4 },
  approveRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  primaryBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  softBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  softBtnText: { fontFamily: tokens.typography.family.medium, fontSize: 14 },
  duoActions: { flexDirection: 'row', gap: 12, marginTop: 4 },
  ghostAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: 999,
    paddingHorizontal: 12,
  },
  fullGhostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: 999,
    paddingHorizontal: 16,
  },
  ghostActionText: { fontFamily: tokens.typography.family.semibold, fontSize: 13.5 },
});
