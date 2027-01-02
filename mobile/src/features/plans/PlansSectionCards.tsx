import React from 'react';
import { Linking, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { MascotVectorRig } from '../../components/mascot/MascotVectorRig';
import { ProtoUiIcon, type ProtoUiIconName } from '../../icons/ProtoUiIcons';
import { VitoSwipeRow } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { getSoftShadow } from '../../theme/surfaces';
import { hapticFeedback } from '../../theme/motion';
import type { PlansItem } from '../../services/plansApi';
import { extractMeetingInfo, formatDayBadge, formatHourRange, getPlanItemVisual } from './plansHelpers';
import { plansStyles as styles } from './PlansTab.styles';

interface StaleTaskCardProps {
  task: PlansItem;
  onAction: (task: PlansItem, action: 'complete' | 'reschedule' | 'archive') => void;
}

export const StaleTaskCard: React.FC<StaleTaskCardProps> = ({ task, onAction }) => {
  const { colors, isDark } = useTheme();
  return (
    <View style={[styles.staleCard, getSoftShadow(isDark, 'card'), { backgroundColor: colors.bg, borderBottomColor: colors.hairline }]}>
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

export type TodayCategoryFilter = 'all' | 'event' | 'finance' | 'task' | 'reminder';

interface TodayFilterBarProps {
  value: TodayCategoryFilter;
  onChange: (next: TodayCategoryFilter) => void;
  counts: { all: number; event: number; finance: number; task: number; reminder: number };
}

export const TodayFilterBar: React.FC<TodayFilterBarProps> = ({ value, onChange, counts }) => {
  const { colors, isDark } = useTheme();
  const chips: Array<{ key: TodayCategoryFilter; label: string; count: number; dot?: string }> = [
    { key: 'all', label: 'Tudo', count: counts.all },
    { key: 'event', label: 'Eventos', count: counts.event, dot: colors.blue },
    { key: 'finance', label: 'Finanças', count: counts.finance, dot: colors.fin },
    { key: 'task', label: 'Tarefas', count: counts.task, dot: colors.acc },
    { key: 'reminder', label: 'Lembretes', count: counts.reminder, dot: colors.teal },
  ];

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.filterRow}
    >
      {chips.map((c) => {
        if (c.key !== 'all' && c.count === 0) return null;
        const active = value === c.key;
        return (
          <TouchableOpacity
            key={c.key}
            activeOpacity={0.75}
            onPress={() => {
              hapticFeedback.selection();
              onChange(c.key);
            }}
            style={[
              styles.filterChip,
              active ? getSoftShadow(isDark, 'pill') : undefined,
              {
                backgroundColor: active ? colors.primary : colors.surfaceContainer,
                borderColor: active ? colors.primary : colors.hairline,
              },
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            {c.dot && !active ? <View style={[styles.statusDot, { backgroundColor: c.dot }]} /> : null}
            <Text style={[styles.filterChipText, { color: active ? colors.onPrimary : colors.muted }]}>
              {c.label} · {c.count}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
};

interface TodayGroupHeaderProps {
  icon: ProtoUiIconName;
  label: string;
  count: number;
  color: string;
}

export const TodayGroupHeader: React.FC<TodayGroupHeaderProps> = ({ icon, label, count, color }) => {
  const { colors, isDark } = useTheme();
  return (
    <View style={styles.groupHeaderRow}>
      <View style={styles.groupHeaderLeft}>
        <ProtoUiIcon name={icon} size={14} color={color} />
        <Text style={[styles.groupHeaderText, { color: colors.muted }]}>{label}</Text>
      </View>
      <Text style={[styles.groupHeaderText, { color: colors.muted }]}>{count}</Text>
    </View>
  );
};

interface TodayItemCardProps {
  item: PlansItem;
  onSelect: (item: PlansItem) => void;
  onComplete: (item: PlansItem) => void;
  onDefer?: (item: PlansItem) => void;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
  showDivider?: boolean;
}

export const TodayItemCard: React.FC<TodayItemCardProps> = ({
  item: it,
  onSelect,
  onComplete,
  onDefer,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  showDivider = false,
}) => {
  const { colors, isDark } = useTheme();
  const vis = getPlanItemVisual(it, colors);
  const isDone = it.status === 'completed' || it.status === 'done';
  const isRoutine = it.id.startsWith('trig_');
  const meetingInfo = extractMeetingInfo(it.subtitle);
  const dividerStyle = showDivider ? [styles.rowDivider, { borderBottomColor: colors.hairline }] : undefined;

  const handlePress = () => {
    if (selectionMode && onToggleSelect) {
      onToggleSelect(it.id);
      return;
    }
    onSelect(it);
  };

  if (it.kind === 'holiday') {
    return (
      <View style={[styles.holidayBar, { backgroundColor: colors.bg }, dividerStyle]}>
        <ProtoUiIcon name="event" size={16} color={colors.orange} />
        <Text style={[styles.holidayText, { color: colors.ink, flex: 1 }]}>{it.title}</Text>
        <ItemTag label={vis.tag} color={vis.accent} />
      </View>
    );
  }

  if (it.kind === 'event') {
    return (
      <VitoSwipeRow
        flat
        disabled={selectionMode}
        onDefer={onDefer ? () => onDefer(it) : undefined}
        deferLabel="Adiar"
      >
        <TouchableOpacity
          style={[styles.eventRow, { backgroundColor: colors.bg }, dividerStyle]}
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
            {!!meetingInfo.displaySubtitle && (
              <TouchableOpacity
                disabled={!meetingInfo.meetingUrl}
                onPress={() => meetingInfo.meetingUrl && void Linking.openURL(meetingInfo.meetingUrl)}
                style={styles.meetRow}
              >
                {meetingInfo.meetingUrl ? (
                  <ProtoUiIcon name="videocam" size={13} color={colors.blue} />
                ) : null}
                <Text
                  style={[
                    styles.itemSub,
                    { color: meetingInfo.meetingUrl ? colors.blue : colors.muted, marginTop: 0 },
                  ]}
                  numberOfLines={1}
                >
                  {meetingInfo.displaySubtitle}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </TouchableOpacity>
      </VitoSwipeRow>
    );
  }

  const checked = selectionMode ? selected : isDone;
  const fallbackSub =
    it.kind === 'reminder'
      ? it.subtitle || 'Lembrete programado'
      : it.subtitle || (it.is_overdue ? 'Pendente de data anterior' : 'Sem horário definido');

  return (
    <VitoSwipeRow
      flat
      disabled={selectionMode || isRoutine}
      onComplete={isRoutine ? undefined : () => onComplete(it)}
      onDefer={!isRoutine && onDefer ? () => onDefer(it) : undefined}
      completeLabel="Concluir"
      deferLabel="Adiar"
    >
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={handlePress}
        style={[styles.taskCard, { backgroundColor: colors.bg }, dividerStyle]}
      >
        {isRoutine && !selectionMode ? (
          <View style={[styles.reminderIconTile, { backgroundColor: vis.tileBg }]}>
            <ProtoUiIcon name="notifications-active" size={17} color={vis.accent} />
          </View>
        ) : (
          <TouchableOpacity
            style={styles.checkHitTarget}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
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
                  borderColor: checked ? colors.acc : colors.outline,
                  backgroundColor: checked ? colors.acc : 'transparent',
                },
              ]}
            >
              {checked && <ProtoUiIcon name="check" size={13} color="#ffffff" />}
            </View>
          </TouchableOpacity>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={[
              styles.itemTitle,
              {
                color: isDone ? colors.muted : colors.ink,
                textDecorationLine: isDone ? 'line-through' : 'none',
              },
            ]}
            numberOfLines={1}
          >
            {it.title}
          </Text>
          {!!fallbackSub && (
            <Text style={[styles.itemSub, { color: colors.muted }]} numberOfLines={1}>
              {fallbackSub}
            </Text>
          )}
        </View>
        <ItemTag label={isRoutine ? 'Rotina' : vis.tag} color={vis.accent} />
      </TouchableOpacity>
    </VitoSwipeRow>
  );
};

export const PlansEmptyDayCard: React.FC<{ onCreate: () => void }> = ({ onCreate }) => {
  const { colors, isDark } = useTheme();
  return (
    <View style={styles.emptyStateBox}>
      <View style={[styles.emptyStateTile, { backgroundColor: colors.surfaceContainerHigh }]}>
        <ProtoUiIcon name="calendar-today" size={26} color={colors.muted} />
      </View>
      <Text style={[styles.emptyStateTitle, { color: colors.ink }]}>Nada em Planos hoje</Text>
      <Text style={[styles.emptyStateSub, { color: colors.muted }]}>
        Crie um item ou peça ao Vito — ele lembra na hora certa.
      </Text>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => {
          hapticFeedback.selection();
          onCreate();
        }}
        style={[styles.emptyStateBtn, { backgroundColor: colors.surfaceContainerHigh }]}
        accessibilityRole="button"
      >
        <Text style={[styles.emptyStateBtnText, { color: colors.ink }]}>Criar item</Text>
      </TouchableOpacity>
    </View>
  );
};

export const AllDoneSleepNote: React.FC = () => {
  const { colors, isDark } = useTheme();
  return (
    <View style={styles.sleepNote}>
      <MascotVectorRig state="sleeping" size={48} animated />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.sleepTitle, { color: colors.ink }]}>Tudo feito por hoje.</Text>
        <Text style={[styles.sleepSub, { color: colors.muted }]}>
          Sem pendência, o Vito dorme até a próxima.
        </Text>
      </View>
    </View>
  );
};

interface UpNextItemCardProps {
  item: PlansItem;
  onSelect: (item: PlansItem) => void;
  showDivider?: boolean;
}

export const UpNextItemCard: React.FC<UpNextItemCardProps> = ({
  item: it,
  onSelect,
  showDivider = false,
}) => {
  const { colors, isDark } = useTheme();
  const badge = formatDayBadge(it.start_at || it.due_date);
  const vis = getPlanItemVisual(it, colors);
  const meetingInfo = extractMeetingInfo(it.subtitle);

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={() => onSelect(it)}
      style={[
        styles.nextCard,
        { backgroundColor: colors.bg },
        showDivider && [styles.rowDivider, { borderBottomColor: colors.hairline }],
      ]}
    >
      <View style={[styles.dayBadge, { backgroundColor: vis.tileBg }]}>
        <Text style={[styles.badgeDay, { color: vis.accent }]}>{badge.day}</Text>
        <Text style={[styles.badgeMon, { color: vis.accent }]}>{badge.mon}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.titleTagRow}>
          <Text style={[styles.itemTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
            {it.title}
          </Text>
          <ItemTag label={vis.tag} color={vis.accent} />
        </View>
        {!!meetingInfo.displaySubtitle && (
          <Text style={[styles.itemSub, { color: colors.muted }]} numberOfLines={1}>
            {meetingInfo.displaySubtitle}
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
  const { colors, isDark } = useTheme();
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
                <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500', color: isDone ? colors.acc : colors.muted }}>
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
