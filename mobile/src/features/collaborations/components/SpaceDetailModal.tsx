import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { buildPublicSpaceUrl } from '../../../config/publicUrl';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v5Radii } from '../../../theme/tokens';
import {
  Space,
  applySpaceOp,
  askSpaceVito,
  remindSpaceParticipants,
} from '../services/collaborationsApi';

interface SpaceDetailModalProps {
  visible: boolean;
  space: Space | null;
  onClose: () => void;
  onShare: (space: Space) => void;
  onDelete: (space: Space) => void;
  onUpdated: (msg?: string) => void;
}

interface ParsedSpaceState {
  options?: string[];
  votes?: Record<string, string[]>;
  items?: Array<{ id: string; title: string; done?: boolean; assignee?: string }>;
  status?: 'active' | 'completed';
  winner?: string;
}

export const SpaceDetailModal: React.FC<SpaceDetailModalProps> = ({
  visible,
  space,
  onClose,
  onShare,
  onDelete,
  onUpdated,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [newEntry, setNewEntry] = useState('');
  const [vitoPrompt, setVitoPrompt] = useState('');
  const [vitoReply, setVitoReply] = useState<string | null>(null);
  const [askingVito, setAskingVito] = useState(false);
  const [busy, setBusy] = useState(false);

  const state = useMemo<ParsedSpaceState>(() => {
    if (!space?.state_json) return {};
    try {
      return JSON.parse(space.state_json) as ParsedSpaceState;
    } catch {
      return {};
    }
  }, [space?.state_json]);

  if (!space) return null;

  const publicUrl = buildPublicSpaceUrl(space.slug);
  const topPad =
    Platform.OS === 'android'
      ? Math.max((StatusBar.currentHeight || 0) + 12, insets.top + 8, 36)
      : Math.max(insets.top + 8, 16);

  const options = state.options ?? [];
  const votes = state.votes ?? {};
  const totalVotes = options.reduce((acc, opt) => acc + (votes[opt]?.length ?? 0), 0);
  const leaderOpt = options.reduce<{ opt: string; count: number }>(
    (best, opt) => {
      const c = votes[opt]?.length ?? 0;
      return c > best.count ? { opt, count: c } : best;
    },
    { opt: '', count: 0 },
  );
  const isCompleted = state.status === 'completed';

  const handleVote = async (opt: string) => {
    if (isCompleted || busy) return;
    setBusy(true);
    try {
      await applySpaceOp(space.slug, { type: 'toggle_vote', path: 'votes', item_id: opt });
      onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const handleAddOptionOrItem = async () => {
    const label = newEntry.trim();
    if (!label || busy) return;
    setBusy(true);
    try {
      if (space.kind === 'poll') {
        await applySpaceOp(space.slug, { type: 'push', path: 'options', value: label });
      } else {
        await applySpaceOp(space.slug, {
          type: 'upsert_item',
          path: 'items',
          item_id: `item-${Date.now()}`,
          value: { id: `item-${Date.now()}`, title: label, done: false },
        });
      }
      setNewEntry('');
      onUpdated('Adicionado.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleItem = async (item: { id: string; title: string; done?: boolean }) => {
    if (busy) return;
    setBusy(true);
    try {
      await applySpaceOp(space.slug, {
        type: 'upsert_item',
        path: 'items',
        item_id: item.id,
        value: { ...item, done: !item.done },
      });
      onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmWinner = async () => {
    if (!leaderOpt.opt || busy) return;
    setBusy(true);
    try {
      await applySpaceOp(space.slug, { type: 'set', path: 'winner', value: leaderOpt.opt });
      await applySpaceOp(space.slug, { type: 'set', path: 'status', value: 'completed' });
      onUpdated(`Vencedor confirmado: ${leaderOpt.opt}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRemind = async () => {
    setBusy(true);
    try {
      const res = await remindSpaceParticipants(space.slug);
      onUpdated(
        res.reminded > 0
          ? `Lembrete enviado para ${res.reminded} participante(s).`
          : 'Compartilhe o link para lembrar convidados.',
      );
    } catch {
      await Share.share({ message: `Lembrete: participe em "${space.title}" — ${publicUrl}`, url: publicUrl });
    } finally {
      setBusy(false);
    }
  };

  const handleAskVito = async () => {
    const q = vitoPrompt.trim() || 'Resuma o status atual e sugira o próximo passo.';
    setAskingVito(true);
    try {
      const res = await askSpaceVito(space.slug, q);
      setVitoReply(res.reply);
      setVitoPrompt('');
    } catch {
      setVitoReply('Não foi possível consultar o Vito agora.');
    } finally {
      setAskingVito(false);
    }
  };

  const handleMoreMenu = () => {
    Alert.alert(space.title, 'Opções da colaboração', [
      { text: 'Copiar link', onPress: () => void Clipboard.setStringAsync(publicUrl).then(() => onUpdated('Link copiado.')) },
      { text: 'Abrir no navegador', onPress: () => void Linking.openURL(publicUrl) },
      { text: 'Apagar', style: 'destructive', onPress: () => { onClose(); onDelete(space); } },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: colors.page }]}>
        <View style={[styles.header, { paddingTop: topPad, borderBottomColor: colors.line }]}>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.roundBtn, { backgroundColor: colors.bg, borderColor: colors.line }]}
            accessibilityLabel="Voltar"
          >
            <ProtoUiIcon name="chevron-left" size={20} color={colors.ink} />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={[styles.headerTitle, { color: colors.ink }]} numberOfLines={1}>
              {space.title}
            </Text>
            <View style={styles.liveRow}>
              <View style={[styles.liveDot, { backgroundColor: isCompleted ? colors.muted : colors.acc }]} />
              <Text style={[styles.headerSub, { color: colors.muted }]}>
                {isCompleted ? 'Concluída' : 'Ao vivo'} · {(space.members?.length ?? 1)} participante(s)
              </Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={() => onShare(space)}
            style={[styles.roundBtn, { backgroundColor: colors.bg, borderColor: colors.line }]}
            accessibilityLabel="Compartilhar"
          >
            <ProtoUiIcon name="share" size={17} color={colors.ink} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleMoreMenu}
            style={[styles.roundBtn, { backgroundColor: colors.bg, borderColor: colors.line }]}
            accessibilityLabel="Mais opções"
          >
            <ProtoUiIcon name="more-horiz" size={18} color={colors.ink} />
          </TouchableOpacity>
        </View>

        {space.kind === 'custom_artifact' ? (
          <WebView
            source={{ uri: publicUrl }}
            style={styles.webview}
            startInLoadingState
            renderLoading={() => <ActivityIndicator style={styles.loader} color={colors.ink} />}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {isCompleted && state.winner ? (
              <View style={[styles.winnerBanner, { backgroundColor: colors.greenBg, borderColor: colors.acc }]}>
                <ProtoUiIcon name="check-circle" size={18} color={colors.acc} />
                <Text style={[styles.winnerText, { color: colors.ink }]}>
                  Decisão final: {state.winner}
                </Text>
              </View>
            ) : null}

            {space.kind === 'poll' && (
              <View style={styles.section}>
                {options.map((opt) => {
                  const voters = votes[opt] ?? [];
                  const pct = totalVotes > 0 ? Math.round((voters.length / totalVotes) * 100) : 0;
                  const isLeader = leaderOpt.count > 0 && leaderOpt.opt === opt;
                  return (
                    <TouchableOpacity
                      key={opt}
                      onPress={() => void handleVote(opt)}
                      style={[
                        styles.pollCard,
                        {
                          backgroundColor: colors.bg,
                          borderColor: isLeader ? colors.ink : colors.line,
                        },
                      ]}
                    >
                      <View style={styles.pollTop}>
                        <Text style={[styles.pollLabel, { color: colors.ink }]}>{opt}</Text>
                        <Text style={[styles.pollCount, { color: colors.muted }]}>
                          {voters.length} {voters.length === 1 ? 'voto' : 'votos'}
                        </Text>
                      </View>
                      <View style={[styles.barTrack, { backgroundColor: colors.surf }]}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              width: `${pct}%`,
                              backgroundColor: isLeader ? colors.acc : colors.ink,
                            },
                          ]}
                        />
                      </View>
                    </TouchableOpacity>
                  );
                })}

                {!isCompleted && leaderOpt.count > 0 && (
                  <TouchableOpacity
                    onPress={() => void handleConfirmWinner()}
                    style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
                  >
                    <Text style={[styles.primaryBtnText, { color: colors.bg }]}>
                      Confirmar "{leaderOpt.opt}" → Agendar
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {(space.kind === 'trip' || space.kind === 'goal' || space.kind === 'booking') && (
              <View style={styles.section}>
                {(state.items ?? []).length === 0 ? (
                  <View style={[styles.emptyBox, { backgroundColor: colors.bg, borderColor: colors.line }]}>
                    <Text style={[styles.emptyText, { color: colors.muted }]}>
                      Nenhum item ainda. Adicione o primeiro abaixo.
                    </Text>
                  </View>
                ) : (
                  (state.items ?? []).map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      onPress={() => void handleToggleItem(item)}
                      style={[styles.checkCard, { backgroundColor: colors.bg, borderColor: colors.line }]}
                    >
                      <ProtoUiIcon
                        name={item.done ? 'check-circle' : 'radio-button-unchecked'}
                        size={20}
                        color={item.done ? colors.acc : colors.muted}
                      />
                      <Text
                        style={[
                          styles.checkTitle,
                          { color: item.done ? colors.muted : colors.ink },
                          item.done && styles.strike,
                        ]}
                      >
                        {item.title}
                      </Text>
                    </TouchableOpacity>
                  ))
                )}
              </View>
            )}

            {!isCompleted && (
              <View style={[styles.addRow, { backgroundColor: colors.bg, borderColor: colors.line }]}>
                <TextInput
                  value={newEntry}
                  onChangeText={setNewEntry}
                  placeholder={space.kind === 'poll' ? 'Adicionar opção...' : 'Adicionar item...'}
                  placeholderTextColor={colors.muted}
                  onSubmitEditing={() => void handleAddOptionOrItem()}
                  style={[styles.addInput, { color: colors.ink }]}
                />
                <TouchableOpacity
                  onPress={() => void handleAddOptionOrItem()}
                  style={[styles.addBtn, { backgroundColor: colors.ink }]}
                >
                  <ProtoUiIcon name="add" size={18} color={colors.bg} />
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.quickRow}>
              <TouchableOpacity
                onPress={() => void handleRemind()}
                style={[styles.secondaryBtn, { backgroundColor: colors.bg, borderColor: colors.line }]}
              >
                <ProtoUiIcon name="notifications-none" size={16} color={colors.ink} />
                <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Lembrar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleAskVito()}
                style={[styles.secondaryBtn, { backgroundColor: colors.bg, borderColor: colors.line }]}
              >
                <ProtoUiIcon name="auto-awesome" size={16} color={colors.ink} />
                <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>
                  {askingVito ? 'Consultando...' : 'Perguntar ao Vito'}
                </Text>
              </TouchableOpacity>
            </View>

            {vitoReply && (
              <View style={[styles.vitoBox, { backgroundColor: colors.bg, borderColor: colors.line }]}>
                <Text style={[styles.vitoLabel, { color: colors.muted }]}>Vito</Text>
                <Text style={[styles.vitoText, { color: colors.ink }]}>{vitoReply}</Text>
              </View>
            )}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  roundBtn: {
    width: 36,
    height: 36,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1 },
  headerTitle: { fontFamily: tokens.typography.family.bold, fontSize: 17, letterSpacing: -0.3 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  liveDot: { width: 7, height: 7, borderRadius: 999 },
  headerSub: { fontFamily: tokens.typography.family.regular, fontSize: 12 },
  webview: { flex: 1 },
  loader: { marginTop: 40 },
  body: { padding: 16, paddingBottom: 40, gap: 12 },
  winnerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  winnerText: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  section: { gap: 10 },
  pollCard: {
    borderRadius: v5Radii.card,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  pollTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  pollLabel: { fontFamily: tokens.typography.family.semibold, fontSize: 15, flex: 1 },
  pollCount: { fontFamily: tokens.typography.family.medium, fontSize: 13 },
  barTrack: { height: 7, borderRadius: 999, overflow: 'hidden' },
  barFill: { height: 7, borderRadius: 999 },
  primaryBtn: {
    borderRadius: 999,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    marginTop: 4,
  },
  primaryBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  emptyBox: {
    borderRadius: v5Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    alignItems: 'center',
  },
  emptyText: { fontFamily: tokens.typography.family.regular, fontSize: 13 },
  checkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  checkTitle: { fontFamily: tokens.typography.family.medium, fontSize: 14, flex: 1 },
  strike: { textDecorationLine: 'line-through' },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 8,
  },
  addInput: { flex: 1, fontFamily: tokens.typography.family.regular, fontSize: 14 },
  addBtn: { width: 34, height: 34, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  quickRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 42,
    paddingHorizontal: 14,
  },
  secondaryBtnText: { fontFamily: tokens.typography.family.medium, fontSize: 13 },
  vitoBox: {
    borderRadius: v5Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 4,
  },
  vitoLabel: { fontFamily: tokens.typography.family.semibold, fontSize: 11, textTransform: 'uppercase' },
  vitoText: { fontFamily: tokens.typography.family.regular, fontSize: 14, lineHeight: 20 },
});
