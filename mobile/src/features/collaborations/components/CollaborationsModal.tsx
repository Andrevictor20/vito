import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StatusBar,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buildPublicSpaceUrl } from '../../../config/publicUrl';
import { useTheme } from '../../../context/ThemeContext';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import { VitoArea } from '../../../components/ui/VitoArea';
import { VitoToast } from '../../../components/ui/VitoToast';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { ActiveCollaborationsTab } from './ActiveCollaborationsTab';
import { CollaborationActionSheet, type CollaborationMenuTarget } from './CollaborationActionSheet';
import { ConnectionTierSheet } from './ConnectionTierSheet';
import { CreateCollaborationSheet } from './CreateCollaborationSheet';
import { MyLinkSheet } from './MyLinkSheet';
import { NetworkTabContent, RecentGuest } from './NetworkTabContent';
import { ShareSpaceSheet } from './ShareSpaceSheet';
import { SpaceDetailModal } from './SpaceDetailModal';
import { StartNegotiationSheet } from './StartNegotiationSheet';
import { NegotiationDetailModal } from './NegotiationDetailModal';
import { styles } from './CollaborationsModal.styles';
import {
  ConnectionTier,
  ConnectionView,
  Negotiation,
  NetworkProfile,
  PublicProfile,
  Space,
  TIER_LABELS,
  approveNegotiation,
  applySpaceOp,
  createSpace,
  declineNegotiation,
  deleteSpace,
  fetchConnections,
  fetchNegotiations,
  fetchNetworkProfile,
  fetchSpaces,
  removeConnection,
  requestConnection,
  respondConnection,
  searchHandle,
  startNegotiation,
  updateConnectionTier,
} from '../services/collaborationsApi';

interface CollaborationsModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenLegacyArtifacts?: () => void;
  initialSpaceId?: string | null;
  initialOpenCreate?: boolean;
  initialTab?: 'active' | 'network';
  onChanged?: () => void;
}

