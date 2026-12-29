import React, { useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { MD3Shapes, tabularNumbers } from '../../../../theme/tokens';
import { useTheme } from '../../../../context/ThemeContext';
import { Meeting } from '../../../../types';
import { hapticFeedback } from '../../../../theme/motion';
import { copyToClipboard } from '../../../../utils/device/clipboard';

interface MeetingPollHeroCardProps {
  meeting: Meeting;
  isConfirmed: boolean;
  totalParticipants: number;
  link?: string;
}

export const MeetingPollHeroCard: React.FC<MeetingPollHeroCardProps> = ({
  meeting,
  isConfirmed,
  totalParticipants,
  link,
}) => {
  const { colors } = useTheme();
  const [copied, setCopied] = useState(false);

  const handleCopyLink = async () => {
    if (!link) return;
    const ok = await copyToClipboard(link);
    if (ok) {
      hapticFeedback.success();
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <View
      style={[
        styles.heroCard,
        { backgroundColor: colors.surf, borderColor: colors.hairline },
      ]}
    >
      <View style={styles.heroTopRow}>
        <View style={[styles.tagPill, { backgroundColor: colors.surfaceContainerHigh }]}>
          <ProtoUiIcon name="groups" size={14} color={colors.primary} />
          <Text style={[styles.tagText, { color: colors.primary }]}>Reunião em Grupo</Text>
        </View>

        <View
          style={[
            styles.statusBadge,
            {
              backgroundColor: isConfirmed ? colors.greenBg : colors.surfaceContainerHigh,
              borderColor: isConfirmed ? colors.acc : colors.primary,
            },
          ]}
        >
          <View
            style={[
              styles.statusDot,
              { backgroundColor: isConfirmed ? colors.acc : colors.primary },
            ]}
          />
          <Text
            style={[
              styles.statusText,
              { color: isConfirmed ? colors.acc : colors.onSurface },
            ]}
          >
            {isConfirmed ? 'Definitiva' : 'Votação Ao Vivo'}
          </Text>
        </View>
      </View>

      <Text style={[styles.heroTitle, { color: colors.onSurface }]}>
        {meeting.title}
      </Text>

      {meeting.description ? (
        <Text style={[styles.heroDesc, { color: colors.onSurfaceVariant }]}>
          {meeting.description}
        </Text>
      ) : null}

      <View style={styles.metaRow}>
        <View style={[styles.metaChip, { backgroundColor: colors.surfaceContainerHigh }]}>
          <ProtoUiIcon name="schedule" size={14} color={colors.onSurfaceVariant} />
          <Text style={[styles.metaChipText, { color: colors.onSurface }, tabularNumbers]}>
            {meeting.duration_minutes} min de duração
          </Text>
        </View>

        <View style={[styles.metaChip, { backgroundColor: colors.surfaceContainerHigh }]}>
          <ProtoUiIcon name="how-to-vote" size={14} color={colors.primary} />
          <Text style={[styles.metaChipText, { color: colors.onSurface }, tabularNumbers]}>
            {totalParticipants} {totalParticipants === 1 ? 'voto recebido' : 'votos recebidos'}
          </Text>
        </View>
      </View>

      {link ? (
        <View style={[styles.linkBox, { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.outlineVariant }]}>
          <View style={styles.linkTextCol}>
            <Text style={[styles.linkLabel, { color: colors.textSecondary }]}>LINK PÚBLICO DE VOTAÇÃO</Text>
            <Text style={[styles.linkValue, { color: colors.onSurface }]} numberOfLines={1}>
              {link}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.copyBtn, { backgroundColor: copied ? colors.acc : colors.primary }]}
            onPress={handleCopyLink}
            activeOpacity={0.8}
          >
            <ProtoUiIcon name={copied ? 'check' : 'content-copy'} size={15} color={colors.onPrimary} />
            <Text style={[styles.copyBtnText, { color: colors.onPrimary }]}>
              {copied ? 'Copiado!' : 'Copiar'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  heroCard: {
    padding: 18,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: MD3Shapes.large,
  },
  tagText: {
    fontFamily: 'Inter_700Bold', fontSize: 12,
    fontWeight: '700',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: MD3Shapes.large,
    borderWidth: 1,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    fontFamily: 'Inter_700Bold', fontSize: 12,
    fontWeight: '700',
  },
  heroTitle: {
    fontFamily: 'Inter_800ExtraBold', fontSize: 20,
    fontWeight: '800',
    lineHeight: 26,
  },
  heroDesc: {
    fontFamily: 'Inter_400Regular', fontSize: 14,
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: MD3Shapes.large,
  },
  metaChipText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 12,
    fontWeight: '600',
  },
  linkBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: MD3Shapes.large,
    borderWidth: 1,
    gap: 10,
    marginTop: 4,
  },
  linkTextCol: {
    flex: 1,
    gap: 2,
  },
  linkLabel: {
    fontFamily: 'Inter_700Bold', fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  linkValue: {
    fontFamily: 'Inter_500Medium', fontSize: 12,
    fontWeight: '500',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: MD3Shapes.large,
  },
  copyBtnText: {
    fontFamily: 'Inter_700Bold', fontSize: 12,
    fontWeight: '700',
  },
});
