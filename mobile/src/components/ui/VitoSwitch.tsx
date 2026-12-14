import React, { useEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  ViewStyle,
  StyleProp,
} from 'react-native';
import Animated, {
  Extrapolation,
  cancelAnimation,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback, springs } from '../../theme/motion';
import { useReduceMotion } from '../../theme/useReduceMotion';

export interface VitoSwitchProps {
  value: boolean;
  onValueChange: (val: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Switch customizado (.sw) de 48x28px na UI thread (Reanimated 4) com
 * física elástica Liquid Glass, stretch horizontal ao toque e háptico.
 */
export const VitoSwitch: React.FC<VitoSwitchProps> = ({
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
  style,
}) => {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const progress = useSharedValue(value ? 1 : 0);
  const pressStretch = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(progress);
    if (reduceMotion) {
      progress.value = value ? 1 : 0;
      return;
    }
    progress.value = withSpring(value ? 1 : 0, springs.elasticSwitch);
  }, [value, reduceMotion, progress]);

  const offColor = colors.line;
  const onColor = colors.ink;
  const thumbColor = value ? colors.bg : isDark ? colors.ink : colors.bg;

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [offColor, onColor]),
  }), [offColor, onColor]);

  const thumbStyle = useAnimatedStyle(() => {
    const extraW = interpolate(pressStretch.value, [0, 1], [0, 5], Extrapolation.CLAMP);
    const baseX = interpolate(progress.value, [0, 1], [3, 23], Extrapolation.CLAMP);
    const compensateX = progress.value > 0.5 ? -extraW : 0;
    return {
      width: 22 + extraW,
      transform: [{ translateX: baseX + compensateX }],
    };
  });

  const toggle = () => {
    if (disabled) return;
    void hapticFeedback.selection();
    onValueChange(!value);
  };

  return (
    <Pressable
      onPress={toggle}
      onPressIn={() => {
        if (disabled || reduceMotion) return;
        pressStretch.value = withSpring(1, springs.tactilePress);
      }}
      onPressOut={() => {
        if (reduceMotion) return;
        pressStretch.value = withSpring(0, springs.tactilePress);
      }}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value }}
    >
      <Animated.View
        style={[
          styles.track,
          { opacity: disabled ? 0.4 : 1 },
          trackStyle,
          style,
        ]}
      >
        <Animated.View style={[styles.thumb, { backgroundColor: thumbColor }, thumbStyle]} />
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  track: {
    width: 48,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    padding: 0,
  },
  thumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.24,
    shadowRadius: 3,
    elevation: 2,
  },
});