export const CollaborationsModal: React.FC<CollaborationsModalProps> = ({
  visible,
  onClose,
  initialSpaceId = null,
  initialOpenCreate = false,
  initialTab = 'active',
  onChanged,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: winWidth } = useWindowDimensions();
  const webOverlayWidth = Math.min(winWidth, 520);
  const [tab, setTab] = useState<'active' | 'network'>('active');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [negotiations, setNegotiations] = useState<Negotiation[]>([]);
  const [connections, setConnections] = useState<ConnectionView[]>([]);

  const [myLinkVisible, setMyLinkVisible] = useState(false);
  const [createVisible, setCreateVisible] = useState(false);
  const [activeSpaceId, setActiveSpaceId] = useState<string | null>(null);
  const [sharingSpace, setSharingSpace] = useState<Space | null>(null);
  const [selectedConn, setSelectedConn] = useState<ConnectionView | null>(null);
  const [negotiatingConn, setNegotiatingConn] = useState<ConnectionView | null>(null);
  const [openedNegId, setOpenedNegId] = useState<string | null>(null);
  const [menuTarget, setMenuTarget] = useState<CollaborationMenuTarget>(null);
  const [myProfile, setMyProfile] = useState<NetworkProfile | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState<PublicProfile | null>(null);
  const [searchEmpty, setSearchEmpty] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  const loadAll = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const [sp, neg, conn, prof] = await Promise.all([
          fetchSpaces(),
          fetchNegotiations(),
          fetchConnections(),
          fetchNetworkProfile().catch(() => null),
        ]);
        setSpaces(sp);
        setNegotiations(neg);
        setConnections(conn);
        if (prof) setMyProfile(prof);
      } catch (err: unknown) {
        const detail = err instanceof Error && err.message ? err.message : 'erro desconhecido';
        showToast(`Erro ao carregar colaborações: ${detail}`);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (!visible) return;
    setTab(initialTab);
    setActiveSpaceId(initialSpaceId ?? null);
    setCreateVisible(Boolean(initialOpenCreate));
    void loadAll();
  }, [visible, initialTab, initialSpaceId, initialOpenCreate, loadAll]);

  const handleSearch = async () => {
    const q = searchQuery.trim().replace(/^@/, '');
    if (!q) return;
    setSearchResult(null);
    setSearchEmpty(false);
    try {
      const res = await searchHandle(q);
      if (res.found && res.profile) setSearchResult(res.profile);
      else setSearchEmpty(true);
    } catch {
      showToast('Limite de busca atingido ou erro.');
    }
  };

  const handleRequestConnect = async (handle: string) => {
    try {
      const view = await requestConnection(handle, 'friend');
      showToast(view.status === 'accepted' ? 'Conexão aceita.' : 'Convite enviado.');
      setSearchResult(null);
      setSearchQuery('');
      void loadAll(true);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Falha ao conectar.');
    }
  };

  const handleRespond = async (id: string, action: 'accept' | 'decline' | 'block') => {
    try {
      await respondConnection(id, action, 'friend');
      showToast(action === 'accept' ? 'Conexão aceita.' : action === 'block' ? 'Usuário bloqueado.' : 'Convite recusado.');
      void loadAll(true);
    } catch {
      showToast('Falha ao responder convite.');
    }
  };

  const handleSelectTier = async (conn: ConnectionView, tier: ConnectionTier) => {
    try {
      await updateConnectionTier(conn.id, tier);
      showToast(`Nível ajustado para ${TIER_LABELS[tier]}.`);
      void loadAll(true);
    } catch {
      showToast('Erro ao atualizar nível.');
    }
  };

  const handleRemoveConn = async (id: string) => {
    try {
      await removeConnection(id);
      showToast('Conexão removida.');
      void loadAll(true);
    } catch {
      showToast('Falha ao remover conexão.');
    }
  };

  const handleStartNeg = async (conn: ConnectionView, topic: string, durationMin: number) => {
    try {
      await startNegotiation(conn.peer_user_id, topic, durationMin);
      showToast('Negociação iniciada.');
      setTab('active');
      void loadAll(true);
    } catch {
      showToast('Erro ao iniciar negociação.');
    }
  };

  const handleApproveNeg = async (id: string) => {
    try {
      const updated = await approveNegotiation(id, 'app');
      showToast(updated.status === 'confirmed' ? 'Confirmado na agenda!' : 'Aguardando confirmação do outro lado.');
      void loadAll(true);
    } catch {
      showToast('Falha ao aprovar negociação.');
    }
  };

  const handleDeclineNeg = async (id: string) => {
    try {
      await declineNegotiation(id);
      showToast('Negociação encerrada.');
      void loadAll(true);
    } catch {
      showToast('Falha ao recusar.');
    }
  };

  const handleRenameSpace = async (sp: Space, newTitle: string) => {
    try {
      await applySpaceOp(sp.slug, { type: 'set', path: 'title', value: newTitle });
      showToast('Nome atualizado.');
      onChanged?.();
      void loadAll(true);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Erro ao renomear item.');
    }
  };

  const handleDeleteSpace = async (sp: Space) => {
    try {
      await deleteSpace(sp.slug);
      showToast('Colaboração removida.');
      onChanged?.();
      void loadAll(true);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Erro ao apagar item.');
    }
  };

  const activeSpaces = useMemo(() => spaces.filter((s) => s.kind !== 'custom_artifact'), [spaces]);
  const pendingIncoming = useMemo(() => connections.filter((c) => c.status === 'pending' && !c.initiated_by_me), [connections]);
  const pendingOutgoing = useMemo(() => connections.filter((c) => c.status === 'pending' && c.initiated_by_me), [connections]);
  const acceptedConns = useMemo(() => connections.filter((c) => c.status === 'accepted'), [connections]);

  const recentGuests = useMemo<RecentGuest[]>(() => {
    const out: RecentGuest[] = [];
    const seen = new Set<string>();
    for (const sp of spaces) {
      for (const m of sp.members ?? []) {
        if (!m.user_id && m.guest_name && !seen.has(m.guest_name.toLowerCase())) {
          seen.add(m.guest_name.toLowerCase());
          out.push({ id: m.id, name: m.guest_name, spaceTitle: sp.title });
        }
      }
    }
    return out.slice(0, 6);
  }, [spaces]);

  const openedSpace = useMemo(
    () => (activeSpaceId ? spaces.find((s) => s.id === activeSpaceId) ?? null : null),
    [activeSpaceId, spaces],
  );
  const openedNegotiation = useMemo(
    () => (openedNegId ? negotiations.find((n) => n.id === openedNegId) ?? null : null),
    [openedNegId, negotiations],
  );
  const openedNegConn = useMemo(
    () => (openedNegotiation ? connections.find((c) => c.id === openedNegotiation.connection_id) ?? null : null),
    [connections, openedNegotiation],
  );

  const topPad = Platform.OS === 'android'
    ? Math.max((StatusBar.currentHeight || 0) + 12, insets.top + 8, 36)
    : Math.max(insets.top + 8, 16);

  const handleOpenStartNegFromActive = () => {
    if (acceptedConns.length === 0) {
      setTab('network');
      showToast('Adicione alguém na Rede para marcar encontros.');
      return;
    }
    setNegotiatingConn(acceptedConns[0]);
  };

  const content = (
      <VitoArea visible={visible} onBack={onClose} style={{ backgroundColor: colors.bg, width: Platform.OS === 'web' ? webOverlayWidth : '100%', alignSelf: 'center', flex: 1 }}>
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { paddingTop: topPad }]}>
          <TouchableOpacity
            onPress={onClose}
            accessibilityLabel="Voltar"
            style={styles.roundBtn}
          >
            <ProtoUiIcon name="arrow-back" size={20} color={colors.ink} />
          </TouchableOpacity>
          <View style={styles.headerLeft}>
            <Text style={[styles.title, { color: colors.ink }]}>Colaborações</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={() => setMyLinkVisible(true)}
              activeOpacity={0.85}
              style={styles.linkBtn}
              accessibilityLabel="Configurar Meu link"
            >
              <ProtoUiIcon name="link" size={16} color={colors.ink} />
              <Text style={[styles.linkBtnText, { color: colors.ink }]}>Meu link</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginBottom: 10 }}>
          <VitoOrgControl
            variant="segmented"
            value={tab}
            onChange={(id) => setTab(id)}
            options={[
              {
                key: 'active',
                label:
                  activeSpaces.length + negotiations.length > 0
                    ? `Ativas · ${activeSpaces.length + negotiations.length}`
                    : 'Ativas',
              },
              {
                key: 'network',
                label: pendingIncoming.length > 0 ? `Rede · ${pendingIncoming.length}` : 'Rede',
              },
            ]}
          />
        </View>

        <VitoToast
          visible={Boolean(toast)}
          message={toast ?? ''}
          onDismiss={() => setToast(null)}
          style={{ position: 'absolute', left: 16, right: 16, bottom: Math.max(insets.bottom + 16, 20), zIndex: 50 }}
        />

        {loading ? (
          <ActivityIndicator color={colors.ink} style={styles.loader} />
        ) : (
          <ScrollView
            contentContainerStyle={styles.scroll}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadAll(true)} tintColor={colors.ink} />}
          >
            {tab === 'active' ? (
              <ActiveCollaborationsTab
                negotiations={negotiations}
                activeSpaces={activeSpaces}
                onOpenNegotiation={(neg) => setOpenedNegId(neg.id)}
                onApproveNeg={(id) => void handleApproveNeg(id)}
                onDeclineNeg={(id) => void handleDeclineNeg(id)}
                onOpenNegMenu={(neg) => setMenuTarget({ kind: 'neg', neg })}
                onOpenCreate={() => setCreateVisible(true)}
                onOpenStartNeg={handleOpenStartNegFromActive}
                onOpenSpace={(sp) => setActiveSpaceId(sp.id)}
                onShareSpace={(sp) => setSharingSpace(sp)}
                onOpenSpaceMenu={(sp) => setMenuTarget({ kind: 'space', space: sp })}
              />
            ) : (
              <NetworkTabContent
                searchQuery={searchQuery}
                onChangeSearchQuery={setSearchQuery}
                onSearch={() => void handleSearch()}
                searchResult={searchResult}
                searchEmpty={searchEmpty}
                onRequestConnect={(h) => void handleRequestConnect(h)}
                pendingIncoming={pendingIncoming}
                pendingOutgoing={pendingOutgoing}
                acceptedConns={acceptedConns}
                recentGuests={recentGuests}
                myHandle={myProfile?.handle_normalized || myProfile?.handle}
                onRespond={(id, action) => void handleRespond(id, action)}
                onOpenConnectionSheet={(c) => setSelectedConn(c)}
                onRemoveConn={(id) => void handleRemoveConn(id)}
                onInviteGuest={(g) => void Share.share({ message: `Oi ${g.name}! Entra na minha Rede Vito pra marcarmos encontros mais rápido.` })}
                onOpenMyLink={() => setMyLinkVisible(true)}
              />
            )}
          </ScrollView>
        )}
      </View>

      <MyLinkSheet
        visible={myLinkVisible}
        onClose={() => setMyLinkVisible(false)}
        onUpdated={(p) => setMyProfile(p)}
      />
      <NegotiationDetailModal
        visible={openedNegotiation !== null}
        negotiation={openedNegotiation}
        connection={openedNegConn}
        onClose={() => setOpenedNegId(null)}
        onApprove={(id) => void handleApproveNeg(id)}
        onDecline={(id) => void handleDeclineNeg(id)}
        onReschedule={handleOpenStartNegFromActive}
        onOpenMyLink={() => setMyLinkVisible(true)}
      />
      <CreateCollaborationSheet
        visible={createVisible}
        onClose={() => setCreateVisible(false)}
        onCreate={async (payload) => {
          const created = await createSpace(payload);
          showToast('Colaboração criada.');
          onChanged?.();
          await loadAll(true);
          setActiveSpaceId(created.id);
        }}
      />
      <SpaceDetailModal
        visible={openedSpace !== null}
        space={openedSpace}
        onClose={() => setActiveSpaceId(null)}
        onShare={(sp) => setSharingSpace(sp)}
        onDelete={handleDeleteSpace}
        onUpdated={(msg) => {
          if (msg) showToast(msg);
          onChanged?.();
          void loadAll(true);
        }}
      />
      <ShareSpaceSheet
        visible={sharingSpace !== null}
        space={sharingSpace ? (spaces.find((s) => s.id === sharingSpace.id) ?? sharingSpace) : null}
        connections={acceptedConns}
        onClose={() => setSharingSpace(null)}
        onUpdated={(msg) => {
          showToast(msg);
          void loadAll(true);
        }}
      />
      <ConnectionTierSheet
        visible={selectedConn !== null}
        connection={selectedConn}
        onClose={() => setSelectedConn(null)}
        onSelectTier={(c, t) => void handleSelectTier(c, t)}
        onStartNeg={(c) => setNegotiatingConn(c)}
        onRemove={(id) => void handleRemoveConn(id)}
        onBlock={(id) => void handleRespond(id, 'block')}
      />
        <StartNegotiationSheet
          visible={negotiatingConn !== null}
          connection={negotiatingConn}
          connections={acceptedConns}
          onClose={() => setNegotiatingConn(null)}
          onStart={handleStartNeg}
          onOpenNetwork={() => {
            setNegotiatingConn(null);
            setTab('network');
          }}
        />
        <CollaborationActionSheet
          visible={menuTarget !== null}
          target={menuTarget}
          onClose={() => setMenuTarget(null)}
          onOpenSpace={(sp) => setActiveSpaceId(sp.id)}
          onRenameSpace={handleRenameSpace}
          onShareSpace={(sp) => setSharingSpace(sp)}
          onCopySpaceLink={(sp) =>
            void Clipboard.setStringAsync(buildPublicSpaceUrl(sp.slug)).then(() =>
              showToast('Link copiado.'),
            )
          }
          onDeleteSpace={handleDeleteSpace}
          onOpenNeg={(neg) => setOpenedNegId(neg.id)}
          onApproveNeg={(id) => void handleApproveNeg(id)}
          onRescheduleNeg={() => handleOpenStartNegFromActive()}
          onDeclineNeg={(id) => handleDeclineNeg(id)}
        />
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
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={() => { onChanged?.(); onClose(); }}>
      {content}
    </Modal>
  );
};
