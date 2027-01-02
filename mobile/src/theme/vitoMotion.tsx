import React, { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  Text,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  MOTION_CURVES,
  MOTION_DURATIONS,
  PRESS_SCALE,
  computeCountUpValue,
  formatCountUpValue,
  getStaggerDelayMs,
  hapticFeedback,
  springs,
} from './motion';
import { useScreenFocus } from './screenFocusContext';
import { useReduceMotion } from './useReduceMotion';

export { useReduceMotion };
export {
  ScreenFocusProvider,
  useScreenEnterKey,
  useScreenFocus,
  type ScreenFocusState,
} from './screenFocusContext';
export {
  AnimatedProgressBar,
  AnimatedSegmentedBar,
  type SegmentedBarItem,
} from './vitoMotionBars';
export {
  CircularThemeRevealOverlay,
  VfxCelebrationOverlay,
  triggerThemeReveal,
  triggerVfxBurst,
  type ThemeRevealPayload,
  type VfxBurstEvent,
} from './vitoOverlays';
export {
  AnimatedBadge,
  AnimatedCheckbox,
  AnimatedListItem,
  AnimatedPillTabs,
  AnimatedToast,
  SubTabTransition,
  TactileCard,
  type AnimatedBadgeProps,
  type AnimatedCheckboxProps,
  type AnimatedListItemProps,
  type AnimatedPillTabsProps,
  type AnimatedToastProps,
  type PillTabOption,
  type SubTabTransitionProps,
  type TactileCardProps,
} from './microInteractions';

/** Entrada escalonada viva na UI thread — instantânea ao trocar abas (zero flash branco). */
export function useStaggeredEntrance(index: number, enabled = true, replayKey = 0) {
  const reduceMotion = useReduceMotion();
  const { active, enterCount } = useScreenFocus();
  const progress = useSharedValue(reduceMotion || !enabled ? 1 : 0);

  useEffect(() => {
    if (reduceMotion || !enabled) {
      cancelAnimation(progress);
      progress.value = 1;
      return;
    }
    if (!active) {
      // Mantém opacidade pronta ao sair da aba para evitar flash vazio na volta.
      return;
    }
    cancelAnimation(progress);
    const clampedIdx = Math.max(0, Math.min(5, Math.floor(index)));
    const isFirstEnter = enterCount <= 1 && replayKey === 0;
    const delayMs = isFirstEnter ? clampedIdx * 24 : Math.min(clampedIdx * 12, 48);
    progress.value = isFirstEnter ? 0 : 0.88;
    const anim = withTiming(1, {
      duration: isFirstEnter ? 220 : 160,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
    progress.value = delayMs > 0 ? withDelay(delayMs, anim) : anim;
    return () => cancelAnimation(progress);
  }, [index, enabled, reduceMotion, active, enterCount, replayKey, progress]);

  return useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      {
        translateY: interpolate(progress.value, [0, 1], [8, 0], Extrapolation.CLAMP),
      },
      {
        scale: interpolate(progress.value, [0, 1], [0.99, 1], Extrapolation.CLAMP),
      },
    ],
  }));
}

export const StaggerItem: React.FC<{
  index: number;
  enabled?: boolean;
  replayKey?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ index, enabled = true, replayKey = 0, style, children }) => {
  const animStyle = useStaggeredEntrance(index, enabled, replayKey);
  return <Animated.View style={[animStyle, style]}>{children}</Animated.View>;
};

