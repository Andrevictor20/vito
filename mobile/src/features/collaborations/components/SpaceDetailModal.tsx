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
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { styles } from './SpaceDetailModal.styles';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { buildPublicSpaceUrl } from '../../../config/publicUrl';
import { useTheme } from '../../../context/ThemeContext';
import { VitoArea } from '../../../components/ui/VitoArea';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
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
  const { width: winWidth } = useWindowDimensions();
  const webOverlayWidth = Math.min(winWidth, 520);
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

  const content = (
      <VitoArea visible={visible} onBack={onClose} style={{ backgroundColor: colors.bg, width: Platform.OS === 'web' ? webOverlayWidth : '100%', alignSelf: 'center', flex: 1 }}>
      <View style={[styles.root, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { paddingTop: topPad, borderBottomColor: colors.hairline }]}>
          <TouchableOpacity
            onPress={onClose}
            style={styles.roundBtn}
            accessibilityLabel="Voltar"
          >
            <ProtoUiIcon name="chevron-left" size={22} color={colors.ink} />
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
            style={styles.roundBtn}
            accessibilityLabel="Compartilhar"
          >
            <ProtoUiIcon name="share" size={18} color={colors.ink} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleMoreMenu}
            style={styles.roundBtn}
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
              <View style={[styles.winnerBanner, { borderBottomColor: colors.hairline }]}>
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
                        { borderBottomColor: colors.hairline },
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
                  <View style={styles.emptyBox}>
                    <Text style={[styles.emptyText, { color: colors.muted }]}>
                      Nenhum item ainda. Adicione o primeiro abaixo.
                    </Text>
                  </View>
                ) : (
                  (state.items ?? []).map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      onPress={() => void handleToggleItem(item)}
                      style={[styles.checkCard, { borderBottomColor: colors.hairline }]}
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
              <View style={[styles.addRow, { borderBottomColor: colors.hairline }]}>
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
                style={[styles.secondaryBtn, { borderColor: colors.hairline }]}
              >
                <ProtoUiIcon name="notifications-none" size={16} color={colors.ink} />
                <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Lembrar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleAskVito()}
                style={[styles.secondaryBtn, { borderColor: colors.hairline }]}
              >
                <ProtoUiIcon name="auto-awesome" size={16} color={colors.ink} />
                <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>
                  {askingVito ? 'Consultando...' : 'Perguntar ao Vito'}
                </Text>
              </TouchableOpacity>
            </View>

            {vitoReply && (
              <View style={[styles.vitoBox, { borderBottomColor: colors.hairline }]}>
                <Text style={[styles.vitoLabel, { color: colors.muted }]}>Vito</Text>
                <Text style={[styles.vitoText, { color: colors.ink }]}>{vitoReply}</Text>
              </View>
            )}
          </ScrollView>
        )}
      </View>
      </VitoArea>
  );

  if (Platform.OS === 'web') {
    if (!visible) return null;
    return (
      <View style={styles.webOverlay}>
        {content}
      </View>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      {content}
    </Modal>
  );
};
