import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import { VitoArea } from '../../../components/ui/VitoArea';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { chatPromptBus } from '../../../services/dataSync';
import {
  Space,
  applySpaceOp,
  askSpaceVito,
  remindSpaceParticipants,
} from '../services/collaborationsApi';
import { resolveSpaceTitle } from '../services/collaborationsTypes';
import { CollaborationActionSheet } from './CollaborationActionSheet';
import { SpaceChecklistSection } from './SpaceChecklistSection';
import { SpaceEditEntrySheet, type EditingEntryTarget } from './SpaceEditEntrySheet';
import { SpacePollSection } from './SpacePollSection';
import { SpacePresenceBanner } from './SpacePresenceBanner';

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
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { width: winWidth } = useWindowDimensions();
  const webOverlayWidth = Math.min(winWidth, 520);
  const [newEntry, setNewEntry] = useState('');
  const [vitoReply, setVitoReply] = useState<string | null>(null);
  const [askingVito, setAskingVito] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingEntry, setEditingEntry] = useState<EditingEntryTarget | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);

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

  const members = space.members ?? [];
  const memberById = new Map(members.map((m) => [m.id, m]));
  const currentMember =
    members.find((m) => user?.id && m.user_id === user.id) ??
    members.find((m) => m.role === 'owner');
  const myMemberId = currentMember?.id;

  const options = state.options ?? [];
  const votes = state.votes ?? {};
  const totalVotes = options.reduce((acc, opt) => acc + (votes[opt]?.length ?? 0), 0);
  const hasUserVoted = myMemberId
    ? options.some((opt) => (votes[opt] ?? []).includes(myMemberId))
    : false;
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
        const id = `item-${Date.now()}`;
        await applySpaceOp(space.slug, {
          type: 'upsert_item',
          path: 'items',
          item_id: id,
          value: { id, title: label, done: false },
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

  const handleSaveEntry = async (target: EditingEntryTarget, nextLabel: string) => {
    if (target.mode === 'option') {
      const nextOptions = options.map((o) => (o === target.id ? nextLabel : o));
      const nextVotes = { ...votes };
      if (nextLabel !== target.id && nextVotes[target.id]) {
        nextVotes[nextLabel] = nextVotes[target.id];
        delete nextVotes[target.id];
      }
      await applySpaceOp(space.slug, { type: 'set', path: 'options', value: nextOptions });
      await applySpaceOp(space.slug, { type: 'set', path: 'votes', value: nextVotes });
      onUpdated('Opção atualizada.');
      return;
    }
    const existing = (state.items ?? []).find((it) => it.id === target.id);
    if (!existing) return;
    await applySpaceOp(space.slug, {
      type: 'upsert_item',
      path: 'items',
      item_id: existing.id,
      value: { ...existing, title: nextLabel },
    });
    onUpdated('Item atualizado.');
  };

  const handleDeleteEntry = async (target: EditingEntryTarget) => {
    if (target.mode === 'option') {
      const nextOptions = options.filter((o) => o !== target.id);
      const nextVotes = { ...votes };
      delete nextVotes[target.id];
      await applySpaceOp(space.slug, { type: 'set', path: 'options', value: nextOptions });
      await applySpaceOp(space.slug, { type: 'set', path: 'votes', value: nextVotes });
      onUpdated('Opção excluída.');
      return;
    }
    await applySpaceOp(space.slug, {
      type: 'remove',
      path: 'items',
      item_id: target.id,
    });
    onUpdated('Item excluído.');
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
          : 'Lembrete preparado · compartilhe o link se quiser chamar mais gente.',
      );
    } catch {
      await Share.share({ message: `Lembrete: participe em "${space.title}" — ${publicUrl}`, url: publicUrl });
    } finally {
      setBusy(false);
    }
  };

  const handleAskVito = async () => {
    const title = resolveSpaceTitle(space);
    const prompt =
      space.kind === 'poll'
        ? `Resume a votação "${title}" pra mim?`
        : `Me ajuda com o plano "${title}"?`;
    setAskingVito(true);
    try {
      const res = await askSpaceVito(space.slug, prompt);
      setVitoReply(res.reply);
    } catch {
      onClose();
      chatPromptBus.askAssistant(prompt);
    } finally {
      setAskingVito(false);
    }
  };

  const handleMoreMenu = () => {
    setMenuVisible(true);
  };

  const handleRenameTitle = async (sp: Space, newTitle: string) => {
    await applySpaceOp(sp.slug, { type: 'set', path: 'title', value: newTitle });
    onUpdated('Nome atualizado.');
  };

  const peerNames = members
    .filter((m) => m.id !== myMemberId && (m.guest_name || m.user_id))
    .map((m) => m.guest_name || 'Convidado')
    .slice(0, 3);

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
          <TouchableOpacity onPress={onClose} style={styles.roundBtn} accessibilityLabel="Voltar">
            <ProtoUiIcon name="chevron-left" size={22} color={colors.ink} />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={[styles.headerTitle, { color: colors.ink }]} numberOfLines={1}>
              {resolveSpaceTitle(space)}
            </Text>
            <View style={styles.liveRow}>
              <View style={[styles.liveDot, { backgroundColor: isCompleted ? colors.muted : colors.acc }]} />
              <Text style={[styles.headerSub, { color: colors.muted }]}>
                {isCompleted ? 'Concluída' : 'Ao vivo'} · {Math.max(1, members.length)} participante(s)
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={() => onShare(space)} style={styles.roundBtn} accessibilityLabel="Compartilhar">
            <ProtoUiIcon name="share" size={18} color={colors.ink} />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleMoreMenu} style={styles.roundBtn} accessibilityLabel="Mais opções">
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
            <SpacePresenceBanner
              kind={space.kind}
              members={members}
              hasUserVoted={hasUserVoted}
              isCompleted={isCompleted}
            />

            {isCompleted && state.winner ? (
              <View style={[styles.winnerBanner, { borderBottomColor: colors.hairline }]}>
                <ProtoUiIcon name="check-circle" size={18} color={colors.acc} />
                <Text style={[styles.winnerText, { color: colors.ink }]}>
                  Decisão final: {state.winner}
                </Text>
              </View>
            ) : null}

            {space.kind === 'poll' && (
              <SpacePollSection
                options={options}
                votes={votes}
                totalVotes={totalVotes}
                isCompleted={isCompleted}
                myMemberId={myMemberId}
                memberById={memberById}
                leaderOpt={leaderOpt}
                onVote={(opt) => void handleVote(opt)}
                onEditOption={setEditingEntry}
                onConfirmWinner={() => void handleConfirmWinner()}
              />
            )}

            {(space.kind === 'trip' || space.kind === 'goal' || space.kind === 'booking') && (
              <SpaceChecklistSection
                items={state.items ?? []}
                isCompleted={isCompleted}
                onToggleItem={(item) => void handleToggleItem(item)}
                onEditItem={setEditingEntry}
              />
            )}

            {!isCompleted && (
              <View
                style={[
                  styles.addItemPill,
                  { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline },
                ]}
              >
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
                  style={[styles.addBtn, { backgroundColor: colors.primary }]}
                  accessibilityLabel={space.kind === 'poll' ? 'Adicionar opção' : 'Adicionar item'}
                >
                  <ProtoUiIcon name="add" size={19} color={colors.onPrimary} />
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.duoRow}>
              <TouchableOpacity
                onPress={() => void handleRemind()}
                style={[styles.ghostActionBtn, { backgroundColor: colors.surfaceContainer }]}
              >
                <ProtoUiIcon name="notifications-none" size={16} color={colors.ink} />
                <Text style={[styles.ghostActionText, { color: colors.ink }]}>Lembrar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleAskVito()}
                style={[styles.ghostActionBtn, { backgroundColor: colors.surfaceContainer }]}
              >
                <ProtoUiIcon name="auto-awesome" size={16} color={colors.ink} />
                <Text style={[styles.ghostActionText, { color: colors.ink }]}>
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

            <View style={styles.kickerRow}>
              <Text style={[styles.kickerText, { color: colors.muted }]}>Participantes</Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => onShare(space)}
              style={styles.participantsRow}
            >
              <View style={[styles.participantsTile, { backgroundColor: colors.surfaceContainer }]}>
                <ProtoUiIcon name="groups" size={18} color={colors.muted} />
              </View>
              <View style={styles.participantsInfo}>
                <Text style={[styles.participantsTitle, { color: colors.ink }]} numberOfLines={1}>
                  {peerNames.length > 0
                    ? `Você e ${peerNames.join(', ')}`
                    : 'Você · toque para convidar'}
                </Text>
                <Text style={[styles.participantsSub, { color: colors.muted }]} numberOfLines={1}>
                  {space.kind === 'poll'
                    ? 'Quem já votou aparece na hora, pousando na opção'
                    : 'Os Vitos acompanham este plano ao vivo'}
                </Text>
              </View>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor:
                      space.kind === 'poll' && !isCompleted
                        ? colors.finBg
                        : isCompleted
                          ? colors.surfaceContainerHigh
                          : colors.greenBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusPillText,
                    {
                      color:
                        space.kind === 'poll' && !isCompleted
                          ? colors.fin
                          : isCompleted
                            ? colors.muted
                            : colors.acc,
                    },
                  ]}
                >
                  {space.kind === 'poll' && !isCompleted
                    ? 'Aberta'
                    : isCompleted
                      ? 'Concluída'
                      : 'Ao vivo'}
                </Text>
              </View>
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>

      <SpaceEditEntrySheet
        target={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSave={handleSaveEntry}
        onDelete={handleDeleteEntry}
      />
      <CollaborationActionSheet
        visible={menuVisible}
        target={menuVisible ? { kind: 'space', space } : null}
        onClose={() => setMenuVisible(false)}
        onRenameSpace={handleRenameTitle}
        onShareSpace={onShare}
        onCopySpaceLink={() =>
          void Clipboard.setStringAsync(publicUrl).then(() => onUpdated('Link copiado.'))
        }
        onOpenBrowser={() => void Linking.openURL(publicUrl)}
        onDeleteSpace={(sp) => {
          onClose();
          onDelete(sp);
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
