import React, { useState } from 'react';
import { Share, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import type { Negotiation, Space } from '../services/collaborationsApi';
import { resolveSpaceTitle } from '../services/collaborationsTypes';
import { styles } from './CollaborationsModal.styles';

interface ActiveCollaborationsTabProps {
  negotiations: Negotiation[];
  activeSpaces: Space[];
  onOpenNegotiation: (neg: Negotiation) => void;
  onApproveNeg: (id: string) => void;
  onDeclineNeg: (id: string) => void;
  onOpenNegMenu: (neg: Negotiation) => void;
  onOpenCreate: () => void;
  onOpenStartNeg: () => void;
  onOpenSpace: (space: Space) => void;
  onShareSpace: (space: Space) => void;
  onOpenSpaceMenu: (space: Space) => void;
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
  const initials = members
    .slice(0, 3)
    .map((m) => {
      const raw = (m.guest_name || m.user_id || '').trim();
      const match = raw.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/);
      return match ? match[0].toUpperCase() : '';
    })
    .filter(Boolean);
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

function getAvatarColor(ch: string, palette: string[]): string {
  const code = ch.charCodeAt(0) || 0;
  return palette[code % palette.length];
}

export const ActiveCollaborationsTab: React.FC<ActiveCollaborationsTabProps> = ({
  negotiations,
  activeSpaces,
  onOpenNegotiation,
  onApproveNeg,
  onDeclineNeg,
  onOpenNegMenu,
  onOpenCreate,
  onOpenStartNeg,
  onOpenSpace,
  onShareSpace,
  onOpenSpaceMenu,
}) => {
  const { colors } = useTheme();
  const avatarPalette = [colors.blue, colors.purple, colors.acc, colors.orange, colors.ink];
  const [showCompleted, setShowCompleted] = useState(false);

  const ongoing = activeSpaces.filter((s) => !parseSpaceMeta(s).completed);
  const completed = activeSpaces.filter((s) => parseSpaceMeta(s).completed);

  return (
    <>
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Negociações Vito ⇄ Vito</Text>
        <TouchableOpacity onPress={onOpenStartNeg} style={styles.sectionActionGhost}>
          <Text style={[styles.sectionActionText, { color: colors.ink }]}>+ Marcar</Text>
        </TouchableOpacity>
      </View>

      {negotiations.length === 0 ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onOpenStartNeg}
          style={styles.emptyCard}
        >
          <View style={styles.iconTile}>
            <ProtoUiIcon name="calendar-today" size={20} color={colors.muted} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>Nenhum encontro pendente</Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>
            Toque aqui para negociar um horário entre Vitos com suas conexões.
          </Text>
        </TouchableOpacity>
      ) : (
        negotiations.map((neg, index) => {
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
            <TouchableOpacity
              key={neg.id}
              activeOpacity={0.82}
              onPress={() => onOpenNegotiation(neg)}
              style={[
                styles.flatRow,
                index > 0 && [styles.stackDivider, { borderTopColor: colors.hairline }],
              ]}
            >
              <View style={styles.cardRow}>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={2}>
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
                    <Text
                      style={[
                        styles.statusInlineText,
                        { color: isConf || isWait ? colors.acc : colors.muted },
                      ]}
                    >
                      {statusLabel}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() =>
                    void Share.share({
                      message: `Negociação Vito ⇄ Vito: ${neg.topic}${slotLabel ? ` · ${slotLabel}` : ''}`,
                    })
                  }
                  style={styles.iconActionFlat}
                  accessibilityLabel={`Compartilhar ${neg.topic}`}
                >
                  <ProtoUiIcon name="share" size={18} color={colors.ink} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => onOpenNegMenu(neg)}
                  style={styles.iconActionFlat}
                  accessibilityLabel={`Mais ações de ${neg.topic}`}
                >
                  <ProtoUiIcon name="more-horiz" size={18} color={colors.ink} />
                </TouchableOpacity>
              </View>
              {isWait && (
                <View style={styles.rowBtns}>
                  <TouchableOpacity
                    onPress={() => onApproveNeg(neg.id)}
                    style={[styles.btnPrimary, { backgroundColor: colors.primary }]}
                  >
                    <Text style={[styles.btnPrimaryText, { color: colors.onPrimary }]}>Confirmar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => onDeclineNeg(neg.id)}
                    style={[styles.btnGhost, { backgroundColor: colors.surfaceContainer }]}
                  >
                    <Text style={[styles.btnGhostText, { color: colors.ink }]}>Recusar</Text>
                  </TouchableOpacity>
                </View>
              )}
            </TouchableOpacity>
          );
        })
      )}

      <View style={[styles.sectionHeader, { marginTop: 22 }]}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Em andamento</Text>
        <TouchableOpacity
          onPress={onOpenCreate}
          style={[styles.sectionActionPill, { backgroundColor: colors.primary }]}
        >
          <ProtoUiIcon name="add" size={15} color={colors.onPrimary} />
          <Text style={[styles.sectionActionText, { color: colors.onPrimary }]}>Nova</Text>
        </TouchableOpacity>
      </View>

      {ongoing.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.iconTile}>
            <ProtoUiIcon name="groups" size={20} color={colors.muted} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>Nenhuma colaboração ativa</Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>
            Crie uma votação, roteiro de viagem ou meta em grupo acima.
          </Text>
        </View>
      ) : (
        ongoing.map((sp, index) => {
          const meta = parseSpaceMeta(sp);
          return (
            <TouchableOpacity
              key={sp.id}
              activeOpacity={0.82}
              onPress={() => onOpenSpace(sp)}
              style={[
                styles.flatRow,
                index > 0 && [styles.stackDivider, { borderTopColor: colors.hairline }],
              ]}
            >
              <View style={styles.cardRow}>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={2}>
                    {resolveSpaceTitle(sp)} · {kindLabel(sp.kind)}
                  </Text>
                  <View style={styles.avatarMetaRow}>
                    <View style={styles.avatarStack}>
                      {meta.initials.map((ch, idx) => (
                        <View
                          key={`${sp.id}-av-${idx}`}
                          style={[styles.miniAvatarWrap, { marginLeft: idx === 0 ? 0 : -8 }]}
                        >
                          <View
                            style={[
                              styles.miniAvatar,
                              {
                                backgroundColor: getAvatarColor(ch, avatarPalette),
                                borderColor: colors.bg,
                              },
                            ]}
                          >
                            <Text style={[styles.miniAvatarText, { color: colors.bg }]}>{ch}</Text>
                          </View>
                          {idx === 0 && (
                            <View
                              style={[
                                styles.onlineDotSm,
                                { backgroundColor: colors.acc, borderColor: colors.bg },
                              ]}
                            />
                          )}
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
                  style={styles.iconActionFlat}
                  accessibilityLabel={`Compartilhar ${resolveSpaceTitle(sp)}`}
                >
                  <ProtoUiIcon name="share" size={18} color={colors.ink} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => onOpenSpaceMenu(sp)}
                  style={styles.iconActionFlat}
                  accessibilityLabel={`Mais ações de ${resolveSpaceTitle(sp)}`}
                >
                  <ProtoUiIcon name="more-horiz" size={18} color={colors.ink} />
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
            style={[styles.accordionHeader, { borderTopColor: colors.hairline }]}
          >
            <Text style={[styles.accordionTitle, { color: colors.muted }]}>
              Concluídas ({completed.length})
            </Text>
            <ProtoUiIcon name={showCompleted ? 'expand-less' : 'chevron-right'} size={18} color={colors.muted} />
          </TouchableOpacity>
          {showCompleted &&
            completed.map((sp, index) => (
              <TouchableOpacity
                key={sp.id}
                onPress={() => onOpenSpace(sp)}
                style={[
                  styles.flatRow,
                  index > 0 && [styles.stackDivider, { borderTopColor: colors.hairline }],
                ]}
              >
                <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={1}>
                  {resolveSpaceTitle(sp)}
                </Text>
                <Text style={[styles.cardSub, { color: colors.muted }]}>
                  {parseSpaceMeta(sp).subtitle}
                </Text>
              </TouchableOpacity>
            ))}
        </>
      )}
    </>
  );
};
