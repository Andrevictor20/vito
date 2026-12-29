import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback, motionTiming, springs } from '../../theme/motion';
import { useReduceMotion } from '../../theme/useReduceMotion';

export interface VitoToastProps {
  visible: boolean;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  tone?: 'default' | 'success' | 'error';
  style?: StyleProp<ViewStyle>;
}

/**
 * VitoToast — Snackbar M3 inverse DS v6 com saída animada real e swipe-to-dismiss na UI thread.
 */
export const VitoToast: React.FC<VitoToastProps> = ({
  visible,
  message,
  actionLabel,
  onAction,
  onDismiss,
  tone = 'default',
  style,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);
  const swipeX = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(progress);
    cancelAnimation(swipeX);
    if (visible) {
      if (!mounted) {
        progress.value = 0;
        swipeX.value = 0;
        setMounted(true);
      } else {
        swipeX.value = withSpring(0, springs.gesto);
      }
      progress.value = reduceMotion ? 1 : withSpring(1, springs.snappy);
      return;
    }
    if (!mounted) return;
    if (reduceMotion) {
      progress.value = 0;
      setMounted(false);
      return;
    }
    progress.value = withTiming(
      0,
      {
        duration: Math.round(200 * motionTiming.exitRatio),
        easing: Easing.bezier(0.32, 0.72, 0, 1),
      },
      (finished) => {
        if (finished) scheduleOnRN(setMounted, false);
      },
    );
  }, [visible, mounted, reduceMotion, progress, swipeX]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-12, 12])
        .onUpdate((e) => {
          swipeX.value = e.translationX;
        })
        .onEnd((e) => {
          if (Math.abs(e.translationX) > 90 || Math.abs(e.velocityX) > 650) {
            const target = e.translationX >= 0 ? 320 : -320;
            swipeX.value = withTiming(target, { duration: 140, easing: Easing.out(Easing.cubic) }, (finished) => {
              if (finished) scheduleOnRN(onDismiss);
            });
          } else {
            swipeX.value = withSpring(0, { ...springs.gesto, velocity: e.velocityX });
          }
        }),
    [swipeX, onDismiss]
  );

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: (1 - progress.value) * 16 },
      { translateX: swipeX.value },
      { scale: 0.96 + progress.value * 0.04 },
    ],
  }));

  if (!mounted) return null;

  const dotColor =
    tone === 'success' ? colors.acc : tone === 'error' ? colors.error : undefined;

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        pointerEvents={visible ? 'auto' : 'none'}
        style={[styles.toast, { backgroundColor: colors.ink }, animStyle, style]}
      >
        {dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
        <Text style={[styles.msg, { color: colors.bg }]} numberOfLines={2}>
          {message}
        </Text>
        {actionLabel && onAction ? (
          <Pressable
            onPress={() => {
              hapticFeedback.light();
              onAction();
            }}
            accessibilityRole="button"
            style={styles.action}
          >
            <Text style={[styles.actionText, { color: colors.acc }]}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    gap: 10,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  msg: {
    flex: 1,
    fontFamily: 'Inter_500Medium', fontSize: 13.5,
    fontWeight: '500',
  },
  action: {
    minHeight: 36,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  actionText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 13.5,
    fontWeight: '600',
  },
});
