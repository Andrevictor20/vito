import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { getSoftShadow } from '../../../theme/surfaces';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import type { Bot } from '../types/routines';
import { formatRoutineCategoryPt, formatTimeAgoPt } from '../utils/routineHelpers';
import { resolveHonestStatusBadge } from '../utils/routinesOnda1Helpers';
import { RoutineIconBadge } from './RoutineIconBadge';
import { RoutineMiniVisual } from './results/RoutineMiniVisual';

export interface MonitorRoutineCardProps {
  bot: Bot;
  onPress: (bot: Bot) => void;
}

export const MonitorRoutineCard: React.FC<MonitorRoutineCardProps> = React.memo(({
  bot,
  onPress,
}) => {
  const { colors, isDark } = useTheme();
  const badge = resolveHonestStatusBadge(bot);
  const badgeColor =
    badge.tone === 'error'
      ? colors.red
      : badge.tone === 'warn'
        ? colors.orange
        : badge.tone === 'ok'
          ? colors.accents.emerald
          : colors.muted;

  const price = bot.last_structured?.price;
  const lastRun = bot.last_run_at ? formatTimeAgoPt(bot.last_run_at).toLowerCase() : null;
  const footerText = lastRun ? `Último check ${lastRun}` : 'Aguardando 1º check';

  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={() => onPress(bot)}
      style={[
        styles.card,
        getSoftShadow(isDark, 'card'),
        {
          backgroundColor: colors.surfaceContainerLow,
          borderColor: colors.line,
          opacity: bot.status === 'paused' ? 0.72 : 1,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`Monitoramento ${bot.title}`}
    >
      <View style={styles.topRow}>
        <RoutineIconBadge
          size={30}
          icon={bot.icon}
          color={bot.color}
          category={bot.category}
        />
        <View style={styles.infoCol}>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
            {bot.title}
          </Text>
          <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
            {formatRoutineCategoryPt(bot.category)} · {bot.trigger_label || 'Monitorando'}
          </Text>
        </View>
        <View
          style={[
            styles.badge,
            { backgroundColor: withHexAlpha(badgeColor, 0.14) },
          ]}
        >
          <Text style={[styles.badgeText, { color: badgeColor }]} numberOfLines={1}>
            {badge.label}
          </Text>
        </View>
      </View>

      <RoutineMiniVisual bot={bot} />

      <View style={styles.footer}>
        <Text style={[styles.footerText, { color: colors.muted }]} numberOfLines={1}>
          {footerText}
          {typeof price?.delta_percent === 'number'
            ? ` · ${price.delta_percent > 0 ? '+' : ''}${price.delta_percent}%`
            : ''}
        </Text>
        <ProtoUiIcon name="chevron-right" size={16} color={colors.muted} />
      </View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  card: {
    padding: 16,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15.5,
    lineHeight: 21,
    fontWeight: '600',
  },
  meta: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 18,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    maxWidth: 140,
  },
  badgeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11.5,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
    fontVariant: ['tabular-nums'],
  },
});
