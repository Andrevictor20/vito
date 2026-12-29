import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon, type ProtoUiIconName } from '../../icons/ProtoUiIcons';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback } from '../../theme/motion';
import type { Negotiation, Space } from '../collaborations/services/collaborationsApi';
import { resolveSpaceTitle } from '../collaborations/services/collaborationsTypes';
import { plansStyles as styles } from './PlansTab.styles';

interface SharedPlansSectionProps {
  spaces: Space[];
  negotiations: Negotiation[];
  onOpenCollaborations: (initialSpaceId?: string, openCreate?: boolean) => void;
}

interface ParsedSpaceInfo {
  sub: string;
  tag: string;
  icon: ProtoUiIconName;
  color: string;
  bg: string;
}

function describeSpace(
  sp: Space,
  colors: ReturnType<typeof useTheme>['colors']
): ParsedSpaceInfo {
  let parsed: { votes?: Record<string, string[]>; items?: unknown[]; status?: string; winner?: string } = {};
  try {
    parsed = JSON.parse(sp.state_json || '{}');
  } catch {
    parsed = {};
  }
  const members = sp.members?.length ?? 1;

  if (sp.kind === 'poll') {
    const totalVotes = Object.values(parsed.votes ?? {}).reduce((sum, arr) => sum + (arr?.length ?? 0), 0);
    return {
      sub: parsed.winner ? `Confirmado: ${parsed.winner}` : `${members} participante(s) · ${totalVotes} voto(s)`,
      tag: 'Votação',
      icon: 'how-to-vote',
      color: colors.purple,
      bg: colors.purpleBg,
    };
  }
  if (sp.kind === 'trip') {
    const count = parsed.items?.length ?? 0;
    return {
      sub: `${count} ${count === 1 ? 'item' : 'itens'} · ${members} pessoa(s)`,
      tag: 'Viagem',
      icon: 'flight',
      color: colors.blue,
      bg: colors.blueBg,
    };
  }
  if (sp.kind === 'goal') {
    const count = parsed.items?.length ?? 0;
    return {
      sub: `${count} ${count === 1 ? 'etapa' : 'etapas'} · ${members} pessoa(s)`,
      tag: 'Meta',
      icon: 'flag',
      color: colors.acc,
      bg: colors.greenBg,
    };
  }
  return {
    sub: `${members} participante(s)`,
    tag: 'Compartilhado',
    icon: 'groups',
    color: colors.teal,
    bg: colors.tealBg,
  };
}

export const SharedPlansSection: React.FC<SharedPlansSectionProps> = ({
  spaces,
  negotiations,
  onOpenCollaborations,
}) => {
  const { colors } = useTheme();
  const visibleSpaces = spaces.filter((s) => s.kind !== 'custom_artifact').slice(0, 3);
  const activeNegs = negotiations.filter((n) => n.status !== 'declined' && n.status !== 'expired').slice(0, 2);
  const totalCount = visibleSpaces.length + activeNegs.length;

  return (
    <View>
      <View style={styles.sharedHeaderRow}>
        <Text style={[styles.sectionTitle, { color: colors.ink, marginTop: 0, marginBottom: 0 }]}>
          Planos compartilhados
        </Text>
        <TouchableOpacity
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          onPress={() => {
            hapticFeedback.selection();
            onOpenCollaborations();
          }}
          accessibilityRole="button"
          accessibilityLabel="Ver colaborações"
        >
          <Text style={[styles.selectLink, { color: colors.acc }]}>Ver colaborações</Text>
        </TouchableOpacity>
      </View>

      {totalCount === 0 ? (
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => {
            hapticFeedback.selection();
            onOpenCollaborations(undefined, true);
          }}
          style={styles.sharedCard}
          accessibilityRole="button"
          accessibilityLabel="Criar plano compartilhado"
        >
          <View style={[styles.sharedTile, { backgroundColor: colors.blueBg }]}>
            <ProtoUiIcon name="groups" size={20} color={colors.blue} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.sharedTitle, { color: colors.ink }]}>Criar plano compartilhado</Text>
            <Text style={[styles.sharedSub, { color: colors.muted }]}>
              Organize viagens, listas e votações com amigos
            </Text>
          </View>
          <View style={styles.tagPill}>
            <View style={[styles.statusDot, { backgroundColor: colors.blue }]} />
            <Text style={[styles.tagPillText, { color: colors.blue }]}>Novo</Text>
          </View>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </TouchableOpacity>
      ) : (
        <View>
          {visibleSpaces.map((sp, idx) => {
            const info = describeSpace(sp, colors);
            const hasBottomDivider = idx < visibleSpaces.length - 1 || activeNegs.length > 0;
            return (
              <TouchableOpacity
                key={sp.id}
                activeOpacity={0.75}
                onPress={() => {
                  hapticFeedback.selection();
                  onOpenCollaborations(sp.id);
                }}
                style={[
                  styles.sharedCard,
                  hasBottomDivider && [styles.rowDivider, { borderBottomColor: colors.hairline }],
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Abrir plano compartilhado ${resolveSpaceTitle(sp)}`}
              >
                <View style={[styles.sharedTile, { backgroundColor: info.bg }]}>
                  <ProtoUiIcon name={info.icon} size={20} color={info.color} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.sharedTitle, { color: colors.ink }]} numberOfLines={1}>
                    {resolveSpaceTitle(sp)}
                  </Text>
                  <Text style={[styles.sharedSub, { color: colors.muted }]} numberOfLines={1}>
                    {info.sub}
                  </Text>
                </View>
                <View style={styles.tagPill}>
                  <View style={[styles.statusDot, { backgroundColor: info.color }]} />
                  <Text style={[styles.tagPillText, { color: info.color }]}>{info.tag}</Text>
                </View>
                <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
              </TouchableOpacity>
            );
          })}

          {activeNegs.map((neg, idx) => {
            const confirmed = neg.status === 'confirmed';
            const pillColor = confirmed ? colors.acc : colors.orange;
            const pillLabel = confirmed ? 'Confirmado' : 'Pendente';
            const hasBottomDivider = idx < activeNegs.length - 1;
            return (
              <TouchableOpacity
                key={neg.id}
                activeOpacity={0.75}
                onPress={() => {
                  hapticFeedback.selection();
                  onOpenCollaborations();
                }}
                style={[
                  styles.sharedCard,
                  hasBottomDivider && [styles.rowDivider, { borderBottomColor: colors.hairline }],
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Abrir combinação ${neg.topic}`}
              >
                <View style={[styles.sharedTile, { backgroundColor: confirmed ? colors.greenBg : colors.orangeBg }]}>
                  <ProtoUiIcon name="calendar-today" size={19} color={pillColor} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.sharedTitle, { color: colors.ink }]} numberOfLines={1}>
                    {neg.topic}
                  </Text>
                  <Text style={[styles.sharedSub, { color: colors.muted }]} numberOfLines={1}>
                    {confirmed ? 'Confirmado na agenda' : `${neg.duration_min} min · aguardando horários`}
                  </Text>
                </View>
                <View style={styles.tagPill}>
                  <View style={[styles.statusDot, { backgroundColor: pillColor }]} />
                  <Text style={[styles.tagPillText, { color: pillColor }]}>{pillLabel}</Text>
                </View>
                <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
};
