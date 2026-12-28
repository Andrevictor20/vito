import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback } from '../../theme/motion';
import type { PlansItem } from '../../services/plansApi';
import { withHexAlpha } from '../finance/utils/financeHelpers';
import { formatDayBadge, formatHourRange, getPlanItemVisual } from './plansHelpers';
import { plansStyles as styles } from './PlansTab.styles';

interface StaleTaskCardProps {
  task: PlansItem;
  onAction: (task: PlansItem, action: 'complete' | 'reschedule' | 'archive') => void;
}

export const StaleTaskCard: React.FC<StaleTaskCardProps> = ({ task, onAction }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.staleCard, { backgroundColor: colors.bg, borderBottomColor: colors.line }]}>
      <View style={styles.staleHeader}>
        <View style={[styles.statusDot, { backgroundColor: colors.orange }]} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.staleTitle, { color: colors.ink }]}>Pendência antiga</Text>
          <Text style={[styles.staleSub, { color: colors.muted }]}>
            {task.title} (há {task.age_days} dias)
          </Text>
        </View>
      </View>
      <View style={styles.staleActions}>
        <TouchableOpacity
          style={[styles.actionPill, { borderColor: colors.line, backgroundColor: colors.surf }]}
          onPress={() => onAction(task, 'complete')}
        >
          <Text style={[styles.actionPillText, { color: colors.ink }]}>Concluir</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionPill, { borderColor: colors.line, backgroundColor: colors.surf }]}
          onPress={() => onAction(task, 'reschedule')}
        >
          <Text style={[styles.actionPillText, { color: colors.ink }]}>Remarcar</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionPill, { borderColor: colors.line, backgroundColor: colors.bg }]}
          onPress={() => onAction(task, 'archive')}
        >
          <Text style={[styles.actionPillText, { color: colors.muted }]}>Arquivar</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

interface TodayItemCardProps {
  item: PlansItem;
  onSelect: (item: PlansItem) => void;
  onComplete: (item: PlansItem) => void;
}

export const TodayItemCard: React.FC<TodayItemCardProps> = ({ item: it, onSelect, onComplete }) => {
  const { colors, isDark } = useTheme();
  const vis = getPlanItemVisual(it, colors);
  const tagBg = withHexAlpha(vis.accent, isDark ? 0.2 : 0.12);

  if (it.kind === 'holiday') {
    return (
      <View style={[styles.holidayBar, { backgroundColor: colors.bg, borderBottomColor: colors.line }]}>
        <ProtoUiIcon name="event" size={16} color={colors.muted} />
        <Text style={[styles.holidayText, { color: colors.ink, flex: 1 }]}>{it.title}</Text>
        <View style={[styles.tagPill, { backgroundColor: tagBg }]}>
          <View style={[styles.statusDot, { backgroundColor: vis.accent }]} />
          <Text style={[styles.tagPillText, { color: vis.accent }]}>{vis.tag}</Text>
        </View>
      </View>
    );
  }

  if (it.kind === 'event') {
    return (
      <TouchableOpacity
        style={[styles.eventRow, { backgroundColor: colors.bg, borderBottomColor: colors.line }]}
        activeOpacity={0.75}
        onPress={() => onSelect(it)}
      >
        <Text style={[styles.eventTime, { color: colors.muted }]}>
          {formatHourRange(it.start_at, it.end_at)}
        </Text>
        <View style={styles.eventCard}>
          <View style={styles.titleTagRow}>
            <Text style={[styles.itemTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
              {it.title}
            </Text>
            <View style={[styles.tagPill, { backgroundColor: tagBg }]}>
              <View style={[styles.statusDot, { backgroundColor: vis.accent }]} />
              <Text style={[styles.tagPillText, { color: vis.accent }]}>{vis.tag}</Text>
            </View>
          </View>
          {!!it.subtitle && (
            <Text style={[styles.itemSub, { color: colors.muted }]} numberOfLines={1}>
              {it.subtitle}
            </Text>
          )}
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={() => onSelect(it)}
      style={[styles.taskCard, { backgroundColor: colors.bg, borderBottomColor: colors.line }]}
    >
      <TouchableOpacity hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} onPress={() => onComplete(it)}>
        <ProtoUiIcon name="radio-button-unchecked" size={20} color={colors.muted} />
      </TouchableOpacity>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.itemTitle, { color: colors.ink }]} numberOfLines={1}>
          {it.title}
        </Text>
        {!!it.subtitle && (
          <Text style={[styles.itemSub, { color: colors.muted }]} numberOfLines={1}>
            {it.subtitle}
          </Text>
        )}
      </View>
      <View style={[styles.tagPill, { backgroundColor: tagBg }]}>
        <View style={[styles.statusDot, { backgroundColor: vis.accent }]} />
        <Text style={[styles.tagPillText, { color: vis.accent }]}>{vis.tag}</Text>
      </View>
    </TouchableOpacity>
  );
};

