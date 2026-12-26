import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { PressableScale } from '../../../theme/vitoMotion';
import { MyLinkSheet } from './MyLinkSheet';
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
  fetchConnections,
  fetchNegotiations,
  fetchSpaces,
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
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [negotiations, setNegotiations] = useState<Negotiation[]>([]);
  const [connections, setConnections] = useState<ConnectionView[]>([]);
  const [showPrivateArtifacts, setShowPrivateArtifacts] = useState(false);
  const [myLinkVisible, setMyLinkVisible] = useState(false);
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

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sp, neg, conn] = await Promise.all([
        fetchSpaces(),
        fetchNegotiations(),
        fetchConnections(),
      ]);
      setSpaces(sp);
      setNegotiations(neg);
      setConnections(conn);
    } catch {
      showToast('Erro ao carregar colaborações.');
    } finally {
      setLoading(false);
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

  const activeSpaces = spaces.filter((s) => s.kind !== 'custom_artifact');
  const privateArtifacts = spaces.filter((s) => s.kind === 'custom_artifact');
  const pendingIncoming = connections.filter((c) => c.status === 'pending' && !c.initiated_by_me);
  const acceptedConns = connections.filter((c) => c.status === 'accepted');

  const topPad = Platform.OS === 'android'
    ? Math.max((StatusBar.currentHeight || 0) + 12, insets.top + 8, 36)
    : Math.max(insets.top + 8, 16);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { borderBottomColor: colors.line, paddingTop: topPad }]}>
          <Text style={[styles.title, { color: colors.ink }]}>Colaborações</Text>
          <View style={styles.headerActions}>
            <PressableScale
              onPress={() => setMyLinkVisible(true)}
              style={[styles.linkBtn, { borderColor: colors.line, backgroundColor: colors.surface }]}
              accessibilityLabel="Configurar Meu link"
            >
              <Text style={[styles.linkBtnText, { color: colors.ink }]}>Meu link</Text>
            </PressableScale>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Fechar Colaborações" style={styles.closeBtn}>
              <ProtoUiIcon name="close" size={22} color={colors.muted} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={[styles.segment, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          {(['active', 'network'] as const).map((t) => {
            const active = tab === t;
            return (
              <TouchableOpacity
                key={t}
                onPress={() => setTab(t)}
                style={[styles.segBtn, active && { backgroundColor: colors.surface }]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.segText, { color: active ? colors.ink : colors.muted }]}>
                  {t === 'active' ? 'Ativas' : `Rede${pendingIncoming.length ? ` (${pendingIncoming.length})` : ''}`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {toast && (
          <View style={[styles.toast, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <Text style={[styles.toastText, { color: colors.ink }]}>{toast}</Text>
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={colors.accent} style={styles.loader} />
        ) : (
          <ScrollView contentContainerStyle={styles.scroll}>
            {tab === 'active' ? (
              <>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: colors.muted }]}>Negociações Vito ↔ Vito</Text>
                </View>
                {negotiations.length === 0 ? (
                  <Text style={[styles.empty, { color: colors.muted }]}>Nenhuma negociação em andamento.</Text>
                ) : (
                  negotiations.map((neg) => (
                    <View key={neg.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
                      <Text style={[styles.cardTitle, { color: colors.ink }]}>{neg.topic}</Text>
                      <Text style={[styles.cardSub, { color: colors.muted }]}>
                        Status: {neg.status === 'confirmed' ? 'Confirmada' : neg.status === 'awaiting_approval' ? 'Aguardando aprovação' : neg.status === 'declined' ? 'Recusada' : 'Em aberto'} · Rodada {neg.round_count}/4
                      </Text>
                      {neg.selected_slot && (
                        <Text style={[styles.cardSub, { color: colors.accent }]}>
                          Horário: {new Date(neg.selected_slot.start).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                        </Text>
                      )}
                      {neg.status === 'awaiting_approval' && (
                        <View style={styles.rowBtns}>
                          <PressableScale onPress={() => handleApproveNeg(neg.id)} style={[styles.btnPrimary, { backgroundColor: colors.ink }]}>
                            <Text style={[styles.btnPrimaryText, { color: colors.bg }]}>Confirmar</Text>
                          </PressableScale>
                          <PressableScale onPress={() => handleDeclineNeg(neg.id)} style={[styles.btnGhost, { borderColor: colors.line }]}>
                            <Text style={[styles.btnGhostText, { color: colors.muted }]}>Recusar</Text>
                          </PressableScale>
                        </View>
                      )}
                    </View>
                  ))
                )}

                <View style={[styles.sectionHeader, { marginTop: 18 }]}>
                  <Text style={[styles.sectionTitle, { color: colors.muted }]}>Colaborações ativas</Text>
                  <TouchableOpacity onPress={() => setCreatingPoll((v) => !v)}>
                    <Text style={[styles.linkInline, { color: colors.accent }]}>{creatingPoll ? 'Cancelar' : 'Nova votação'}</Text>
                  </TouchableOpacity>
                </View>

                {creatingPoll && (
                  <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
                    <TextInput
                      value={pollTitle}
                      onChangeText={setPollTitle}
                      placeholder="Ex.: Jantar de sexta"
                      placeholderTextColor={colors.muted}
                      style={[styles.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surface }]}
                    />
                    <PressableScale onPress={handleCreatePoll} style={[styles.btnPrimary, { backgroundColor: colors.ink, marginTop: 8 }]}>
                      <Text style={[styles.btnPrimaryText, { color: colors.bg }]}>Criar colaboração</Text>
                    </PressableScale>
                  </View>
                )}

                {activeSpaces.length === 0 ? (
                  <Text style={[styles.empty, { color: colors.muted }]}>Nenhuma colaboração ativa ainda.</Text>
                ) : (
                  activeSpaces.map((sp) => {
                    let parsed: { options?: string[]; votes?: Record<string, string[]> } = {};
                    try { parsed = JSON.parse(sp.state_json || '{}'); } catch { parsed = {}; }
                    return (
                      <View key={sp.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
                        <View style={styles.cardTopRow}>
                          <Text style={[styles.cardTitle, { color: colors.ink }]}>{sp.title}</Text>
                          <TouchableOpacity onPress={() => Clipboard.setStringAsync(`https://vito.app/s/${sp.slug}`).then(() => showToast('Link copiado.'))}>
                            <Text style={[styles.linkInline, { color: colors.accent }]}>Copiar link</Text>
                          </TouchableOpacity>
                        </View>
                        <Text style={[styles.cardSub, { color: colors.muted }]}>
                          v{sp.state_version} · {(sp.members?.length ?? 1)} participante(s)
                        </Text>
                        {parsed.options && parsed.options.length > 0 && (
                          <View style={styles.voteRow}>
                            {parsed.options.map((opt) => (
                              <TouchableOpacity
                                key={opt}
                                onPress={() => handleVote(sp.slug, opt)}
                                style={[styles.voteChip, { borderColor: colors.line, backgroundColor: colors.surface }]}
                              >
                                <Text style={[styles.voteChipText, { color: colors.ink }]}>
                                  {opt} ({parsed.votes?.[opt]?.length ?? 0})
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        )}
                      </View>
                    );
                  })
                )}

                <TouchableOpacity
                  onPress={() => setShowPrivateArtifacts((v) => !v)}
                  style={[styles.accordionHeader, { borderColor: colors.line }]}
                >
                  <Text style={[styles.sectionTitle, { color: colors.muted }]}>
                    Meus artefatos privados ({privateArtifacts.length})
                  </Text>
                  <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
                </TouchableOpacity>
                {showPrivateArtifacts && privateArtifacts.map((art) => (
                  <View key={art.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
                    <Text style={[styles.cardTitle, { color: colors.ink }]}>{art.title}</Text>
                    <Text style={[styles.cardSub, { color: colors.muted }]}>Migrado · /s/{art.slug}</Text>
                  </View>
                ))}
              </>
            ) : (
              <>
                <Text style={[styles.sectionTitle, { color: colors.muted, marginBottom: 8 }]}>Buscar por @handle</Text>
                <View style={styles.searchRow}>
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="@usuario"
                    placeholderTextColor={colors.muted}
                    onSubmitEditing={handleSearch}
                    style={[styles.searchInput, { color: colors.ink, backgroundColor: colors.surface, borderColor: colors.line }]}
                  />
                  <PressableScale onPress={handleSearch} style={[styles.searchBtn, { backgroundColor: colors.ink }]}>
                    <Text style={[styles.btnPrimaryText, { color: colors.bg }]}>Buscar</Text>
                  </PressableScale>
                </View>

                {searchEmpty && <Text style={[styles.empty, { color: colors.muted }]}>Nenhum usuário encontrado com esse @handle.</Text>}
                {searchResult && (
                  <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
                    <Text style={[styles.cardTitle, { color: colors.ink }]}>{searchResult.display_name}</Text>
                    <Text style={[styles.cardSub, { color: colors.muted }]}>@{searchResult.handle}</Text>
                    <PressableScale onPress={() => handleRequestConnect(searchResult.handle)} style={[styles.btnPrimary, { backgroundColor: colors.ink, marginTop: 8 }]}>
                      <Text style={[styles.btnPrimaryText, { color: colors.bg }]}>Conectar</Text>
                    </PressableScale>
                  </View>
                )}

                {pendingIncoming.length > 0 && (
                  <>
                    <Text style={[styles.sectionTitle, { color: colors.muted, marginTop: 16, marginBottom: 8 }]}>Convites pendentes</Text>
                    {pendingIncoming.map((c) => (
                      <View key={c.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
                        <Text style={[styles.cardTitle, { color: colors.ink }]}>{c.peer_name || `@${c.peer_handle}`}</Text>
                        <Text style={[styles.cardSub, { color: colors.muted }]}>@{c.peer_handle}</Text>
                        <View style={styles.rowBtns}>
                          <PressableScale onPress={() => handleRespond(c.id, 'accept')} style={[styles.btnPrimary, { backgroundColor: colors.ink }]}>
                            <Text style={[styles.btnPrimaryText, { color: colors.bg }]}>Aceitar</Text>
                          </PressableScale>
                          <PressableScale onPress={() => handleRespond(c.id, 'decline')} style={[styles.btnGhost, { borderColor: colors.line }]}>
                            <Text style={[styles.btnGhostText, { color: colors.muted }]}>Recusar</Text>
                          </PressableScale>
                          <PressableScale onPress={() => handleRespond(c.id, 'block')} style={[styles.btnGhost, { borderColor: colors.line }]}>
                            <Text style={[styles.btnGhostText, { color: colors.muted }]}>Bloquear</Text>
                          </PressableScale>
                        </View>
                      </View>
                    ))}
                  </>
                )}

                <Text style={[styles.sectionTitle, { color: colors.muted, marginTop: 16, marginBottom: 8 }]}>
                  Conexões ({acceptedConns.length})
                </Text>
                {acceptedConns.length === 0 ? (
                  <Text style={[styles.empty, { color: colors.muted }]}>Você ainda não adicionou ninguém à sua Rede Vito.</Text>
                ) : (
                  acceptedConns.map((c) => (
                    <View key={c.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
                      <View style={styles.cardTopRow}>
                        <View>
                          <Text style={[styles.cardTitle, { color: colors.ink }]}>{c.peer_name || `@${c.peer_handle}`}</Text>
                          <Text style={[styles.cardSub, { color: colors.muted }]}>@{c.peer_handle}</Text>
                        </View>
                        <TouchableOpacity onPress={() => handleCycleTier(c)} style={[styles.tierPill, { borderColor: colors.line, backgroundColor: colors.surface }]}>
                          <Text style={[styles.tierText, { color: colors.ink }]}>{TIER_LABELS[c.my_tier]}</Text>
                        </TouchableOpacity>
                      </View>
                      <PressableScale onPress={() => handleStartNeg(c)} style={[styles.btnGhost, { borderColor: colors.line, marginTop: 8 }]}>
                        <Text style={[styles.btnGhostText, { color: colors.ink }]}>Marcar encontro</Text>
                      </PressableScale>
                    </View>
                  ))
                )}
              </>
            )}
          </ScrollView>
        )}
      </View>

      <MyLinkSheet visible={myLinkVisible} onClose={() => setMyLinkVisible(false)} />
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, borderBottomWidth: 1 },
  title: { fontSize: 20, fontWeight: '700' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  linkBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  linkBtnText: { fontSize: 13, fontWeight: '600' },
  closeBtn: { padding: 4 },
  segment: { flexDirection: 'row', margin: 16, marginBottom: 8, padding: 4, borderRadius: 14, borderWidth: 1 },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  segText: { fontSize: 14, fontWeight: '600' },
  toast: { marginHorizontal: 16, marginBottom: 8, padding: 10, borderRadius: 12, borderWidth: 1 },
  toastText: { fontSize: 13, textAlign: 'center', fontWeight: '500' },
  loader: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 40, gap: 10 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  sectionTitle: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  empty: { fontSize: 13, paddingVertical: 8 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 8 },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cardSub: { fontSize: 12, marginTop: 2 },
  rowBtns: { flexDirection: 'row', gap: 8, marginTop: 10 },
  btnPrimary: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  btnPrimaryText: { fontSize: 13, fontWeight: '700' },
  btnGhost: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
  btnGhostText: { fontSize: 13, fontWeight: '600' },
  linkInline: { fontSize: 13, fontWeight: '600' },
  voteRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  voteChip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  voteChipText: { fontSize: 12, fontWeight: '600' },
  accordionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, marginTop: 10, borderTopWidth: 1 },
  searchRow: { flexDirection: 'row', gap: 8, marginBottom: 10, alignItems: 'stretch' },
  searchInput: { flex: 1, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14 },
  searchBtn: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  tierPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1 },
  tierText: { fontSize: 12, fontWeight: '600' },
});
