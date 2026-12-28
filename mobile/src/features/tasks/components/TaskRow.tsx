import React, { useMemo, useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  Text,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { styles } from './TaskRow.styles';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import type { PendingItem, Subtask } from '../../../types';
import type { UnifiedRow } from '../utils/unifiedTasks';
import { formatRelativeTaskDate, getTaskDiffDays } from '../utils/taskBuckets';
import type { TaskListDef } from '../utils/taskQuickAddParser';
import { TaskSubtasksInline } from './TaskSubtasksInline';
import { TaskVfxBurst } from './TaskVfxBurst';
import { ConfirmDeleteModal } from '../../../components/ui/ConfirmDeleteModal';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export const isoDay = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().split('T')[0];
};

export const formatRowDate = (row: UnifiedRow): string | null => {
  const src = row.sourceTodo?.due_date || row.sourcePending?.scheduled_date;
  if (!src) return null;
  return formatRelativeTaskDate(src);
};

interface TaskRowProps {
  row: UnifiedRow;
  listDef?: TaskListDef;
  hideList?: boolean;
  onToggle: () => void;
  onPostpone?: () => void;
  onDelete: () => void;
  onEdit?: () => void;
  onAiAction?: () => void;
  onSchedule?: (dateStr: string) => void;
  onReminder?: () => void;
  isFirst?: boolean;
  subtasks?: Subtask[];
  onToggleSubtask?: (subtaskId: string) => void;
  onAddSubtask?: (title: string) => void;
  onDeleteSubtask?: (subtaskId: string) => void;
}

const SWIPE_THRESHOLD = 90;

