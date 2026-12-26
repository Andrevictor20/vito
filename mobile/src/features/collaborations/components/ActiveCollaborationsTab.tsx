import React, { useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import type { Negotiation, Space } from '../services/collaborationsApi';
import { styles } from './CollaborationsModal.styles';

interface ActiveCollaborationsTabProps {
  negotiations: Negotiation[];
  activeSpaces: Space[];
  privateArtifacts: Space[];
  onApproveNeg: (id: string) => void;
  onDeclineNeg: (id: string) => void;
  onOpenCreate: () => void;
  onOpenStartNeg: () => void;
  onOpenSpace: (space: Space) => void;
  onShareSpace: (space: Space) => void;
  onCopySpaceLink: (space: Space) => void;
  onDeleteSpace: (space: Space) => void;
}

function parseSpaceMeta(sp: Space): {
  completed: boolean;
  subtitle: string;
  initials: string[];
} {
  let parsed: { options?: string[]; votes?: Record<string, string[]>; items?: unknown[]; status?: string; winner?: string } = {};
  try {
    parsed = JSON.parse(sp.state_json || '{}');
  } catch {
    parsed = {};
  }
  const members = sp.members ?? [];
  const initials = members.slice(0, 3).map((m, idx) => {
    const label = (m.guest_name || m.user_id || `P${idx + 1}`).trim();
    return label.slice(0, 1).toUpperCase();
  });
  if (initials.length === 0) initials.push('V');

  const guests = members.filter((m) => !m.user_id && m.guest_name).length;
  let subtitle = '';
  if (parsed.status === 'completed' && parsed.winner) {
    subtitle = `Confirmado: ${parsed.winner}`;
  } else if (sp.kind === 'poll') {
    const votes = parsed.votes ?? {};
    const total = Object.values(votes).reduce((acc, arr) => acc + (arr?.length ?? 0), 0);
    subtitle = guests > 0
      ? `${guests} convidado(s) web · ${total} voto(s)`
      : `${members.length || 1} participante(s) · ${total} voto(s)`;
  } else {
    const count = parsed.items?.length ?? 0;
    subtitle = `${count} ${count === 1 ? 'item' : 'itens'}`;
  }
  return { completed: parsed.status === 'completed', subtitle, initials };
}

function kindLabel(kind: Space['kind']): string {
  switch (kind) {
    case 'poll':
      return 'Votação';
    case 'trip':
      return 'Viagem';
    case 'goal':
      return 'Meta';
    case 'booking':
      return 'Agendamento';
    default:
      return 'Artefato';
  }
}

export const ActiveCollaborationsTab: React.FC<ActiveCollaborationsTabProps> = ({
  negotiations,
  activeSpaces,
  privateArtifacts,
  onApproveNeg,
  onDeclineNeg,
  onOpenCreate,
  onOpenStartNeg,
  onOpenSpace,
  onShareSpace,
  onCopySpaceLink,
  onDeleteSpace,
}) => {
  const { colors } = useTheme();
  const [showCompleted, setShowCompleted] = useState(false);
  const [showPrivateArtifacts, setShowPrivateArtifacts] = useState(false);

  const ongoing = activeSpaces.filter((s) => !parseSpaceMeta(s).completed);
  const completed = activeSpaces.filter((s) => parseSpaceMeta(s).completed);

  const openSpaceMenu = (sp: Space) => {
    Alert.alert(sp.title, 'Ações', [
      { text: 'Abrir', onPress: () => onOpenSpace(sp) },
      { text: 'Compartilhar', onPress: () => onShareSpace(sp) },
      { text: 'Copiar link', onPress: () => onCopySpaceLink(sp) },
      { text: 'Apagar', style: 'destructive', onPress: () => onDeleteSpace(sp) },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  return (
    <>
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Negociações Vito ↔ Vito</Text>
        <TouchableOpacity
          onPress={onOpenStartNeg}
          style={[styles.sectionActionPill, { backgroundColor: colors.ink }]}
        >
          <Text style={[styles.sectionActionText, { color: colors.bg }]}>+ Marcar</Text>
        </TouchableOpacity>
      </View>

      {negotiations.length === 0 ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onOpenStartNeg}
          style={[styles.emptyCard, { backgroundColor: colors.bg, borderColor: colors.line }]}
        >
          <View style={[styles.iconTile, { backgroundColor: colors.surf }]}>
            <ProtoUiIcon name="calendar-today" size={18} color={colors.ink} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>Nenhum encontro pendente</Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>
            Toque aqui ou em "+ Marcar" para negociar um horário com suas conexões.
          </Text>
        </TouchableOpacity>
      ) : (
        negotiations.map((neg) => {
          const isConf = neg.status === 'confirmed';
          const isWait = neg.status === 'awaiting_approval';
          const slotLabel = neg.selected_slot
            ? new Date(neg.selected_slot.start).toLocaleString('pt-BR', {
                weekday: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })
            : null;
          const statusLabel = isConf
            ? 'Confirmado na agenda'
            : isWait
              ? neg.initiator_approved && !neg.responder_approved
                ? 'Você confirmou · Aguardando resposta'
                : 'Aguardando sua confirmação'
              : 'Encerrada';
          return (
            <View key={neg.id} style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>
                {neg.topic}
                {slotLabel ? ` · ${slotLabel}` : ''}
              </Text>
              <View style={styles.statusInlineRow}>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: isConf || isWait ? colors.acc : colors.muted },
                  ]}
                />
                <Text style={[styles.statusInlineText, { color: isConf || isWait ? colors.acc : colors.muted }]}>
                  {statusLabel}
                </Text>
              </View>
              {isWait && (
                <View style={styles.rowBtns}>
                  <TouchableOpacity
                    onPress={() => onApproveNeg(neg.id)}
                    style={[styles.btnPrimary, { backgroundColor: colors.ink }]}
                  >
                    <Text style={[styles.btnPrimaryText, { color: colors.bg }]}>Confirmar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => onDeclineNeg(neg.id)}
                    style={[styles.btnGhost, { backgroundColor: colors.surf }]}
                  >
                    <Text style={[styles.btnGhostText, { color: colors.ink }]}>Recusar</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        })
      )}

      <View style={[styles.sectionHeader, { marginTop: 14 }]}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Em andamento</Text>
        <TouchableOpacity
          onPress={onOpenCreate}
          style={[styles.sectionActionPill, { backgroundColor: colors.ink }]}
        >
          <Text style={[styles.sectionActionText, { color: colors.bg }]}>+ Nova</Text>
        </TouchableOpacity>
      </View>

      {ongoing.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: colors.bg, borderColor: colors.line }]}>
          <View style={[styles.iconTile, { backgroundColor: colors.surf }]}>
            <ProtoUiIcon name="groups" size={18} color={colors.ink} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>Nenhuma colaboração ativa</Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>
            Crie uma votação, roteiro de viagem ou meta em grupo acima.
          </Text>
        </View>
      ) : (
        ongoing.map((sp) => {
          const meta = parseSpaceMeta(sp);
          return (
            <TouchableOpacity
              key={sp.id}
              activeOpacity={0.85}
              onPress={() => onOpenSpace(sp)}
              style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}
            >
              <View style={styles.cardRow}>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={1}>
                    {sp.title} · {kindLabel(sp.kind)}
                  </Text>
                  <View style={styles.avatarMetaRow}>
                    <View style={styles.avatarStack}>
                      {meta.initials.map((ch, idx) => (
                        <View
                          key={`${sp.id}-av-${idx}`}
                          style={[
                            styles.miniAvatar,
                            {
                              backgroundColor: colors.ink,
                              borderColor: colors.bg,
                              marginLeft: idx === 0 ? 0 : -8,
                            },
                          ]}
                        >
                          <Text style={[styles.miniAvatarText, { color: colors.bg }]}>{ch}</Text>
                        </View>
                      ))}
                    </View>
                    <Text style={[styles.cardSub, { color: colors.muted }]} numberOfLines={1}>
                      {meta.subtitle}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => onShareSpace(sp)}
                  style={[styles.iconPillBtn, { backgroundColor: colors.surf }]}
                  accessibilityLabel="Compartilhar"
                >
                  <ProtoUiIcon name="share" size={15} color={colors.ink} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => openSpaceMenu(sp)}
                  style={[styles.iconPillBtn, { backgroundColor: colors.surf }]}
                  accessibilityLabel="Mais opções"
                >
                  <ProtoUiIcon name="more-horiz" size={16} color={colors.ink} />
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          );
        })
      )}

      {completed.length > 0 && (
        <>
          <TouchableOpacity
            onPress={() => setShowCompleted((v) => !v)}
            style={[styles.accordionHeader, { backgroundColor: colors.bg, borderColor: colors.line }]}
          >
            <Text style={[styles.accordionTitle, { color: colors.ink }]}>
              Concluídas ({completed.length})
            </Text>
            <ProtoUiIcon name={showCompleted ? 'expand-less' : 'chevron-right'} size={18} color={colors.muted} />
          </TouchableOpacity>
          {showCompleted &&
            completed.map((sp) => (
              <TouchableOpacity
                key={sp.id}
                onPress={() => onOpenSpace(sp)}
                style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}
              >
                <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={1}>
                  {sp.title}
                </Text>
                <Text style={[styles.cardSub, { color: colors.muted }]}>
                  {parseSpaceMeta(sp).subtitle}
                </Text>
              </TouchableOpacity>
            ))}
        </>
      )}

      <TouchableOpacity
        onPress={() => setShowPrivateArtifacts((v) => !v)}
        style={[styles.accordionHeader, { backgroundColor: colors.bg, borderColor: colors.line }]}
      >
        <Text style={[styles.accordionTitle, { color: colors.ink }]}>
          Meus artefatos privados ({privateArtifacts.length})
        </Text>
        <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
      </TouchableOpacity>
      {showPrivateArtifacts &&
        privateArtifacts.map((art) => (
          <TouchableOpacity
            key={art.id}
            onPress={() => onOpenSpace(art)}
            style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}
          >
            <View style={styles.cardRow}>
              <View style={styles.cardInfo}>
                <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={1}>
                  {art.title}
                </Text>
                <Text style={[styles.cardSub, { color: colors.muted }]}>/s/{art.slug}</Text>
              </View>
              <TouchableOpacity
                onPress={() => openSpaceMenu(art)}
                style={[styles.iconPillBtn, { backgroundColor: colors.surf }]}
                accessibilityLabel="Mais opções"
              >
                <ProtoUiIcon name="more-horiz" size={16} color={colors.ink} />
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        ))}
    </>
  );
};