/** Contador numérico exponencial (950ms pt-BR, delay 140ms) reativo ao foco da seção. */
export function useCountUp(
  target: number,
  options?: {
    durationMs?: number;
    decimals?: number;
    enabled?: boolean;
    locale?: string;
    delayMs?: number;
    replayKey?: number;
  }
): string {
  const reduceMotion = useReduceMotion();
  const { active, enterCount } = useScreenFocus();
  const durationMs = options?.durationMs ?? MOTION_DURATIONS.countUp;
  const decimals = options?.decimals ?? 0;
  const enabled = options?.enabled ?? true;
  const locale = options?.locale ?? 'pt-BR';
  const delayMs = options?.delayMs ?? 140;
  const replayKey = options?.replayKey ?? 0;
  const absTarget = Number.isFinite(target) ? Math.abs(target) : 0;

  const [display, setDisplay] = useState<string>(() =>
    formatCountUpValue(reduceMotion || !enabled ? absTarget : 0, decimals, locale)
  );

  useEffect(() => {
    if (reduceMotion || !enabled || !Number.isFinite(target) || absTarget === 0) {
      setDisplay(formatCountUpValue(absTarget, decimals, locale));
      return;
    }
    if (!active) {
      return;
    }
    // Em retornos de aba sem replayKey, exibe o valor final imediatamente (nível Apple: zero jitter).
    if (enterCount > 1 && replayKey === 0) {
      setDisplay(formatCountUpValue(absTarget, decimals, locale));
      return;
    }

    const effDuration = Platform.OS === 'android' ? Math.min(durationMs, 420) : Math.min(durationMs, 560);
    let rafId = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let lastEmit = 0;
    setDisplay(formatCountUpValue(0, decimals, locale));

    const startAnimation = () => {
      const start = Date.now();
      const tick = () => {
        const now = Date.now();
        const elapsed = now - start;
        const p = Math.min(1, elapsed / effDuration);
        // Throttle de 32ms (~30Hz de texto): suave ao olho e metade dos re-renders durante a transição.
        if (p >= 1 || now - lastEmit >= 32) {
          lastEmit = now;
          setDisplay(formatCountUpValue(computeCountUpValue(absTarget, p), decimals, locale));
        }
        if (p < 1) {
          rafId = requestAnimationFrame(tick);
        }
      };
      rafId = requestAnimationFrame(tick);
    };

    const effDelay = Math.min(delayMs, 60);
    if (effDelay > 0) {
      timerId = setTimeout(startAnimation, effDelay);
    } else {
      startAnimation();
    }

    return () => {
      if (timerId !== null) clearTimeout(timerId);
      cancelAnimationFrame(rafId);
    };
  }, [absTarget, target, durationMs, decimals, enabled, locale, delayMs, reduceMotion, active, enterCount, replayKey]);

  return display;
}

export const CountUpText: React.FC<{
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  signed?: boolean;
  privacyHidden?: boolean;
  maskedText?: string;
  delayMs?: number;
  durationMs?: number;
  enabled?: boolean;
  replayKey?: number;
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
}> = ({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  signed = false,
  privacyHidden = false,
  maskedText = 'R$ ••••',
  delayMs = 140,
  durationMs,
  enabled = true,
  replayKey = 0,
  numberOfLines,
  style,
}) => {
  const formatted = useCountUp(value, {
    decimals,
    delayMs,
    durationMs,
    enabled: enabled && !privacyHidden,
    replayKey,
  });

  if (privacyHidden) {
    return (
      <Text style={[{ fontVariant: ['tabular-nums'] }, style]} numberOfLines={numberOfLines}>
        {maskedText}
      </Text>
    );
  }

  const signPrefix = signed ? (value >= 0 ? '+' : '−') : value < 0 ? '−' : '';

  return (
    <Text style={[{ fontVariant: ['tabular-nums'] }, style]} numberOfLines={numberOfLines}>
      {signPrefix}
      {prefix}
      {formatted}
      {suffix}
    </Text>
  );
};

/** Micro-compressão tátil com rebote em mola (UI thread · interrompível). */
export function usePressScale(targetScale = PRESS_SCALE) {
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(1);

  const onPressIn = useCallback(() => {
    if (reduceMotion) return;
    cancelAnimation(scale);
    scale.value = withTiming(targetScale, {
      duration: 85,
      easing: Easing.out(Easing.quad),
    });
  }, [reduceMotion, scale, targetScale]);

  const onPressOut = useCallback(() => {
    if (reduceMotion) return;
    cancelAnimation(scale);
    scale.value = withSpring(1, springs.press);
  }, [reduceMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return { scale, animatedStyle, onPressIn, onPressOut };
}

export const PressableScale: React.FC<
  PressableProps & {
    style?: StyleProp<ViewStyle>;
    containerStyle?: StyleProp<ViewStyle>;
    scaleTo?: number;
    haptic?: 'selection' | 'light' | 'medium' | false;
  }
> = ({ style, containerStyle, scaleTo = PRESS_SCALE, haptic = false, onPress, onPressIn, onPressOut, children, ...rest }) => {
  const press = usePressScale(scaleTo);
  return (
    <Pressable
      {...rest}
      style={containerStyle}
      onPressIn={(e) => {
        press.onPressIn();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        press.onPressOut();
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic === 'selection') void hapticFeedback.selection();
        else if (haptic === 'light') void hapticFeedback.light();
        else if (haptic === 'medium') void hapticFeedback.medium();
        onPress?.(e);
      }}
    >
      <Animated.View style={[style, press.animatedStyle]}>
        {children as React.ReactNode}
      </Animated.View>
    </Pressable>
  );
};