export const TaskRow: React.FC<TaskRowProps> = React.memo(({
  row,
  listDef,
  hideList = false,
  onToggle,
  onPostpone,
  onDelete,
  onEdit,
  onAiAction,
  onSchedule,
  onReminder,
  isFirst = false,
  subtasks,
  onToggleSubtask,
  onAddSubtask,
  onDeleteSubtask,
}) => {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [vfxKey, setVfxKey] = useState(0);
  const [swipeSide, setSwipeSide] = useState<'none' | 'right' | 'left'>('none');

  const translateX = useSharedValue(0);
  const swipeDir = useSharedValue<'none' | 'right' | 'left'>('none');

  useAnimatedReaction(
    () => swipeDir.value,
    (curr, prev) => {
      if (curr !== prev) {
        scheduleOnRN(setSwipeSide, curr);
      }
    },
  );

  const triggerCompleteWithBurst = () => {
    hapticFeedback.success();
    setVfxKey((k) => k + 1);
    setTimeout(() => {
      onToggle();
    }, 260);
  };

  const triggerPostpone = () => {
    hapticFeedback.selection();
    onPostpone?.();
  };

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!row.done)
        .activeOffsetX([-12, 12])
        .failOffsetY([-10, 10])
        .onUpdate((e) => {
          const abs = Math.abs(e.translationX);
          const damp = abs > 100 ? 100 + (abs - 100) * 0.35 : abs;
          const signed = e.translationX < 0 ? -damp : damp;
          translateX.value = signed;
          swipeDir.value = e.translationX > 12 ? 'right' : e.translationX < -12 ? 'left' : 'none';
        })
        .onEnd((e) => {
          if (e.translationX > SWIPE_THRESHOLD) {
            translateX.value = withTiming(0, { duration: 180 });
            swipeDir.value = 'none';
            scheduleOnRN(triggerCompleteWithBurst);
            return;
          }
          if (e.translationX < -SWIPE_THRESHOLD && onPostpone) {
            translateX.value = withTiming(0, { duration: 180 });
            swipeDir.value = 'none';
            scheduleOnRN(triggerPostpone);
            return;
          }
          translateX.value = withSpring(0, undefined, (finished) => {
            if (finished) swipeDir.value = 'none';
          });
        })
        .onFinalize(() => {
          translateX.value = withSpring(0, undefined, (finished) => {
            if (finished) swipeDir.value = 'none';
          });
        }),
    [row.done, onPostpone, translateX, swipeDir],
  );

  const rowAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const isTodo = row.kind === 'todo';
  const todo = row.sourceTodo;
  const pending: PendingItem | undefined = row.sourcePending;

  const dateRaw = todo?.due_date || pending?.scheduled_date;
  const relDate = formatRelativeTaskDate(dateRaw);
  const diffDays = getTaskDiffDays(dateRaw);
  const isOverdue = diffDays !== null && diffDays < 0;
  const isToday = diffDays === 0;
  const isTomorrow = diffDays === 1;

  const showSchedule = !isTodo && !row.done && pending?.status !== 'scheduled' && onSchedule;
  const hasReminder = !!pending?.remind_at || !!todo?.remind_at;
  const totalSubs = subtasks?.length || 0;
  const doneSubs = subtasks?.filter((s) => s.completed).length || 0;
  const subPercent = totalSubs > 0 ? (doneSubs / totalSubs) * 100 : 0;

  const toggleSubtasks = () => {
    if (Platform.OS !== 'android') {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setExpanded((prev) => !prev);
  };

  return (
    <>
      <View style={styles.swipeWrap}>
        {swipeSide !== 'none' && (
          <View
            style={[
              styles.swipeBg,
              {
                backgroundColor: swipeSide === 'right' ? colors.greenBg : colors.blueBg,
                justifyContent: swipeSide === 'right' ? 'flex-start' : 'flex-end',
              },
            ]}
          >
            <ProtoUiIcon
              name={swipeSide === 'right' ? 'check-circle' : 'schedule'}
              size={20}
              color={swipeSide === 'right' ? colors.acc : colors.blue}
            />
            <Text
              style={[
                styles.swipeBgText,
                { color: swipeSide === 'right' ? colors.acc : colors.blue },
              ]}
            >
              {swipeSide === 'right' ? 'Concluir' : 'Amanhã'}
            </Text>
          </View>
        )}

        <GestureDetector gesture={panGesture}>
          <Animated.View
            style={[
              styles.row,
              { backgroundColor: colors.bg, borderBottomColor: colors.line },
              rowAnimatedStyle,
            ]}
          >
          <TaskVfxBurst triggerKey={vfxKey} />

          <TouchableOpacity
            style={[
              styles.chk,
              {
                borderColor: row.done ? colors.purple : colors.muted,
                backgroundColor: row.done ? colors.purple : 'transparent',
              },
            ]}
            onPress={() => (row.done ? onToggle() : triggerCompleteWithBurst())}
            activeOpacity={0.7}
            hitSlop={tokens.hitSlop.sm}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: row.done }}
            accessibilityLabel={row.done ? 'Reabrir tarefa' : 'Concluir tarefa'}
          >
            {row.done && <ProtoUiIcon name="check" size={14} color="#ffffff" />}
          </TouchableOpacity>

          <View style={styles.body}>
            <TouchableOpacity
              onPress={onEdit}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`Editar tarefa: ${row.title}`}
            >
              <Text
                style={[
                  styles.title,
                  { color: colors.ink, fontFamily: tokens.typography.family.medium },
                  row.done && styles.struck,
                ]}
                numberOfLines={3}
              >
                {row.title}
              </Text>
            </TouchableOpacity>

            {(relDate || (!hideList && listDef) || row.priority === 'high' || totalSubs > 0 || hasReminder || onAddSubtask) && (
              <View style={styles.metaRow}>
                {relDate ? (
                  <View
                    style={[
                      styles.pill,
                      {
                        backgroundColor: isOverdue
                          ? colors.redBg
                          : isToday
                            ? colors.greenBg
                            : isTomorrow
                              ? colors.orangeBg
                              : colors.surf,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        {
                          color: isOverdue
                            ? colors.red
                            : isToday
                              ? colors.acc
                              : isTomorrow
                                ? colors.orange
                                : colors.muted,
                          fontFamily: tokens.typography.family.medium,
                          fontVariant: ['tabular-nums'],
                        },
                      ]}
                    >
                      {relDate}
                    </Text>
                  </View>
                ) : null}

                {!hideList && listDef && (
                  <View style={[styles.pill, { backgroundColor: colors.surf }]}>
                    <View style={[styles.listDot, { backgroundColor: listDef.color }]} />
                    <Text style={[styles.pillText, { color: colors.ink }]}>{listDef.name}</Text>
                  </View>
                )}

                {row.priority === 'high' && (
                  <View style={[styles.pill, { backgroundColor: colors.redBg }]}>
                    <View style={[styles.listDot, { backgroundColor: colors.red }]} />
                    <Text style={[styles.pillText, { color: colors.red }]}>Alta</Text>
                  </View>
                )}

                {isTodo && (totalSubs > 0 || onAddSubtask) ? (
                  <TouchableOpacity
                    style={styles.progContainer}
                    onPress={toggleSubtasks}
                    activeOpacity={0.7}
                    hitSlop={tokens.hitSlop.sm}
                  >
                    {totalSubs > 0 ? (
                      <>
                        <View style={[styles.progTrack, { backgroundColor: colors.line }]}>
                          <View
                            style={[
                              styles.progBar,
                              { width: `${subPercent}%`, backgroundColor: colors.purple },
                            ]}
                          />
                        </View>
                        <Text style={[styles.progText, { color: colors.muted }]}>
                          {doneSubs}/{totalSubs}
                        </Text>
                      </>
                    ) : (
                      <View style={[styles.pill, { backgroundColor: colors.surf }]}>
                        <Text style={[styles.pillText, { color: colors.muted }]}>+ subtarefas</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                ) : null}

                {hasReminder && !row.done && (
                  <View style={[styles.pill, styles.bellPill, { backgroundColor: colors.surf }]}>
                    <ProtoUiIcon name="notifications" size={12} color={colors.purple} />
                  </View>
                )}
              </View>
            )}

            {showSchedule && (
              <View style={styles.quickSchedule}>
                <TouchableOpacity
                  style={[styles.schedChip, { borderColor: colors.line, backgroundColor: colors.bg }]}
                  onPress={() => onSchedule(isoDay(0))}
                >
                  <Text style={[styles.schedChipText, { color: colors.ink }]}>Hoje</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.schedChip, { borderColor: colors.line, backgroundColor: colors.bg }]}
                  onPress={() => onSchedule(isoDay(1))}
                >
                  <Text style={[styles.schedChipText, { color: colors.ink }]}>Amanhã</Text>
                </TouchableOpacity>
              </View>
            )}

            {isTodo && expanded && (
              <TaskSubtasksInline
                subtasks={subtasks}
                onToggleSubtask={onToggleSubtask}
                onAddSubtask={onAddSubtask}
                onDeleteSubtask={onDeleteSubtask}
              />
            )}
          </View>

          <View style={styles.actions}>
            {onReminder && !row.done && (
              <TouchableOpacity style={styles.actionBtn} onPress={onReminder} hitSlop={tokens.hitSlop.sm}>
                <ProtoUiIcon
                  name={hasReminder ? 'notifications' : 'notifications-none'}
                  size={18}
                  color={hasReminder ? colors.purple : colors.muted}
                />
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.actionBtn} onPress={onAiAction || onEdit} hitSlop={tokens.hitSlop.sm}>
              <ProtoUiIcon name="auto-awesome" size={17} color={colors.purple} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() => setDeleteModalVisible(true)}
              hitSlop={tokens.hitSlop.sm}
            >
              <ProtoUiIcon name="delete-outline" size={18} color={colors.muted} />
            </TouchableOpacity>
          </View>
          </Animated.View>
        </GestureDetector>
      </View>

      <ConfirmDeleteModal
        visible={deleteModalVisible}
        title="Excluir tarefa"
        message={`Deseja realmente excluir "${row.title}"?`}
        onClose={() => setDeleteModalVisible(false)}
        onConfirm={onDelete}
      />
    </>
  );
});
