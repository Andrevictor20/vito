import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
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
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { hapticFeedback, springs } from './motion';
import { getSoftShadow, type SoftShadowLevel } from './surfaces';
import { useTheme } from '../context/ThemeContext';
import { useReduceMotion } from './useReduceMotion';

const TACTILE_SPRING = { damping: 24, stiffness: 420, mass: 0.75 };
const BADGE_SPRING = { damping: 14, stiffness: 460, mass: 0.7 };
const PILL_SPRING = springs.dockPill;

export interface TactileCardProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: 'none' | 'light' | 'selection';
  shadow?: SoftShadowLevel | 'none';
  children: React.ReactNode;
}

/**
 * Cartão interativo com micro-compressão tátil em mola na UI thread.
 */
export const TactileCard: React.FC<TactileCardProps> = ({
  style,
  contentStyle,
  scaleTo = 0.978,
  haptic = 'none',
  shadow = 'none',
  onPress,
  onPressIn,
  onPressOut,
  disabled,
  children,
  ...rest
}) => {
  const { isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const shadowStyle = shadow === 'none' ? undefined : getSoftShadow(isDark, shadow);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <Pressable
      disabled={disabled}
      onPressIn={(e) => {
        if (!reduceMotion && !disabled) {
          cancelAnimation(scale);
          cancelAnimation(opacity);
          scale.value = withTiming(scaleTo, { duration: 90, easing: Easing.out(Easing.quad) });
          opacity.value = withTiming(0.92, { duration: 90 });
        }
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reduceMotion) {
          cancelAnimation(scale);
          cancelAnimation(opacity);
          scale.value = withSpring(1, TACTILE_SPRING);
          opacity.value = withTiming(1, { duration: 140 });
        }
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic === 'light') void hapticFeedback.light();
        else if (haptic === 'selection') void hapticFeedback.selection();
        onPress?.(e);
      }}
      style={style}
      {...rest}
    >
      <Animated.View style={[contentStyle, shadowStyle, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  );
};

export interface AnimatedCheckboxProps {
  checked: boolean;
  onToggle: () => void;
  size?: number;
  activeColor: string;
  checkColor: string;
  borderColor: string;
  accessibilityLabel?: string;
}

/**
 * Checkbox com pop elástico e preenchimento suave na UI thread.
 */
