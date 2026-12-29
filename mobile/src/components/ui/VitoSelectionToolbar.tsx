import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { motionTiming, springs } from '../../theme/motion';
import { useReduceMotion } from '../../theme/useReduceMotion';

export interface VitoSelectionAction {
  key: string;
  label: string;
  destructive?: boolean;
  onPress: () => void;
}

export interface VitoSelectionToolbarProps {
  visible: boolean;
  selectedCount: number;
  actions: ReadonlyArray<VitoSelectionAction>;
  onClear: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * VitoSelectionToolbar — Toolbar flutuante contextual DS v6 para ações em lote (concluir/adiar/excluir).
 */
export const VitoSelectionToolbar: React.FC<VitoSelectionToolbarProps> = ({
  visible,
  selectedCount,
  actions,
  onClear,
  style,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      progress.value = visible ? 1 : 0;
      return;
    }
    progress.value = visible
      ? withSpring(1, springs.snappy)
      : withTiming(0, { duration: Math.round(180 * motionTiming.exitRatio) });
  }, [visible, reduceMotion, progress]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 20 }, { scale: 0.96 + progress.value * 0.04 }],
  }));

  if (!visible && selectedCount === 0) return null;

  return (
    <Animated.View
      style={[
        styles.bar,
        { backgroundColor: colors.ink, borderColor: colors.line },
        animStyle,
        style,
      ]}
    >
      <Pressable onPress={onClear} accessibilityRole="button" style={styles.countBtn}>
        <Text style={[styles.countText, { color: colors.bg }]}>× {selectedCount}</Text>
      </Pressable>
      <View style={styles.actions}>
        {actions.map((action) => (
          <Pressable
            key={action.key}
            onPress={action.onPress}
            accessibilityRole="button"
            style={({ pressed }) => [styles.actionBtn, { opacity: pressed ? 0.72 : 1 }]}
          >
            <Text
              style={[
                styles.actionText,
                { color: action.destructive ? colors.error : colors.bg },
              ]}
              numberOfLines={1}
            >
              {action.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  countBtn: {
    minHeight: 44,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  countText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 14,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  actionText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 13.5,
    fontWeight: '600',
  },
});
