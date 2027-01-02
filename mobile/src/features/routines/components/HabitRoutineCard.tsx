import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { getSoftShadow } from '../../../theme/surfaces';
import { hapticFeedback } from '../../../theme/motion';
import { tabularNumbers } from '../../../theme/tokens';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import type { Bot } from '../types/routines';
import { getHabitProgress } from '../utils/routinesOnda1Helpers';
import { RoutineIconBadge } from './RoutineIconBadge';

export interface HabitRoutineCardProps {
  bot: Bot;
  onPress: (bot: Bot) => void;
  onHabitTick: (botId: string, action?: 'increment' | 'complete' | 'reset', delta?: number) => void;
}

export const HabitRoutineCard: React.FC<HabitRoutineCardProps> = React.memo(({
  bot,
  onPress,
  onHabitTick,
}) => {
  const { colors, isDark } = useTheme();
  const { done, target, unit } = getHabitProgress(bot);
  const ratio = Math.max(0, Math.min(1, done / target));
  const isDone = done >= target;
  const streak = Math.max(0, bot.streak_count ?? 0);
  const badgeColor = isDone ? colors.accents.emerald : colors.acc;

  return (
    <View
      style={[
        styles.card,
        getSoftShadow(isDark, 'card'),
        { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line },
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => onPress(bot)}
        style={styles.pressArea}
        accessibilityRole="button"
        accessibilityLabel={`Hábito ${bot.title}`}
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
            <Text style={[styles.meta, tabularNumbers, { color: colors.muted }]} numberOfLines={1}>
              {done} de {target} {unit}
              {streak > 0 ? ` · ${streak}d seguido` : ''}
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: withHexAlpha(badgeColor, 0.14) }]}>
            <Text style={[styles.badgeText, { color: badgeColor }]} numberOfLines={1}>
              {isDone ? 'Feito ✓' : `${done}/${target} ${unit}`}
            </Text>
          </View>
        </View>

        <View style={[styles.track, { backgroundColor: colors.surfaceContainerHighest }]}>
          <View
            style={[
              styles.fill,
              {
                width: `${Math.round(ratio * 100)}%`,
                backgroundColor: isDone ? colors.accents.emerald : colors.acc,
              },
            ]}
          />
        </View>
      </TouchableOpacity>

      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={[styles.tickBtn, { backgroundColor: colors.surfaceContainer }]}
          onPress={() => {
            void hapticFeedback.selection();
            onHabitTick(bot.id, 'increment', 1);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Somar 1 em ${bot.title}`}
        >
          <Text style={[styles.tickBtnText, { color: colors.ink }]}>+1</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.doneBtn,
            { backgroundColor: isDone ? colors.accents.emerald : colors.ink },
          ]}
          onPress={() => {
            void hapticFeedback.selection();
            onHabitTick(bot.id, isDone ? 'reset' : 'complete', 1);
          }}
          accessibilityRole="button"
          accessibilityLabel={isDone ? `Desfazer ${bot.title}` : `Marcar ${bot.title} como feito`}
        >
          <Text style={[styles.doneBtnText, { color: colors.bg }]}>
            {isDone ? 'Feito ✓' : 'Feito'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    padding: 16,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  pressArea: {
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
    maxWidth: 120,
  },
  badgeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11.5,
    fontWeight: '600',
  },
  track: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tickBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  tickBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
    fontWeight: '600',
  },
  doneBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  doneBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
    fontWeight: '600',
  },
});
