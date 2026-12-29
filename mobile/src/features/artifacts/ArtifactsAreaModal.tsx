import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buildPublicSpaceUrl } from '../../config/publicUrl';
import { useTheme } from '../../context/ThemeContext';
import { VitoArea } from '../../components/ui/VitoArea';
import { VitoOrgControl } from '../../components/ui/VitoOrgControl';
import { VitoToast } from '../../components/ui/VitoToast';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { chatPromptBus, dataSync } from '../../services/dataSync';
import { hapticFeedback } from '../../theme/motion';
import {
  ArtifactsViewerView,
  type ArtifactsViewerItem,
} from '../collaborations/components/ArtifactsViewerView';
import {
  applySpaceOp,
  deleteSpace,
  fetchSpace,
  fetchSpaces,
  type Space,
} from '../collaborations/services/collaborationsApi';
import { parseArtifactEntry, type ArtifactCategory, type ArtifactEntry } from './artifactPreviewUtils';
import { ArtifactPreviewCard } from './ArtifactPreviewCard';
import { ArtifactActionSheet } from './ArtifactActionSheet';

interface ArtifactsAreaModalProps {
  visible: boolean;
  onClose: () => void;
}

type FilterTab = 'all' | ArtifactCategory;

export const ArtifactsAreaModal: React.FC<ArtifactsAreaModalProps> = ({ visible, onClose }) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: winWidth } = useWindowDimensions();
  const webOverlayWidth = Math.min(winWidth, 520);

  const [loading, setLoading] = useState(false);
  const [loadingViewer, setLoadingViewer] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [entries, setEntries] = useState<ArtifactEntry[]>([]);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [selected, setSelected] = useState<ArtifactEntry | null>(null);
  const [menuEntry, setMenuEntry] = useState<ArtifactEntry | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2500);
  }, []);

  const loadArtifacts = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const spaces = await fetchSpaces();
      const rawArtifacts = spaces.filter((s: Space) => s.kind === 'custom_artifact');
      setEntries(rawArtifacts.map(parseArtifactEntry));
      const hydrated = await Promise.all(
        rawArtifacts.map((sp) => (sp.artifact_code ? Promise.resolve(sp) : fetchSpace(sp.slug).catch(() => sp))),
      );
      setEntries(hydrated.map(parseArtifactEntry));
    } catch {
      showToast('Não foi possível carregar os artefatos.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (visible) {
      setSelected(null);
      setMenuEntry(null);
      void loadArtifacts();
    }
  }, [visible, loadArtifacts]);

  const handleOpenArtifact = useCallback(async (entry: ArtifactEntry) => {
    setSelected(entry);
    if (entry.code) return;
    setLoadingViewer(true);
    try {
      const full = await fetchSpace(entry.slug);
      const parsed = parseArtifactEntry(full);
      setSelected(parsed);
      setEntries((prev) => prev.map((it) => (it.id === parsed.id ? parsed : it)));
    } catch {
      // mantém entry atual caso falhe rede
    } finally {
      setLoadingViewer(false);
    }
  }, []);

  const filtered = useMemo(() => {
    if (filter === 'all') return entries;
    return entries.filter((e) => e.category === filter);
  }, [entries, filter]);

  const handleShare = async (entry: ArtifactEntry) => {
    const url = buildPublicSpaceUrl(entry.slug);
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(url);
      showToast('Link copiado para compartilhar.');
      return;
    }
    void Share.share({
      title: entry.title,
      message: `${entry.title}\n${url}`,
      url,
    }).catch(() => {});
  };

  const handleRename = async (entry: ArtifactEntry, newTitle: string) => {
    try {
      await applySpaceOp(entry.slug, { type: 'set', path: 'title', value: newTitle });
      const updatedEntry = { ...entry, title: newTitle };
      setEntries((prev) => prev.map((it) => (it.id === entry.id ? updatedEntry : it)));
      setSelected((cur) => (cur?.id === entry.id ? updatedEntry : cur));
      showToast('Nome atualizado.');
      dataSync.notify('refresh_collaborations');
    } catch {
      showToast('Erro ao renomear artefato.');
    }
  };

  const handleDelete = async (entry: ArtifactEntry) => {
    try {
      await deleteSpace(entry.slug);
      setSelected((cur) => (cur?.id === entry.id ? null : cur));
      setEntries((prev) => prev.filter((it) => it.id !== entry.id));
      showToast('Artefato removido.');
      dataSync.notify('refresh_collaborations');
    } catch {
      showToast('Erro ao apagar artefato.');
    }
  };

  const handleMore = (entry: ArtifactEntry) => {
    setMenuEntry(entry);
  };

  const handleAskVitoNew = () => {
    hapticFeedback.selection();
    onClose();
    chatPromptBus.askAssistant('Cria um artefato visual (apresentação ou guia) pra mim');
  };

  const topPad =
    Platform.OS === 'android'
      ? Math.max((StatusBar.currentHeight || 0) + 12, insets.top + 8, 36)
      : Math.max(insets.top + 8, 16);

  const viewerItem: ArtifactsViewerItem | null = selected
    ? {
        id: selected.id,
        title: selected.title,
        kind: selected.kindRaw,
        code: selected.code,
        public_url: buildPublicSpaceUrl(selected.slug),
        description: selected.description,
      }
    : null;

  const content = (
    <VitoArea
      visible={visible}
      onBack={selected ? () => setSelected(null) : onClose}
      style={{
        backgroundColor: colors.bg,
        width: Platform.OS === 'web' ? webOverlayWidth : '100%',
        alignSelf: 'center',
        flex: 1,
      }}
    >
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        {selected && viewerItem ? (
          <>
            <View style={[styles.header, { paddingTop: topPad, borderBottomColor: colors.hairline }]}>
              <TouchableOpacity
                onPress={() => setSelected(null)}
                accessibilityLabel="Voltar para Artefatos"
                style={styles.roundBtn}
              >
                <ProtoUiIcon name="arrow-back" size={20} color={colors.ink} />
              </TouchableOpacity>
              <View style={styles.headerCenter}>
                <Text style={[styles.detailTitle, { color: colors.ink }]} numberOfLines={1}>
                  {selected.title}
                </Text>
                <View style={styles.liveRow}>
                  <View style={[styles.liveDot, { backgroundColor: colors.acc }]} />
                  <Text style={[styles.headerSub, { color: colors.muted }]}>
                    Ao vivo · {selected.shareLabel}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => void handleShare(selected)}
                accessibilityLabel="Compartilhar artefato"
                style={styles.roundBtn}
              >
                <ProtoUiIcon name="share" size={18} color={colors.ink} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handleMore(selected)}
                accessibilityLabel="Mais ações do artefato"
                style={styles.roundBtn}
              >
                <ProtoUiIcon name="more-horiz" size={18} color={colors.ink} />
              </TouchableOpacity>
            </View>

            {loadingViewer && !viewerItem.code ? (
              <View style={styles.loader}>
                <ActivityIndicator color={colors.ink} />
              </View>
            ) : (
              <ArtifactsViewerView
                item={viewerItem}
                onShareLink={() => {
                  void Clipboard.setStringAsync(buildPublicSpaceUrl(selected.slug)).then(() =>
                    showToast('Link copiado.'),
                  );
                }}
                onAskVito={(it, slideIdx) => {
                  onClose();
                  chatPromptBus.askAssistant(
                    `Me ajuda a melhorar o slide ${slideIdx + 1} de "${it.title}"?`,
                  );
                }}
              />
            )}
          </>
        ) : (
          <>
            <View style={[styles.header, { paddingTop: topPad }]}>
              <TouchableOpacity
                onPress={onClose}
                accessibilityLabel="Voltar"
                style={styles.roundBtn}
              >
                <ProtoUiIcon name="arrow-back" size={20} color={colors.ink} />
              </TouchableOpacity>
              <View style={styles.headerCenter}>
                <Text style={[styles.title, { color: colors.ink }]}>Artefatos</Text>
                <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
                  Apresentações, guias, decks e páginas
                </Text>
              </View>
              <TouchableOpacity
                onPress={handleAskVitoNew}
                activeOpacity={0.85}
                style={[styles.newPill, { backgroundColor: colors.primary }]}
                accessibilityLabel="Criar novo artefato com o Vito"
              >
                <ProtoUiIcon name="auto-awesome" size={14} color={colors.onPrimary} />
                <Text style={[styles.newPillText, { color: colors.onPrimary }]}>Criar</Text>
              </TouchableOpacity>
            </View>

            {entries.length > 0 && (
              <View style={styles.filterWrap}>
                <VitoOrgControl<FilterTab>
                  variant="underline"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { key: 'all', label: `Todos · ${entries.length}` },
                    { key: 'presentation', label: 'Apresentações' },
                    { key: 'page', label: 'Páginas' },
                    { key: 'guide', label: 'Guias' },
                  ]}
                />
              </View>
            )}

            <VitoToast
              visible={Boolean(toast)}
              message={toast ?? ''}
              onDismiss={() => setToast(null)}
              style={{
                position: 'absolute',
                left: 16,
                right: 16,
                bottom: Math.max(insets.bottom + 16, 20),
                zIndex: 50,
              }}
            />

            {loading ? (
              <ActivityIndicator color={colors.ink} style={styles.loader} />
            ) : (
              <ScrollView
                contentContainerStyle={styles.scroll}
                showsVerticalScrollIndicator={false}
                refreshControl={
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={() => void loadArtifacts(true)}
                    tintColor={colors.ink}
                  />
                }
              >
                {filtered.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <View style={[styles.emptyTile, { backgroundColor: colors.surfaceContainerHigh }]}>
                      <ProtoUiIcon name="artifacts" size={26} color={colors.muted} />
                    </View>
                    <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                      Nenhum artefato ainda
                    </Text>
                    <Text style={[styles.emptySub, { color: colors.muted }]}>
                      Peça ao Vito uma apresentação, um guia ou uma página e ela mora aqui com prévia ao vivo.
                    </Text>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={handleAskVitoNew}
                      style={[styles.emptyBtn, { backgroundColor: colors.surfaceContainerHigh }]}
                    >
                      <Text style={[styles.emptyBtnText, { color: colors.ink }]}>
                        Pedir ao Vito
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  filtered.map((entry) => (
                    <ArtifactPreviewCard
                      key={entry.id}
                      entry={entry}
                      onOpen={(e) => void handleOpenArtifact(e)}
                      onShare={(e) => void handleShare(e)}
                      onMore={handleMore}
                    />
                  ))
                )}
              </ScrollView>
            )}
          </>
        )}
      </View>

      <ArtifactActionSheet
        visible={menuEntry !== null}
        entry={menuEntry}
        fromViewer={selected !== null && menuEntry?.id === selected.id}
        onClose={() => setMenuEntry(null)}
        onOpen={(e) => void handleOpenArtifact(e)}
        onRename={handleRename}
        onCopyLink={(e) =>
          void Clipboard.setStringAsync(buildPublicSpaceUrl(e.slug)).then(() =>
            showToast('Link copiado.'),
          )
        }
        onCopyCode={(e) =>
          void Clipboard.setStringAsync(e.code).then(() => showToast('Código copiado.'))
        }
        onShare={(e) => void handleShare(e)}
        onImproveWithVito={(e) => {
          onClose();
          chatPromptBus.askAssistant(`Me ajuda a melhorar o artefato "${e.title}"?`);
        }}
        onDelete={handleDelete}
      />
    </VitoArea>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={selected ? () => setSelected(null) : onClose}
    >
      <View style={Platform.OS === 'web' && winWidth > 520 ? styles.webModalBackdrop : styles.fullModalWrap}>
        {content}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  fullModalWrap: { flex: 1 },
  webModalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 10,
  },
  roundBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, minWidth: 0 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 24, fontWeight: '700', letterSpacing: -0.6 },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 13, marginTop: 2 },
  detailTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  liveDot: { width: 7, height: 7, borderRadius: 3.5 },
  headerSub: { fontFamily: 'Inter_500Medium', fontSize: 12 },
  newPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  newPillText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  iconPillBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterWrap: { paddingHorizontal: 16, marginBottom: 8 },
  loader: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 40 },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 22,
    gap: 8,
  },
  emptyTile: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  emptyTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600' },
  emptySub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
  },
  emptyBtn: {
    marginTop: 10,
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
});
