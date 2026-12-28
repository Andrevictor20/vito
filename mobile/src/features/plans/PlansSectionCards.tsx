import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { VitoSwipeRow } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback } from '../../theme/motion';
import type { PlansItem } from '../../services/plansApi';
import { formatDayBadge, formatHourRange, getPlanItemVisual } from './plansHelpers';
import { plansStyles as styles } from './PlansTab.styles';

interface StaleTaskCardProps {
  task: PlansItem;
  onAction: (task: PlansItem, action: 'complete' | 'reschedule' | 'archive') => void;
}

export const StaleTaskCard: React.FC<StaleTaskCardProps> = ({ task, onAction }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.staleCard, { backgroundColor: colors.bg, borderBottomColor: colors.hairline }]}>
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
        <TouchableOpacity style={styles.actionPill} onPress={() => onAction(task, 'complete')}>
          <Text style={[styles.actionPillText, { color: colors.acc }]}>Concluir</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionPill} onPress={() => onAction(task, 'reschedule')}>
          <Text style={[styles.actionPillText, { color: colors.ink }]}>Remarcar</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionPill} onPress={() => onAction(task, 'archive')}>
          <Text style={[styles.actionPillText, { color: colors.muted }]}>Arquivar</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const ItemTag: React.FC<{ label: string; color: string }> = ({ label, color }) => (
  <View style={styles.tagPill}>
    <View style={[styles.statusDot, { backgroundColor: color }]} />
    <Text style={[styles.tagPillText, { color }]}>{label}</Text>
  </View>
);

interface TodayItemCardProps {
  item: PlansItem;
  onSelect: (item: PlansItem) => void;
  onComplete: (item: PlansItem) => void;
  onDefer?: (item: PlansItem) => void;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
}

export const TodayItemCard: React.FC<TodayItemCardProps> = ({
  item: it,
  onSelect,
  onComplete,
  onDefer,
  selectionMode = false,
  selected = false,
  onToggleSelect,
}) => {
  const { colors } = useTheme();
  const vis = getPlanItemVisual(it, colors);
  const isDone = it.status === 'completed' || it.status === 'done';

  const handlePress = () => {
    if (selectionMode && onToggleSelect) {
      onToggleSelect(it.id);
      return;
    }
    onSelect(it);
  };

  if (it.kind === 'holiday') {
    return (
      <View style={[styles.holidayBar, { backgroundColor: colors.bg, borderBottomColor: colors.hairline }]}>
        <ProtoUiIcon name="event" size={16} color={colors.muted} />
        <Text style={[styles.holidayText, { color: colors.ink, flex: 1 }]}>{it.title}</Text>
        <ItemTag label={vis.tag} color={vis.accent} />
      </View>
    );
  }

  if (it.kind === 'event') {
    return (
      <VitoSwipeRow
        disabled={selectionMode}
        onDefer={onDefer ? () => onDefer(it) : undefined}
        deferLabel="Adiar"
      >
        <TouchableOpacity
          style={[styles.eventRow, { backgroundColor: colors.bg, borderBottomColor: colors.hairline }]}
          activeOpacity={0.75}
          onPress={handlePress}
        >
          <Text style={[styles.eventTime, { color: colors.muted }]}>
            {formatHourRange(it.start_at, it.end_at)}
          </Text>
          <View style={styles.eventCard}>
            <View style={styles.titleTagRow}>
              <Text style={[styles.itemTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
                {it.title}
              </Text>
              <ItemTag label={vis.tag} color={vis.accent} />
            </View>
            {!!it.subtitle && (
              <Text style={[styles.itemSub, { color: colors.muted }]} numberOfLines={1}>
                {it.subtitle}
              </Text>
            )}
          </View>
        </TouchableOpacity>
      </VitoSwipeRow>
    );
  }

  const checked = selectionMode ? selected : isDone;

  return (
    <VitoSwipeRow
      disabled={selectionMode}
      onComplete={() => onComplete(it)}
      onDefer={onDefer ? () => onDefer(it) : undefined}
      completeLabel="Concluir"
      deferLabel="Adiar"
    >
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={handlePress}
        style={[styles.taskCard, { backgroundColor: colors.bg, borderBottomColor: colors.hairline }]}
      >
        <TouchableOpacity
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          onPress={() => (selectionMode && onToggleSelect ? onToggleSelect(it.id) : onComplete(it))}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={
            selectionMode ? 'Selecionar item' : isDone ? 'Reabrir tarefa' : 'Concluir tarefa'
          }
        >
          <View
            style={[
              styles.checkSquare,
              {
                borderColor: checked ? colors.acc : colors.muted,
                backgroundColor: checked ? colors.acc : 'transparent',
              },
            ]}
          >
            {checked && <ProtoUiIcon name="check" size={12} color="#ffffff" />}
          </View>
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
        <ItemTag label={vis.tag} color={vis.accent} />
      </TouchableOpacity>
    </VitoSwipeRow>
  );
};

interface UpNextItemCardProps {
  item: PlansItem;
  onSelect: (item: PlansItem) => void;
}

export const UpNextItemCard: React.FC<UpNextItemCardProps> = ({ item: it, onSelect }) => {
  const { colors } = useTheme();
  const badge = formatDayBadge(it.start_at || it.due_date);
  const vis = getPlanItemVisual(it, colors);
  const monLabel = badge.mon ? badge.mon.charAt(0) + badge.mon.slice(1).toLowerCase() : '';

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={() => onSelect(it)}
      style={[styles.nextCard, { backgroundColor: colors.bg, borderBottomColor: colors.hairline }]}
    >
      <View style={[styles.dayBadge, { backgroundColor: colors.surfaceContainerHighest }]}>
        <Text style={[styles.badgeDay, { color: colors.ink }]}>{badge.day}</Text>
        <Text style={[styles.badgeMon, { color: colors.muted }]}>{monLabel}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.titleTagRow}>
          <Text style={[styles.itemTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
            {it.title}
          </Text>
          <ItemTag label={vis.tag} color={vis.accent} />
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

interface SharedPlansSectionProps {
  onOpenCollaborations: () => void;
}

export const SharedPlansSection: React.FC<SharedPlansSectionProps> = ({ onOpenCollaborations }) => {
  const { colors } = useTheme();
  return (
    <>
      <Text style={[styles.sectionTitle, { color: colors.ink, marginTop: 28 }]}>Planos compartilhados</Text>
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => {
          hapticFeedback.selection();
          onOpenCollaborations();
        }}
        style={[styles.sharedCard, { borderBottomColor: colors.hairline }]}
        accessibilityRole="button"
        accessibilityLabel="Abrir Colaborações"
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.sharedTitle, { color: colors.ink }]}>Colaborações e agendas</Text>
          <Text style={[styles.sharedSub, { color: colors.muted }]}>
            Veja convites, listas e compromissos compartilhados
          </Text>
        </View>
        <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
      </TouchableOpacity>
    </>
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
        style={[styles.accordionHeader, { borderTopColor: colors.hairline }]}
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
                style={[styles.backlogRow, { borderBottomColor: colors.hairline }]}
              >
                <TouchableOpacity hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} onPress={() => onToggleDone(it)}>
                  <View
                    style={[
                      styles.checkSquare,
                      {
                        borderColor: isDone ? colors.acc : colors.muted,
                        backgroundColor: isDone ? colors.acc : 'transparent',
                      },
                    ]}
                  >
                    {isDone && <ProtoUiIcon name="check" size={12} color="#ffffff" />}
                  </View>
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
