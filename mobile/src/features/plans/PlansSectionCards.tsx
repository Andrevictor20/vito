import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { VitoGlassSurface } from '../../components/glass';
import { useTheme } from '../../context/ThemeContext';
import { v5Radii } from '../../theme/tokens';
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
    <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.staleCard}>
      <View style={styles.staleHeader}>
        <ProtoUiIcon name="schedule" size={18} color={colors.orange} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.staleTitle, { color: colors.ink }]}>Pendência antiga</Text>
          <Text style={[styles.staleSub, { color: colors.muted }]}>
            {task.title} (há {task.age_days} dias)
          </Text>
        </View>
      </View>
      <View style={styles.staleActions}>
        <TouchableOpacity
          style={[styles.actionPill, { borderColor: colors.line, backgroundColor: colors.btn }]}
          onPress={() => onAction(task, 'complete')}
        >
          <Text style={[styles.actionPillText, { color: colors.ink }]}>Concluir</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionPill, { borderColor: colors.line, backgroundColor: colors.btn }]}
          onPress={() => onAction(task, 'reschedule')}
        >
          <Text style={[styles.actionPillText, { color: colors.ink }]}>Remarcar</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionPill, { borderColor: colors.line, backgroundColor: colors.btn }]}
          onPress={() => onAction(task, 'archive')}
        >
          <Text style={[styles.actionPillText, { color: colors.muted }]}>Arquivar</Text>
        </TouchableOpacity>
      </View>
    </VitoGlassSurface>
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
  const tintBg = withHexAlpha(vis.accent, isDark ? 0.14 : 0.08);
  const tagBg = withHexAlpha(vis.accent, isDark ? 0.24 : 0.14);

  if (it.kind === 'holiday') {
    return (
      <View
        style={[
          styles.holidayBar,
          { backgroundColor: tintBg, borderColor: withHexAlpha(vis.accent, 0.35), borderLeftWidth: 3.5, borderLeftColor: vis.accent },
        ]}
      >
        <ProtoUiIcon name="event" size={16} color={vis.accent} />
        <Text style={[styles.holidayText, { color: colors.ink, flex: 1 }]}>{it.title}</Text>
        <View style={[styles.tagPill, { backgroundColor: tagBg }]}>
          <Text style={[styles.tagPillText, { color: vis.accent }]}>{vis.tag}</Text>
        </View>
      </View>
    );
  }

  if (it.kind === 'event') {
    return (
      <TouchableOpacity style={styles.eventRow} activeOpacity={0.78} onPress={() => onSelect(it)}>
        <Text style={[styles.eventTime, { color: colors.muted }]}>
          {formatHourRange(it.start_at, it.end_at)}
        </Text>
        <View
          style={[
            styles.eventCard,
            {
              backgroundColor: tintBg,
              borderColor: withHexAlpha(vis.accent, 0.28),
              borderWidth: StyleSheet.hairlineWidth,
              borderLeftWidth: 3.5,
              borderLeftColor: vis.accent,
              borderRadius: v5Radii.card,
            },
          ]}
        >
          <View style={styles.titleTagRow}>
            <Text style={[styles.itemTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
              {it.title}
            </Text>
            <View style={[styles.tagPill, { backgroundColor: tagBg }]}>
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
    <TouchableOpacity activeOpacity={0.78} onPress={() => onSelect(it)}>
      <View
        style={[
          styles.taskCard,
          {
            backgroundColor: colors.surf,
            borderColor: withHexAlpha(vis.accent, 0.3),
            borderWidth: StyleSheet.hairlineWidth,
            borderLeftWidth: 3.5,
            borderLeftColor: vis.accent,
            borderRadius: v5Radii.card,
          },
        ]}
      >
        <TouchableOpacity hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} onPress={() => onComplete(it)}>
          <ProtoUiIcon name="radio-button-unchecked" size={20} color={vis.accent} />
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
          <Text style={[styles.tagPillText, { color: vis.accent }]}>{vis.tag}</Text>
        </View>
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
  const tagBg = withHexAlpha(vis.accent, isDark ? 0.24 : 0.14);

  return (
    <TouchableOpacity
      activeOpacity={0.78}
      onPress={() => onSelect(it)}
      style={[
        styles.nextCard,
        {
          backgroundColor: colors.surf,
          borderColor: withHexAlpha(vis.accent, 0.26),
          borderWidth: StyleSheet.hairlineWidth,
          borderLeftWidth: 3.5,
          borderLeftColor: vis.accent,
          borderRadius: v5Radii.card,
        },
      ]}
    >
      <View style={[styles.dayBadge, { backgroundColor: tagBg }]}>
        <Text style={[styles.badgeDay, { color: vis.accent }]}>{badge.day}</Text>
        <Text style={[styles.badgeMon, { color: vis.accent }]}>{badge.mon}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.titleTagRow}>
          <Text style={[styles.itemTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
            {it.title}
          </Text>
          <View style={[styles.tagPill, { backgroundColor: tagBg }]}>
            <Text style={[styles.tagPillText, { color: vis.accent }]}>{vis.tag}</Text>
          </View>
        </View>
        {!!it.subtitle && (
          <Text style={[styles.itemSub, { color: colors.muted }]} numberOfLines={1}>
            {it.subtitle}
          </Text>
        )}
      </View>
      <ProtoUiIcon name="chevron-right" size={20} color={colors.muted} />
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
        <ProtoUiIcon name={open ? 'expand-less' : 'expand-more'} size={20} color={colors.ink} />
      </TouchableOpacity>
      {open && (
        <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={{ paddingHorizontal: 12, paddingVertical: 4 }}>
          {items.map((it, idx) => {
            const isDone = it.status === 'completed' || it.status === 'done';
            return (
              <TouchableOpacity
                key={it.id}
                onPress={() => onSelect(it)}
                style={[
                  styles.backlogRow,
                  idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
                  { borderBottomWidth: 0, paddingVertical: 10 },
                ]}
              >
                <TouchableOpacity hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} onPress={() => onToggleDone(it)}>
                  <ProtoUiIcon name={isDone ? 'check-circle' : 'radio-button-unchecked'} size={19} color={colors.acc} />
                </TouchableOpacity>
                <Text
                  style={[
                    styles.backlogText,
                    {
                      color: colors.ink,
                      fontWeight: isDone ? '500' : '600',
                      textDecorationLine: isDone ? 'line-through' : 'none',
                      opacity: isDone ? 0.72 : 1,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {it.title}
                </Text>
                <Text style={{ fontSize: 11, fontWeight: '600', color: isDone ? colors.acc : colors.muted }}>
                  {isDone ? 'Reabrir' : 'Editar'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </VitoGlassSurface>
      )}
    </>
  );
};
