import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { tokens } from '../../../theme/tokens';
import type { SpaceMember } from '../services/collaborationsApi';

interface SpacePresenceBannerProps {
  kind: 'booking' | 'poll' | 'trip' | 'goal' | 'custom_artifact';
  members?: SpaceMember[];
  hasUserVoted?: boolean;
  isCompleted?: boolean;
}

function memberInitial(m: SpaceMember, index: number): string {
  const raw = (m.guest_name || m.user_id || '').trim();
  const match = raw.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9]+/g);
  if (match && match.length >= 2) {
    return (match[0][0] + match[1][0]).toUpperCase();
  }
  if (match && match[0]) {
    return match[0].slice(0, 2).toUpperCase();
  }
  return `P${index + 1}`;
}

/**
 * Faixa de presença ao vivo no topo do detalhe de colaboração (.presence do protótipo).
 */
export const SpacePresenceBanner: React.FC<SpacePresenceBannerProps> = ({
  kind,
  members = [],
  hasUserVoted = false,
  isCompleted = false,
}) => {
  const { colors } = useTheme();
  const others = members.filter((m) => m.role !== 'owner').slice(0, 4);

  const title = kind === 'poll' ? 'Quem está na votação' : 'Quem está aqui';
  const totalCount = Math.max(1, members.length || 1 + others.length);
  const subtitle = isCompleted
    ? `${totalCount} participante(s) · encerrada`
    : kind === 'poll'
      ? hasUserVoted
        ? 'Seu voto entrou · acompanhando ao vivo'
        : others.length > 0
          ? `${totalCount} participantes · aguardando votos`
          : 'Compartilhe o link para votar junto'
      : others.length > 0
        ? 'Todos acompanhando ao vivo'
        : 'Os dois Vitos acompanham · ao vivo';

  return (
    <View
      style={[styles.wrap, { borderBottomColor: colors.hairline }]}
      accessibilityRole="text"
      accessibilityLabel={`${title}. ${subtitle}`}
    >
      <View style={styles.stack}>
        <View style={[styles.avatar, { backgroundColor: colors.primary, borderColor: colors.bg }]}>
          <Text style={[styles.avatarText, { color: colors.onPrimary }]}>EU</Text>
          <View style={[styles.dot, { backgroundColor: colors.acc, borderColor: colors.bg }]} />
        </View>
        {others.map((m, idx) => (
          <View
            key={m.id}
            style={[
              styles.avatar,
              {
                backgroundColor: colors.surfaceContainerHighest,
                borderColor: colors.bg,
                marginLeft: -10,
              },
            ]}
          >
            <Text style={[styles.avatarText, { color: colors.ink }]}>
              {memberInitial(m, idx)}
            </Text>
            <View
              style={[
                styles.dot,
                {
                  backgroundColor: idx === 0 || !isCompleted ? colors.acc : colors.fin,
                  borderColor: colors.bg,
                },
              ]}
            />
          </View>
        ))}
      </View>

      <View style={styles.grow}>
        <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.sub, { color: colors.muted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>

      <View
        style={[
          styles.livePill,
          { backgroundColor: isCompleted ? colors.surfaceContainerHigh : colors.greenBg },
        ]}
      >
        <View
          style={[
            styles.livePillDot,
            { backgroundColor: isCompleted ? colors.muted : colors.acc },
          ]}
        />
        <Text
          style={[
            styles.livePillText,
            { color: isCompleted ? colors.muted : colors.acc },
          ]}
        >
          {isCompleted ? 'Concluída' : 'Ao vivo'}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 2,
    marginBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stack: { flexDirection: 'row', alignItems: 'center', paddingLeft: 2 },
  avatar: {
    position: 'relative',
    width: 38,
    height: 38,
    borderRadius: 999,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: tokens.typography.family.bold,
    fontSize: 12,
  },
  dot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 11,
    height: 11,
    borderRadius: 999,
    borderWidth: 2,
  },
  grow: { flex: 1, minWidth: 0 },
  title: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 15,
    lineHeight: 19,
  },
  sub: {
    fontFamily: tokens.typography.family.medium,
    fontSize: 13,
    marginTop: 1,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  livePillDot: { width: 7, height: 7, borderRadius: 999 },
  livePillText: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 12,
  },
});
