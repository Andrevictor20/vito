import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback, springs } from '../../theme/motion';
import { useReduceMotion } from '../../theme/useReduceMotion';

export interface VitoSwipeRowProps {
  children: React.ReactNode;
  onComplete?: () => void;
  onDefer?: () => void;
  completeLabel?: string;
  deferLabel?: string;
  threshold?: number;
  disabled?: boolean;
  flat?: boolean;
  style?: StyleProp<ViewStyle>;
}

const MAX_SWIPE = 128;
const VELOCITY_THRESHOLD = 420;

/**
 * VitoSwipeRow — Linha com gesto Pan horizontal DS v6 (Reanimated 4 + Gesture Handler).
 * - Direita (`+x`): ação verde `Concluir` / `Feito`.
 * - Esquerda (`-x`): ação azul/âmbar `Adiar` / `Pular`.
 * - Fallback acessível por toque na Web.
 */
export const VitoSwipeRow: React.FC<VitoSwipeRowProps> = ({
  children,
  onComplete,
  onDefer,
  completeLabel = 'Concluir',
  deferLabel = 'Adiar',
  threshold = 68,
  disabled = false,
  flat = false,
  style,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const translateX = useSharedValue(0);
  const [hovered, setHovered] = React.useState(false);

  const hasActions = !disabled && (Boolean(onComplete) || Boolean(onDefer));
  const isWeb = Platform.OS === 'web';

  const triggerComplete = () => {
    void hapticFeedback.success();
    onComplete?.();
  };

  const triggerDefer = () => {
    void hapticFeedback.selection();
    onDefer?.();
  };

  const pan = Gesture.Pan()
    .enabled(!disabled && (Boolean(onComplete) || Boolean(onDefer)))
    .activeOffsetX([-10, 10])
    .failOffsetY([-24, 24])
    .onUpdate((event) => {
      let nextX = event.translationX;
      if (nextX > 0 && !onComplete) nextX = 0;
      if (nextX < 0 && !onDefer) nextX = 0;
      if (nextX > MAX_SWIPE) {
        nextX = MAX_SWIPE + (nextX - MAX_SWIPE) * 0.25;
      } else if (nextX < -MAX_SWIPE) {
        nextX = -MAX_SWIPE + (nextX + MAX_SWIPE) * 0.25;
      }
      translateX.value = nextX;
    })
    .onEnd((event) => {
      const x = translateX.value;
      const vx = event.velocityX;
      if (onComplete && (x >= threshold || (x > 28 && vx >= VELOCITY_THRESHOLD))) {
        runOnJS(triggerComplete)();
      } else if (onDefer && (x <= -threshold || (x < -28 && vx <= -VELOCITY_THRESHOLD))) {
        runOnJS(triggerDefer)();
      }
      translateX.value = reduceMotion ? 0 : withSpring(0, springs.snappy);
    });

  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const leftActionStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, 36, threshold], [0, 0.7, 1], Extrapolation.CLAMP),
  }));

  const rightActionStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-threshold, -36, 0], [1, 0.7, 0], Extrapolation.CLAMP),
  }));

  const accessibilityActions = hasActions
    ? [
        ...(onComplete ? [{ name: 'complete', label: completeLabel }] : []),
        ...(onDefer ? [{ name: 'defer', label: deferLabel }] : []),
      ]
    : undefined;

  const handleAccessibilityAction = (event: { nativeEvent: { actionName: string } }) => {
    if (event.nativeEvent.actionName === 'complete') {
      triggerComplete();
    } else if (event.nativeEvent.actionName === 'defer') {
      triggerDefer();
    }
  };

  const rowContent = (
    <>
      {onComplete ? (
        <Animated.View style={[styles.bgLeft, { backgroundColor: colors.accents.emerald }, leftActionStyle]}>
          <Text style={styles.actionText}>{completeLabel}</Text>
        </Animated.View>
      ) : null}
      {onDefer ? (
        <Animated.View style={[styles.bgRight, { backgroundColor: colors.accents.sky }, rightActionStyle]}>
          <Text style={styles.actionText}>{deferLabel}</Text>
        </Animated.View>
      ) : null}

      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.foreground, contentStyle]}>
          {children}
        </Animated.View>
      </GestureDetector>

      {isWeb && hovered && hasActions ? (
        <View style={styles.webActionsOverlay} pointerEvents="box-none">
          {onComplete ? (
            <Pressable
              onPress={triggerComplete}
              accessibilityRole="button"
              accessibilityLabel={completeLabel}
              style={[styles.webBtn, { backgroundColor: colors.accents.emerald }]}
            >
              <Text style={styles.webBtnText}>{completeLabel}</Text>
            </Pressable>
          ) : null}
          {onDefer ? (
            <Pressable
              onPress={triggerDefer}
              accessibilityRole="button"
              accessibilityLabel={deferLabel}
              style={[styles.webBtn, { backgroundColor: colors.accents.sky }]}
            >
              <Text style={styles.webBtnText}>{deferLabel}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </>
  );

  return (
    <View
      style={[styles.outer, style]}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={hasActions ? handleAccessibilityAction : undefined}
    >
      {isWeb ? (
        <Pressable
          style={[styles.container, flat && styles.containerFlat]}
          onHoverIn={hasActions ? () => setHovered(true) : undefined}
          onHoverOut={hasActions ? () => setHovered(false) : undefined}
        >
          {rowContent}
        </Pressable>
      ) : (
        <View style={[styles.container, flat && styles.containerFlat]}>
          {rowContent}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  outer: {
    width: '100%',
  },
  container: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 20,
  },
  containerFlat: {
    borderRadius: 0,
  },
  bgLeft: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
  },
  bgRight: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingHorizontal: 20,
  },
  actionText: {
    color: '#ffffff',
    fontFamily: 'Inter_600SemiBold', fontSize: 13,
    fontWeight: '600',
  },
  foreground: {
    width: '100%',
    backgroundColor: 'transparent',
  },
  webActionsOverlay: {
    position: 'absolute',
    right: 12,
    top: 10,
    bottom: undefined,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    zIndex: 2,
  },
  webBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  webBtnText: {
    color: '#ffffff',
    fontFamily: 'Inter_600SemiBold', fontSize: 11,
    fontWeight: '600',
  },
});