interface UpNextItemCardProps {
  item: PlansItem;
  onSelect: (item: PlansItem) => void;
}

export const UpNextItemCard: React.FC<UpNextItemCardProps> = ({ item: it, onSelect }) => {
  const { colors, isDark } = useTheme();
  const badge = formatDayBadge(it.start_at || it.due_date);
  const vis = getPlanItemVisual(it, colors);
  const tagBg = withHexAlpha(vis.accent, isDark ? 0.2 : 0.12);
  const monLabel = badge.mon ? badge.mon.charAt(0) + badge.mon.slice(1).toLowerCase() : '';

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={() => onSelect(it)}
      style={[styles.nextCard, { backgroundColor: colors.bg, borderBottomColor: colors.line }]}
    >
      <View style={[styles.dayBadge, { backgroundColor: colors.surf }]}>
        <Text style={[styles.badgeDay, { color: colors.ink }]}>{badge.day}</Text>
        <Text style={[styles.badgeMon, { color: colors.muted }]}>{monLabel}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.titleTagRow}>
          <Text style={[styles.itemTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
            {it.title}
          </Text>
          <View style={[styles.tagPill, { backgroundColor: tagBg }]}>
            <View style={[styles.statusDot, { backgroundColor: vis.accent }]} />
            <Text style={[styles.tagPillText, { color: vis.accent }]}>{vis.tag}</Text>
          </View>
        </View>
        {!!it.subtitle && (
          <Text style={[styles.itemSub, { color: colors.muted }]} numberOfLines={1}>
            {it.subtitle}
          </Text>
        )}
      </View>
      <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
    </TouchableOpacity>
  );
};

interface BacklogAccordionProps {
  items: PlansItem[];
  open: boolean;
  onToggleOpen: () => void;
  onSelect: (item: PlansItem) => void;
  onToggleDone: (item: PlansItem) => void;
}

export const BacklogAccordion: React.FC<BacklogAccordionProps> = ({
  items,
  open,
  onToggleOpen,
  onSelect,
  onToggleDone,
}) => {
  const { colors } = useTheme();
  return (
    <>
      <TouchableOpacity
        style={[styles.accordionHeader, { borderTopColor: colors.line }]}
        onPress={() => {
          hapticFeedback.selection();
          onToggleOpen();
        }}
      >
        <Text style={[styles.accordionTitle, { color: colors.ink }]}>
          Sem data e concluídas ({items.length})
        </Text>
        <ProtoUiIcon name={open ? 'expand-less' : 'expand-more'} size={20} color={colors.muted} />
      </TouchableOpacity>
      {open && (
        <View style={{ backgroundColor: colors.bg }}>
          {items.map((it) => {
            const isDone = it.status === 'completed' || it.status === 'done';
            return (
              <TouchableOpacity
                key={it.id}
                onPress={() => onSelect(it)}
                style={[styles.backlogRow, { borderBottomColor: colors.line }]}
              >
                <TouchableOpacity hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} onPress={() => onToggleDone(it)}>
                  <ProtoUiIcon
                    name={isDone ? 'check-circle' : 'radio-button-unchecked'}
                    size={19}
                    color={isDone ? colors.acc : colors.muted}
                  />
                </TouchableOpacity>
                <Text
                  style={[
                    styles.backlogText,
                    {
                      color: colors.ink,
                      fontWeight: isDone ? '400' : '500',
                      textDecorationLine: isDone ? 'line-through' : 'none',
                      opacity: isDone ? 0.65 : 1,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {it.title}
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '500', color: isDone ? colors.acc : colors.muted }}>
                  {isDone ? 'Reabrir' : 'Editar'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </>
  );
};
