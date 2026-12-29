import React, { useCallback, useMemo, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { ConversationSession } from '../../../types';
import { useTheme } from '../../../context/ThemeContext';
import { humanizePreview } from '../utils/chatPreview';
import {
  formatDrawerRowTime,
  resolveSwipeAction,
  SWIPE_ACTION_THRESHOLD_PX,
} from '../utils/chatHistoryGrouping';

interface SwipeableConversationRowProps {
  conversation: ConversationSession;
  canDelete: boolean;
  onSelect: (id: string) => void;
  onTogglePin?: (id: string) => void;
  onToggleArchive?: (id: string) => void;
  onDelete?: (id: string) => void;
  onSwipeStateChange?: (swiping: boolean) => void;
}

const SNAP_OPEN_OFFSET = 82;
const SNAP_REVEAL_MIN = 28;
const MAX_DRAG_OFFSET = 128;

export const SwipeableConversationRow: React.FC<SwipeableConversationRowProps> = ({
  conversation,
  canDelete,
  onSelect,
  onTogglePin,
  onToggleArchive,
  onDelete,
  onSwipeStateChange,
}) => {
  const { colors } = useTheme();
  const translateX = useSharedValue(0);
  const openSide = useSharedValue<number>(0); // 0=none, 1=left, -1=right
  const [revealedSide, setRevealedSide] = useState<'none' | 'left' | 'right'>('none');
  const [menuOpen, setMenuOpen] = useState(false);

  const animateTo = useCallback(
    (toValue: number, nextSide: 'none' | 'left' | 'right' = 'none') => {
      openSide.value = nextSide === 'left' ? 1 : nextSide === 'right' ? -1 : 0;
      setRevealedSide(nextSide);
      translateX.value = withSpring(toValue, {
        damping: 22,
        stiffness: 240,
        mass: 0.7,
      });
    },
    [openSide, translateX],
  );

  const triggerHaptic = useCallback(() => {
    if (Platform.OS !== 'web') {
      try {
        Vibration.vibrate(12);
      } catch {
        // Ignora caso permissão de vibração não esteja disponível
      }
    }
  }, []);

  const notifySwipeChange = useCallback(
    (swiping: boolean) => {
      onSwipeStateChange?.(swiping);
    },
    [onSwipeStateChange],
  );

  const triggerPin = useCallback(() => {
    triggerHaptic();
    onTogglePin?.(conversation.id);
  }, [conversation.id, onTogglePin, triggerHaptic]);

  const triggerDelete = useCallback(() => {
    triggerHaptic();
    onDelete?.(conversation.id);
  }, [conversation.id, onDelete, triggerHaptic]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-12, 12])
        .failOffsetY([-10, 10])
        .onStart(() => {
          scheduleOnRN(notifySwipeChange, true);
        })
        .onUpdate((e) => {
          const baseOffset =
            openSide.value === 1
              ? SNAP_OPEN_OFFSET
              : openSide.value === -1
                ? -SNAP_OPEN_OFFSET
                : 0;
          let nextDx = baseOffset + e.translationX;
          if (!onTogglePin && nextDx > 0) nextDx = 0;
          if ((!canDelete || !onDelete) && nextDx < 0) nextDx = 0;
          const clamped = Math.max(-MAX_DRAG_OFFSET, Math.min(MAX_DRAG_OFFSET, nextDx));
          translateX.value = clamped;
          if (clamped > 4) scheduleOnRN(setRevealedSide, 'left');
          else if (clamped < -4) scheduleOnRN(setRevealedSide, 'right');
        })
        .onEnd((e) => {
          scheduleOnRN(notifySwipeChange, false);
          const baseOffset =
            openSide.value === 1
              ? SNAP_OPEN_OFFSET
              : openSide.value === -1
                ? -SNAP_OPEN_OFFSET
                : 0;
          const totalDx = baseOffset + e.translationX;
          const action = resolveSwipeAction(totalDx);

          if (action === 'pin' && onTogglePin) {
            openSide.value = 0;
            translateX.value = withSpring(0, { damping: 22, stiffness: 240, mass: 0.7 });
            scheduleOnRN(setRevealedSide, 'none');
            scheduleOnRN(triggerPin);
            return;
          }

          if (action === 'delete' && canDelete && onDelete) {
            openSide.value = 0;
            translateX.value = withSpring(0, { damping: 22, stiffness: 240, mass: 0.7 });
            scheduleOnRN(setRevealedSide, 'none');
            scheduleOnRN(triggerDelete);
            return;
          }

          if (totalDx >= SNAP_REVEAL_MIN && onTogglePin) {
            openSide.value = 1;
            translateX.value = withSpring(SNAP_OPEN_OFFSET, { damping: 22, stiffness: 240, mass: 0.7 });
            scheduleOnRN(setRevealedSide, 'left');
            return;
          }

          if (totalDx <= -SNAP_REVEAL_MIN && canDelete && onDelete) {
            openSide.value = -1;
            translateX.value = withSpring(-SNAP_OPEN_OFFSET, { damping: 22, stiffness: 240, mass: 0.7 });
            scheduleOnRN(setRevealedSide, 'right');
            return;
          }

          openSide.value = 0;
          translateX.value = withSpring(0, { damping: 22, stiffness: 240, mass: 0.7 });
          scheduleOnRN(setRevealedSide, 'none');
        })
        .onFinalize(() => {
          scheduleOnRN(notifySwipeChange, false);
        }),
    [canDelete, notifySwipeChange, onDelete, onTogglePin, openSide, translateX, triggerDelete, triggerPin],
  );

  const rowAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const isActive = !!conversation.active;
  const timeLabel = formatDrawerRowTime(conversation.timestamp);
  const previewText = humanizePreview(conversation.preview) || 'Nova conversa';

  const handleRowPress = () => {
    if (openSide.value !== 0) {
      animateTo(0, 'none');
      return;
    }
    onSelect(conversation.id);
  };

  return (
    <View style={styles.container}>
      {/* Background de ações reveladas no swipe */}
      <View style={styles.actionsBackdrop} pointerEvents="box-none">
        {onTogglePin && (
          <TouchableOpacity
            style={[
              styles.leftAction,
              {
                backgroundColor: colors.blueBg,
                opacity: revealedSide === 'left' ? 1 : 0,
              },
            ]}
            activeOpacity={0.8}
            onPress={() => {
              triggerHaptic();
              animateTo(0, 'none');
              onTogglePin(conversation.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={conversation.pinned ? 'Desfixar conversa' : 'Fixar conversa'}
          >
            <ProtoUiIcon
              name={conversation.pinned ? 'push-pin' : 'bookmark'}
              size={16}
              color={colors.blue}
            />
            <Text style={[styles.actionLabel, { color: colors.blue }]}>
              {conversation.pinned ? 'Desfixar' : 'Fixar'}
            </Text>
          </TouchableOpacity>
        )}

        {canDelete && onDelete && (
          <TouchableOpacity
            style={[
              styles.rightAction,
              {
                backgroundColor: colors.redBg,
                opacity: revealedSide === 'right' ? 1 : 0,
              },
            ]}
            activeOpacity={0.8}
            onPress={() => {
              triggerHaptic();
              animateTo(0, 'none');
              onDelete(conversation.id);
            }}
            accessibilityRole="button"
            accessibilityLabel="Excluir conversa"
          >
            <ProtoUiIcon name="delete-outline" size={16} color={colors.red} />
            <Text style={[styles.actionLabel, { color: colors.red }]}>Excluir</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Linha deslizável (.cvr em vito-telas.html) */}
      <GestureDetector gesture={panGesture}>
        <Animated.View style={rowAnimatedStyle}>
        <View
          style={[
            styles.row,
            {
              backgroundColor: isActive ? colors.surfaceContainer : 'transparent',
            },
          ]}
        >
          <TouchableOpacity
            style={styles.rowMainPress}
            activeOpacity={0.82}
            onPress={handleRowPress}
            accessibilityRole="button"
            accessibilityLabel={`Abrir conversa ${conversation.title || 'Conversa'}`}
          >
            <View style={styles.textCol}>
              <Text
                style={[styles.title, { color: colors.ink }]}
                numberOfLines={1}
              >
                {conversation.title || 'Conversa'}
              </Text>
              <Text
                style={[styles.preview, { color: colors.muted }]}
                numberOfLines={1}
              >
                {previewText}
              </Text>
            </View>

            <View style={styles.metaCol}>
              {conversation.pinned && !conversation.archived && (
                <View style={styles.pinBadge}>
                  <ProtoUiIcon name="bookmark" size={12} color={colors.muted} />
                </View>
              )}
              <Text style={[styles.time, { color: colors.muted }]}>{timeLabel}</Text>
            </View>
          </TouchableOpacity>
          {(onTogglePin || onToggleArchive || (canDelete && onDelete)) && (
            <TouchableOpacity
              onPress={() => setMenuOpen((v) => !v)}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Ações da conversa ${conversation.title || 'Conversa'}`}
              style={styles.moreBtn}
            >
              <ProtoUiIcon name="more-horiz" size={15} color={colors.muted} />
            </TouchableOpacity>
          )}
        </View>
        {menuOpen && (
          <View style={[styles.quickActionsBar, { borderTopColor: colors.hairline }]}>
            {!conversation.archived && onTogglePin && (
              <TouchableOpacity
                style={[styles.quickActionPill, { backgroundColor: colors.surfaceContainerHigh }]}
                onPress={() => {
                  setMenuOpen(false);
                  onTogglePin(conversation.id);
                }}
                accessibilityRole="button"
              >
                <ProtoUiIcon name={conversation.pinned ? 'push-pin' : 'bookmark'} size={13} color={colors.ink} />
                <Text style={[styles.quickActionText, { color: colors.ink }]}>
                  {conversation.pinned ? 'Desfixar' : 'Fixar'}
                </Text>
              </TouchableOpacity>
            )}
            {onToggleArchive && (
              <TouchableOpacity
                style={[styles.quickActionPill, { backgroundColor: colors.surfaceContainerHigh }]}
                onPress={() => {
                  setMenuOpen(false);
                  onToggleArchive(conversation.id);
                }}
                accessibilityRole="button"
              >
                <ProtoUiIcon name="archive" size={13} color={colors.ink} />
                <Text style={[styles.quickActionText, { color: colors.ink }]}>
                  {conversation.archived ? 'Desarquivar' : 'Arquivar'}
                </Text>
              </TouchableOpacity>
            )}
            {canDelete && onDelete && (
              <TouchableOpacity
                style={[styles.quickActionPill, { backgroundColor: colors.redBg }]}
                onPress={() => {
                  setMenuOpen(false);
                  onDelete(conversation.id);
                }}
                accessibilityRole="button"
              >
                <ProtoUiIcon name="delete-outline" size={13} color={colors.red} />
                <Text style={[styles.quickActionText, { color: colors.red }]}>Excluir</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        </Animated.View>
      </GestureDetector>
    </View>
  );
};

export { SWIPE_ACTION_THRESHOLD_PX };

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    borderRadius: 0,
    overflow: 'hidden',
  },
  actionsBackdrop: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 0,
  },
  leftAction: {
    height: '100%',
    minWidth: SNAP_OPEN_OFFSET,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 5,
    borderRadius: 0,
  },
  rightAction: {
    height: '100%',
    minWidth: SNAP_OPEN_OFFSET,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
    borderRadius: 0,
    marginLeft: 'auto',
  },
  actionLabel: {
    fontFamily: 'Inter_700Bold', fontSize: 12,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 56,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  rowMainPress: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    lineHeight: 21,
  },
  preview: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    marginTop: 1,
  },
  metaCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  pinBadge: {
    marginTop: 1,
  },
  time: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
  },
  moreBtn: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  quickActionsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  quickActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 999,
  },
  quickActionText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
  },
});
