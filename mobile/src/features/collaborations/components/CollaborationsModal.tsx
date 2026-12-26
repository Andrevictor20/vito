import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import {
  AmbientGlassWash,
  LiquidSegmentedControl,
  VitoGlassSurface,
} from '../../../components/glass';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { MyLinkSheet } from './MyLinkSheet';
import { NetworkTabContent } from './NetworkTabContent';
import { ShareSpaceSheet } from './ShareSpaceSheet';
import { styles } from './CollaborationsModal.styles';
import {
  ConnectionTier,
  ConnectionView,
  Negotiation,
  PublicProfile,
  Space,
  TIER_LABELS,
  applySpaceOp,
  approveNegotiation,
  createSpace,
  declineNegotiation,
  deleteSpace,
  fetchConnections,
  fetchNegotiations,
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
}

const TIERS: ConnectionTier[] = ['work', 'friend', 'inner_circle'];

export const CollaborationsModal: React.FC<CollaborationsModalProps> = ({
  visible,
  onClose,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<'active' | 'network'>('active');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [negotiations, setNegotiations] = useState<Negotiation[]>([]);
  const [connections, setConnections] = useState<ConnectionView[]>([]);
  const [showPrivateArtifacts, setShowPrivateArtifacts] = useState(false);
  const [myLinkVisible, setMyLinkVisible] = useState(false);
  const [sharingSpace, setSharingSpace] = useState<Space | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Rede search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState<PublicProfile | null>(null);
  const [searchEmpty, setSearchEmpty] = useState(false);

  // Quick poll creation
  const [creatingPoll, setCreatingPoll] = useState(false);
  const [pollTitle, setPollTitle] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  };

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const [sp, neg, conn] = await Promise.all([
        fetchSpaces(),
        fetchNegotiations(),
        fetchConnections(),
      ]);
      setSpaces(sp);
      setNegotiations(neg);
      setConnections(conn);
    } catch (err: unknown) {
      const detail = err instanceof Error && err.message ? err.message : 'erro desconhecido';
      showToast(`Erro ao carregar colaborações: ${detail}`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (visible) loadAll();
  }, [visible, loadAll]);

  const handleSearch = async () => {
    const q = searchQuery.trim().replace(/^@/, '');
    if (!q) return;
    setSearchResult(null);
    setSearchEmpty(false);
    try {
      const res = await searchHandle(q);
      if (res.found && res.profile) {
        setSearchResult(res.profile);
      } else {
        setSearchEmpty(true);
      }
    } catch {
      showToast('Limite de busca atingido ou erro.');
    }
  };

  const handleRequestConnect = async (handle: string) => {
    try {
      const view = await requestConnection(handle, 'friend');
      showToast(view.status === 'accepted' ? 'Conexão aceita automaticamente.' : 'Convite enviado.');
      setSearchResult(null);
      setSearchQuery('');
      loadAll();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Falha ao conectar.');
    }
  };

  const handleRespond = async (id: string, action: 'accept' | 'decline' | 'block') => {
    try {
      await respondConnection(id, action, 'friend');
      showToast(action === 'accept' ? 'Conexão aceita.' : action === 'block' ? 'Usuário bloqueado.' : 'Convite recusado.');
      loadAll();
    } catch {
      showToast('Falha ao responder convite.');
    }
  };

  const handleCycleTier = async (conn: ConnectionView) => {
    const next = TIERS[(TIERS.indexOf(conn.my_tier) + 1) % TIERS.length];
    try {
      await updateConnectionTier(conn.id, next);
      showToast(`Nível ajustado para ${TIER_LABELS[next]}.`);
      loadAll();
    } catch {
      showToast('Erro ao atualizar nível.');
    }
  };

  const handleRemoveConn = async (id: string) => {
    try {
      await removeConnection(id);
      showToast('Amizade removida.');
      loadAll();
    } catch {
      showToast('Falha ao remover amizade.');
    }
  };

  const handleStartNeg = async (conn: ConnectionView) => {
    try {
      await startNegotiation(conn.peer_user_id, `Encontro com ${conn.peer_name}`, 30);
      showToast('Negociação Vito ↔ Vito iniciada.');
      setTab('active');
      loadAll();
    } catch {
      showToast('Erro ao iniciar negociação.');
    }
  };

  const handleApproveNeg = async (id: string) => {
    try {
      const updated = await approveNegotiation(id, 'app');
      showToast(updated.status === 'confirmed' ? 'Confirmado na agenda de ambos!' : 'Aguardando confirmação do outro lado.');
      loadAll();
    } catch {
      showToast('Falha ao aprovar negociação.');
    }
  };

  const handleDeclineNeg = async (id: string) => {
    try {
      await declineNegotiation(id);
      showToast('Negociação encerrada.');
      loadAll();
    } catch {
      showToast('Falha ao recusar.');
    }
  };

  const handleCreatePoll = async () => {
    const title = pollTitle.trim();
    if (!title) return;
    try {
      await createSpace({
        kind: 'poll',
        title,
        visibility: 'link_guest',
        initial_state: {
          options: ['Quinta 20h', 'Sexta 20h', 'Sábado 19h'],
        },
      });
      setPollTitle('');
      setCreatingPoll(false);
      showToast('Colaboração criada.');
      loadAll();
    } catch {
      showToast('Erro ao criar colaboração.');
    }
  };

  const handleVote = async (slug: string, optionId: string) => {
    try {
      await applySpaceOp(slug, { type: 'toggle_vote', path: 'votes', item_id: optionId });
      loadAll();
    } catch {
      showToast('Erro ao registrar voto.');
    }
  };

  const handleDeleteSpace = (sp: Space) => {
    Alert.alert(
      'Apagar item',
      `Deseja apagar "${sp.title}" permanentemente?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Apagar',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteSpace(sp.slug);
              showToast('Item apagado.');
              loadAll(true);
            } catch (err: unknown) {
              showToast(err instanceof Error ? err.message : 'Erro ao apagar item.');
            }
          },
        },
      ],
    );
  };

  const activeSpaces = spaces.filter((s) => s.kind !== 'custom_artifact');
  const privateArtifacts = spaces.filter((s) => s.kind === 'custom_artifact');
  const pendingIncoming = connections.filter((c) => c.status === 'pending' && !c.initiated_by_me);
  const pendingOutgoing = connections.filter((c) => c.status === 'pending' && c.initiated_by_me);
  const acceptedConns = connections.filter((c) => c.status === 'accepted');

  const handleOpenSpace = (slug: string) => {
    const url = `https://vito.rasppi.cloud/s/${slug}`;
    Linking.openURL(url).catch(() => showToast('Não foi possível abrir o link.'));
  };

  const topPad = Platform.OS === 'android'
    ? Math.max((StatusBar.currentHeight || 0) + 12, insets.top + 8, 36)
    : Math.max(insets.top + 8, 16);

  const spaceAccent = (kind: Space['kind']) => {
    if (kind === 'trip') return { bg: colors.tealBg, fg: colors.teal };
    if (kind === 'goal') return { bg: colors.purpleBg, fg: colors.purple };
    if (kind === 'booking') return { bg: colors.greenBg, fg: colors.acc };
    return { bg: colors.blueBg, fg: colors.blue };
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.page }]}>
        <AmbientGlassWash />
        <View style={[styles.header, { paddingTop: topPad }]}>
          <View style={styles.headerLeft}>
            <Text style={[styles.title, { color: colors.ink }]}>Colaborações</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>Rede Vito, encontros e artefatos</Text>
          </View>
          <View style={styles.headerActions}>
            <VitoGlassSurface variant="chip" borderRadius={999}>
              <TouchableOpacity
                onPress={() => setMyLinkVisible(true)}
                activeOpacity={0.85}
                style={styles.linkBtn}
                accessibilityLabel="Configurar Meu link"
              >
                <ProtoUiIcon name="link" size={14} color={colors.blue} />
                <Text style={[styles.linkBtnText, { color: colors.ink }]}>Meu link</Text>
              </TouchableOpacity>
            </VitoGlassSurface>
            <VitoGlassSurface variant="chip" borderRadius={999}>
              <TouchableOpacity
                onPress={onClose}
                accessibilityLabel="Fechar Colaborações"
                style={styles.closeBtn}
              >
                <ProtoUiIcon name="close" size={20} color={colors.ink} />
              </TouchableOpacity>
            </VitoGlassSurface>
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginBottom: 10 }}>
          <LiquidSegmentedControl
            value={tab}
            onChange={(id) => setTab(id as 'active' | 'network')}
            options={[
              {
                id: 'active',
                label: 'Ativas',
                badge: activeSpaces.length + negotiations.length > 0
                  ? activeSpaces.length + negotiations.length
                  : undefined,
              },
              {
                id: 'network',
                label: 'Rede',
                badge: pendingIncoming.length > 0
                  ? pendingIncoming.length
                  : acceptedConns.length > 0
                    ? acceptedConns.length
                    : undefined,
              },
            ]}
          />
        </View>

        {toast && (
          <View style={[styles.toast, { backgroundColor: colors.ink }]}>
            <Text style={[styles.toastText, { color: colors.bg }]}>{toast}</Text>
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={colors.blue} style={styles.loader} />
        ) : (
          <ScrollView
            contentContainerStyle={styles.scroll}
            refreshControl={(
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => loadAll(true)}
                tintColor={colors.blue}
              />
            )}
          >
            {tab === 'active' ? (
              <>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: colors.muted }]}>Negociações Vito ↔ Vito</Text>
                </View>
                {negotiations.length === 0 ? (
                  <VitoGlassSurface variant="card" borderRadius={22} style={styles.emptyCard}>
                    <View style={[styles.iconTile, { backgroundColor: colors.orangeBg }]}>
                      <ProtoUiIcon name="calendar-today" size={18} color={colors.orange} />
                    </View>
                    <Text style={[styles.emptyTitle, { color: colors.ink }]}>Nenhum encontro pendente</Text>
                    <Text style={[styles.emptySub, { color: colors.muted }]}>
                      Toque em Marcar encontro em uma conexão na aba Rede.
                    </Text>
                  </VitoGlassSurface>
                ) : (
                  negotiations.map((neg) => {
                    const isConf = neg.status === 'confirmed';
                    const isWait = neg.status === 'awaiting_approval';
                    const pill = isConf
                      ? { bg: colors.greenBg, fg: colors.acc, label: 'Confirmada' }
                      : isWait
                        ? { bg: colors.orangeBg, fg: colors.orange, label: 'Aguardando aprovação' }
                        : { bg: colors.redBg, fg: colors.red, label: 'Recusada' };
                    return (
                      <VitoGlassSurface key={neg.id} variant="card" borderRadius={22} style={styles.card}>
                        <View style={styles.cardRow}>
                          <View style={[styles.iconTile, { backgroundColor: pill.bg }]}>
                            <ProtoUiIcon name="calendar-today" size={18} color={pill.fg} />
                          </View>
                          <View style={styles.cardInfo}>
                            <Text style={[styles.cardTitle, { color: colors.ink }]}>{neg.topic}</Text>
                            <Text style={[styles.cardSub, { color: colors.muted }]}>Rodada {neg.round_count}/4 · Double Opt-In</Text>
                          </View>
                        </View>
                        <View style={[styles.statusPill, { backgroundColor: pill.bg }]}>
                          <Text style={[styles.statusPillText, { color: pill.fg }]}>{pill.label}</Text>
                        </View>
                        {neg.selected_slot && (
                          <View style={[styles.slotRow, { backgroundColor: colors.blueBg }]}>
                            <ProtoUiIcon name="schedule" size={15} color={colors.blue} />
                            <Text style={[styles.slotText, { color: colors.blue }]}>
                              {new Date(neg.selected_slot.start).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                            </Text>
                          </View>
                        )}
                        {isWait && (
                          <View style={styles.rowBtns}>
                            <TouchableOpacity onPress={() => handleApproveNeg(neg.id)} style={[styles.btnPrimary, { backgroundColor: colors.acc }]}>
                              <Text style={[styles.btnPrimaryText, { color: '#FFFFFF' }]}>Confirmar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => handleDeclineNeg(neg.id)} style={[styles.btnGhost, { backgroundColor: colors.redBg }]}>
                              <Text style={[styles.btnGhostText, { color: colors.red }]}>Recusar</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </VitoGlassSurface>
                    );
                  })
                )}

                <View style={[styles.sectionHeader, { marginTop: 10 }]}>
                  <Text style={[styles.sectionTitle, { color: colors.muted }]}>Colaborações ativas</Text>
                  <TouchableOpacity
                    onPress={() => setCreatingPoll((v) => !v)}
                    style={[styles.sectionActionPill, { backgroundColor: colors.blueBg }]}
                  >
                    <Text style={[styles.sectionActionText, { color: colors.blue }]}>{creatingPoll ? 'Cancelar' : '+ Nova votação'}</Text>
                  </TouchableOpacity>
                </View>

                {creatingPoll && (
                  <VitoGlassSurface variant="card" borderRadius={22} style={styles.card}>
                    <TextInput
                      value={pollTitle}
                      onChangeText={setPollTitle}
                      placeholder="Ex.: Jantar de sexta"
                      placeholderTextColor={colors.muted}
                      style={[styles.input, { color: colors.ink, backgroundColor: colors.surf }]}
                    />
                    <TouchableOpacity onPress={handleCreatePoll} style={[styles.btnPrimary, { backgroundColor: colors.blue, marginTop: 10 }]}>
                      <Text style={[styles.btnPrimaryText, { color: '#FFFFFF' }]}>Criar colaboração</Text>
                    </TouchableOpacity>
                  </VitoGlassSurface>
                )}

                {activeSpaces.length === 0 ? (
                  <VitoGlassSurface variant="card" borderRadius={22} style={styles.emptyCard}>
                    <View style={[styles.iconTile, { backgroundColor: colors.blueBg }]}>
                      <ProtoUiIcon name="groups" size={18} color={colors.blue} />
                    </View>
                    <Text style={[styles.emptyTitle, { color: colors.ink }]}>Nenhuma colaboração ativa</Text>
                    <Text style={[styles.emptySub, { color: colors.muted }]}>
                      Crie uma votação acima ou peça no chat um roteiro de viagem ou página interativa.
                    </Text>
                  </VitoGlassSurface>
                ) : (
                  activeSpaces.map((sp) => {
                    const ac = spaceAccent(sp.kind);
                    let parsed: { options?: string[]; votes?: Record<string, string[]> } = {};
                    try { parsed = JSON.parse(sp.state_json || '{}'); } catch { parsed = {}; }
                    return (
                      <VitoGlassSurface key={sp.id} variant="card" borderRadius={22} style={styles.card}>
                        <View style={styles.cardRow}>
                          <View style={[styles.iconTile, { backgroundColor: ac.bg }]}>
                            <ProtoUiIcon name="auto-awesome" size={18} color={ac.fg} />
                          </View>
                          <View style={styles.cardInfo}>
                            <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={1}>{sp.title}</Text>
                            <Text style={[styles.cardSub, { color: colors.muted }]}>
                              v{sp.state_version} · {(sp.members?.length ?? 1)} participante(s)
                            </Text>
                          </View>
                          <View style={styles.inlineActions}>
                            <TouchableOpacity onPress={() => setSharingSpace(sp)} style={[styles.actionChip, { backgroundColor: colors.greenBg }]}>
                              <Text style={[styles.actionChipText, { color: colors.acc }]}>Enviar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => handleOpenSpace(sp.slug)} style={[styles.actionChip, { backgroundColor: ac.bg }]}>
                              <Text style={[styles.actionChipText, { color: ac.fg }]}>Abrir</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => Clipboard.setStringAsync(`https://vito.rasppi.cloud/s/${sp.slug}`).then(() => showToast('Link copiado.'))}
                              style={[styles.actionChip, { backgroundColor: colors.surf }]}
                            >
                              <Text style={[styles.actionChipText, { color: colors.ink }]}>Copiar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => handleDeleteSpace(sp)}
                              style={[styles.actionChip, { backgroundColor: colors.redBg }]}
                              accessibilityLabel={`Apagar ${sp.title}`}
                            >
                              <ProtoUiIcon name="delete-outline" size={16} color={colors.red} />
                            </TouchableOpacity>
                          </View>
                        </View>
                        {parsed.options && parsed.options.length > 0 && (
                          <View style={styles.voteRow}>
                            {parsed.options.map((opt) => {
                              const count = parsed.votes?.[opt]?.length ?? 0;
                              return (
                                <TouchableOpacity
                                  key={opt}
                                  onPress={() => handleVote(sp.slug, opt)}
                                  style={[styles.voteChip, { backgroundColor: count > 0 ? ac.bg : colors.surf }]}
                                >
                                  <Text style={[styles.voteChipText, { color: count > 0 ? ac.fg : colors.ink }]}>
                                    {opt} ({count})
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        )}
                      </VitoGlassSurface>
                    );
                  })
                )}

                <TouchableOpacity
                  onPress={() => setShowPrivateArtifacts((v) => !v)}
                  style={[styles.accordionHeader, { backgroundColor: colors.bg }]}
                >
                  <View style={styles.accordionLeft}>
                    <View style={[styles.iconTile, { backgroundColor: colors.purpleBg, width: 32, height: 32, borderRadius: 10 }]}>
                      <ProtoUiIcon name="auto-awesome" size={16} color={colors.purple} />
                    </View>
                    <Text style={[styles.cardTitle, { color: colors.ink, fontSize: 14 }]}>
                      Meus artefatos privados ({privateArtifacts.length})
                    </Text>
                  </View>
                  <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
                </TouchableOpacity>
                {showPrivateArtifacts && privateArtifacts.map((art) => (
                  <VitoGlassSurface key={art.id} variant="card" borderRadius={20} style={styles.card}>
                    <View style={styles.cardTopRow}>
                      <View style={styles.cardInfo}>
                        <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={1}>{art.title}</Text>
                        <Text style={[styles.cardSub, { color: colors.muted }]}>/s/{art.slug}</Text>
                      </View>
                      <View style={styles.inlineActions}>
                        <TouchableOpacity onPress={() => handleOpenSpace(art.slug)} style={[styles.actionChip, { backgroundColor: colors.purpleBg }]}>
                          <Text style={[styles.actionChipText, { color: colors.purple }]}>Abrir</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleDeleteSpace(art)}
                          style={[styles.actionChip, { backgroundColor: colors.redBg }]}
                          accessibilityLabel={`Apagar ${art.title}`}
                        >
                          <ProtoUiIcon name="delete-outline" size={16} color={colors.red} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </VitoGlassSurface>
                ))}
              </>
            ) : (
              <NetworkTabContent
                searchQuery={searchQuery}
                onChangeSearchQuery={setSearchQuery}
                onSearch={handleSearch}
                searchResult={searchResult}
                searchEmpty={searchEmpty}
                onRequestConnect={handleRequestConnect}
                pendingIncoming={pendingIncoming}
                pendingOutgoing={pendingOutgoing}
                acceptedConns={acceptedConns}
                onRespond={handleRespond}
                onCycleTier={handleCycleTier}
                onStartNeg={handleStartNeg}
                onRemoveConn={handleRemoveConn}
              />
            )}
          </ScrollView>
        )}
      </View>

      <MyLinkSheet visible={myLinkVisible} onClose={() => setMyLinkVisible(false)} />
      <ShareSpaceSheet
        visible={sharingSpace !== null}
        space={sharingSpace ? (spaces.find((s) => s.id === sharingSpace.id) ?? sharingSpace) : null}
        connections={acceptedConns}
        onClose={() => setSharingSpace(null)}
        onUpdated={(msg) => {
          showToast(msg);
          loadAll(true);
        }}
      />
    </Modal>
  );
};