export const AnimatedCheckbox: React.FC<AnimatedCheckboxProps> = ({
  checked,
  onToggle,
  size = 22,
  activeColor,
  checkColor,
  borderColor,
  accessibilityLabel = 'Marcar item',
}) => {
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(1);
  const fill = useSharedValue(checked ? 1 : 0);

  useEffect(() => {
    cancelAnimation(fill);
    cancelAnimation(scale);
    if (reduceMotion) {
      fill.value = checked ? 1 : 0;
      scale.value = 1;
      return;
    }
    fill.value = withTiming(checked ? 1 : 0, {
      duration: 180,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
    if (checked) {
      scale.value = withSequence(
        withTiming(0.84, { duration: 70 }),
        withSpring(1, BADGE_SPRING)
      );
    } else {
      scale.value = withSpring(1, TACTILE_SPRING);
    }
  }, [checked, fill, reduceMotion, scale]);

  const boxStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const fillStyle = useAnimatedStyle(() => ({
    opacity: fill.value,
    transform: [{ scale: interpolate(fill.value, [0, 1], [0.55, 1], Extrapolation.CLAMP) }],
  }));

  return (
    <Pressable
      onPress={() => {
        void hapticFeedback.selection();
        onToggle();
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
    >
      <Animated.View
        style={[
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: checked ? 0 : 1.75,
            borderColor,
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          },
          boxStyle,
        ]}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: activeColor, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' },
            fillStyle,
          ]}
        >
          <Svg width={Math.round(size * 0.58)} height={Math.round(size * 0.58)} viewBox="0 0 14 14" fill="none">
            <Path
              d="M2.5 7.2L5.5 10.2L11.5 3.8"
              stroke={checkColor}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
};

export interface AnimatedBadgeProps {
  count: number;
  backgroundColor: string;
  textColor: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

/**
 * Badge numérico com micro-bounce ao incrementar e retração suave ao zerar.
 */
export const AnimatedBadge: React.FC<AnimatedBadgeProps> = ({
  count,
  backgroundColor,
  textColor,
  style,
  textStyle,
}) => {
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(count > 0 ? 1 : 0);

  useEffect(() => {
    cancelAnimation(scale);
    if (reduceMotion) {
      scale.value = count > 0 ? 1 : 0;
      return;
    }
    if (count > 0) {
      scale.value = withSequence(
        withTiming(1.18, { duration: 90, easing: Easing.out(Easing.quad) }),
        withSpring(1, BADGE_SPRING)
      );
    } else {
      scale.value = withTiming(0, { duration: 140, easing: Easing.in(Easing.quad) });
    }
  }, [count, reduceMotion, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: interpolate(scale.value, [0, 0.3, 1], [0, 1, 1], Extrapolation.CLAMP),
  }));

  if (count <= 0) return null;

  return (
    <Animated.View
      style={[
        styles.badge,
        { backgroundColor },
        animStyle,
        style,
      ]}
      pointerEvents="none"
    >
      <Text style={[styles.badgeText, { color: textColor }, textStyle]}>
        {count > 99 ? '99+' : String(count)}
      </Text>
    </Animated.View>
  );
};

export interface AnimatedToastProps {
  message: string;
  backgroundColor: string;
  textColor: string;
  bottomOffset?: number;
}

/**
 * Toast pill flutuante com entrada e saída em mola suave.
 */
export const AnimatedToast: React.FC<AnimatedToastProps> = ({
  message,
  backgroundColor,
  textColor,
  bottomOffset = 28,
}) => {
  const reduceMotion = useReduceMotion();
  const [renderedMsg, setRenderedMsg] = useState(message);
  const progress = useSharedValue(message ? 1 : 0);

  useEffect(() => {
    cancelAnimation(progress);
    if (message) {
      setRenderedMsg(message);
      progress.value = reduceMotion ? 1 : withSpring(1, springs.snappy);
    } else {
      progress.value = reduceMotion
        ? 0
        : withTiming(0, { duration: 160, easing: Easing.bezier(0.32, 0.72, 0, 1) });
    }
  }, [message, progress, reduceMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [14, 0], Extrapolation.CLAMP) },
      { scale: interpolate(progress.value, [0, 1], [0.94, 1], Extrapolation.CLAMP) },
    ],
  }));

  if (!message && !renderedMsg) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.toast,
        { backgroundColor, bottom: bottomOffset },
        getSoftShadow(true, 'floating'),
        animStyle,
      ]}
    >
      <Text style={[styles.toastText, { color: textColor }]}>{renderedMsg}</Text>
    </Animated.View>
  );
};

export interface AnimatedListItemProps {
  index: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Item de lista com entrada escalonada leve e fluida na UI thread.
 */
export const AnimatedListItem: React.FC<AnimatedListItemProps> = ({
  index,
  style,
  children,
}) => {
  const reduceMotion = useReduceMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      progress.value = 1;
      return;
    }
    const clamped = Math.max(0, Math.min(8, index));
    progress.value = withDelay(
      clamped * 28,
      withTiming(1, { duration: 240, easing: Easing.bezier(0.22, 1, 0.36, 1) })
    );
  }, [index, progress, reduceMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [8, 0], Extrapolation.CLAMP) },
    ],
  }));

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
};

export interface PillTabOption<T extends string> {
  id: T;
  label: string;
  count?: number;
}

export interface AnimatedPillTabsProps<T extends string> {
  options: readonly PillTabOption<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  containerColor: string;
  activeColor: string;
  activeTextColor: string;
  inactiveTextColor: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Seletor segmentado pill com indicador deslizante na UI thread.
 */
export function AnimatedPillTabs<T extends string>({
  options,
  activeId,
  onSelect,
  containerColor,
  activeColor,
  activeTextColor,
  inactiveTextColor,
  style,
}: AnimatedPillTabsProps<T>) {
  const reduceMotion = useReduceMotion();
  const [layouts, setLayouts] = useState<Record<string, { x: number; w: number }>>({});
  const indicatorX = useSharedValue(0);
  const indicatorW = useSharedValue(0);
  const indicatorOpacity = useSharedValue(0);

  useEffect(() => {
    const activeLayout = layouts[activeId];
    if (!activeLayout || activeLayout.w <= 0) return;
    if (reduceMotion || indicatorOpacity.value === 0) {
      indicatorX.value = activeLayout.x;
      indicatorW.value = activeLayout.w;
      indicatorOpacity.value = 1;
      return;
    }
    cancelAnimation(indicatorX);
    cancelAnimation(indicatorW);
    indicatorX.value = withSpring(activeLayout.x, PILL_SPRING);
    indicatorW.value = withSpring(activeLayout.w, PILL_SPRING);
    indicatorOpacity.value = 1;
  }, [activeId, indicatorOpacity, indicatorW, indicatorX, layouts, reduceMotion]);

  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: indicatorOpacity.value,
    width: indicatorW.value,
    transform: [{ translateX: indicatorX.value }],
  }));

  const handleLayout = (id: string) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    setLayouts((prev) => {
      const cur = prev[id];
      if (cur && Math.abs(cur.x - x) < 0.5 && Math.abs(cur.w - width) < 0.5) return prev;
      return { ...prev, [id]: { x, w: width } };
    });
  };

  return (
    <View style={[styles.pillRow, { backgroundColor: containerColor }, style]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.pillIndicator,
          { backgroundColor: activeColor },
          getSoftShadow(false, 'pill'),
          indicatorStyle,
        ]}
      />
      {options.map((opt) => {
        const active = opt.id === activeId;
        return (
          <Pressable
            key={opt.id}
            onLayout={handleLayout(opt.id)}
            onPress={() => {
              void hapticFeedback.selection();
              onSelect(opt.id);
            }}
            style={styles.pillItem}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <Text
              style={[
                styles.pillLabel,
                { color: active ? activeTextColor : inactiveTextColor },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
            {typeof opt.count === 'number' && opt.count > 0 && (
              <Text
                style={[
                  styles.pillCount,
                  { color: active ? activeTextColor : inactiveTextColor, opacity: active ? 0.85 : 0.65 },
                ]}
              >
                {opt.count}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export interface SubTabTransitionProps {
  tabKey: string;
  direction?: 1 | -1;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Transição horizontal suave e direcional (cross-fade + 10px + micro-scale) ao alternar sub-abas.
 */
export const SubTabTransition: React.FC<SubTabTransitionProps> = ({
  tabKey,
  direction = 1,
  style,
  children,
}) => {
  const reduceMotion = useReduceMotion();
  const progress = useSharedValue(1);
  const dirSV = useSharedValue(direction);

  useEffect(() => {
    dirSV.value = direction;
    cancelAnimation(progress);
    if (reduceMotion) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, {
      duration: 195,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
  }, [tabKey, direction, dirSV, progress, reduceMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      {
        translateX: interpolate(
          progress.value,
          [0, 1],
          [dirSV.value * 10, 0],
          Extrapolation.CLAMP,
        ),
      },
      {
        scale: interpolate(progress.value, [0, 1], [0.992, 1], Extrapolation.CLAMP),
      },
    ],
  }));

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
};

const styles = StyleSheet.create({
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
    fontVariant: ['tabular-nums'],
  },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    zIndex: 50,
  },
  toastText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    padding: 3,
    position: 'relative',
  },
  pillIndicator: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 0,
    borderRadius: 999,
  },
  pillItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    zIndex: 1,
  },
  pillLabel: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12.5,
  },
  pillCount: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
});
