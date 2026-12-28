import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback, springs } from '../../theme/motion';
import { useReduceMotion } from '../../theme/useReduceMotion';

export interface VitoOrgOption<T extends string = string> {
  key: T;
  label: string;
  badge?: number;
}

export interface VitoOrgControlProps<T extends string = string> {
  variant?: 'segmented' | 'underline';
  options: ReadonlyArray<VitoOrgOption<T>>;
  value: T;
  onChange: (next: T) => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * VitoOrgControl — Topo de organização único DS v6:
 * - `segmented` (2–3 opções): pílula deslizante com spring `snappy`
 * - `underline` (4–5 opções): abas horizontais sem corte com sublinhado deslizante
 */
export function VitoOrgControl<T extends string>({
  variant = 'segmented',
  options,
  value,
  onChange,
  style,
}: VitoOrgControlProps<T>) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [layouts, setLayouts] = useState<Record<string, { x: number; width: number }>>({});
  const indicatorX = useSharedValue(0);
  const indicatorW = useSharedValue(0);

  const activeLayout = layouts[value];

  useEffect(() => {
    if (!activeLayout) return;
    if (reduceMotion) {
      indicatorX.value = activeLayout.x;
      indicatorW.value = activeLayout.width;
      return;
    }
    indicatorX.value = withSpring(activeLayout.x, springs.snappy);
    indicatorW.value = withSpring(activeLayout.width, springs.snappy);
  }, [activeLayout, indicatorX, indicatorW, reduceMotion]);

  const onItemLayout = useCallback((key: string, event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setLayouts((prev) => {
      const cur = prev[key];
      if (cur && Math.abs(cur.x - x) < 0.5 && Math.abs(cur.width - width) < 0.5) return prev;
      return { ...prev, [key]: { x, width } };
    });
  }, []);

  const handleSelect = useCallback(
    (key: T) => {
      if (key === value) return;
      hapticFeedback.selection();
      onChange(key);
    },
    [value, onChange]
  );

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.value }],
    width: indicatorW.value,
    opacity: indicatorW.value > 0 ? 1 : 0,
  }));

  if (variant === 'underline') {
    return (
      <View style={[styles.underlineWrap, { borderBottomColor: colors.line }, style]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.underlineScroll}
        >
          {options.map((opt) => {
            const active = opt.key === value;
            return (
              <Pressable
                key={opt.key}
                onLayout={(e) => onItemLayout(opt.key, e)}
                onPress={() => handleSelect(opt.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={styles.underlineItem}
              >
                <Text
                  style={[
                    styles.underlineText,
                    { color: active ? colors.ink : colors.muted, fontWeight: active ? '600' : '500' },
                  ]}
                  numberOfLines={1}
                >
                  {opt.label}
                  {typeof opt.badge === 'number' && opt.badge > 0 ? ` (${opt.badge})` : ''}
                </Text>
              </Pressable>
            );
          })}
          <Animated.View
            pointerEvents="none"
            style={[styles.underlineBar, { backgroundColor: colors.ink }, indicatorStyle]}
          />
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.segmentedWrap, { backgroundColor: colors.surfaceContainer }, style]}>
      <Animated.View
        pointerEvents="none"
        style={[styles.segmentedThumb, { backgroundColor: colors.bg }, indicatorStyle]}
      />
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <Pressable
            key={opt.key}
            onLayout={(e) => onItemLayout(opt.key, e)}
            onPress={() => handleSelect(opt.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={styles.segmentedItem}
          >
            <Text
              style={[
                styles.segmentedText,
                { color: active ? colors.ink : colors.muted, fontWeight: active ? '600' : '500' },
              ]}
              numberOfLines={1}
            >
              {opt.label}
              {typeof opt.badge === 'number' && opt.badge > 0 ? ` · ${opt.badge}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segmentedWrap: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 4,
    position: 'relative',
    minHeight: 44,
    alignItems: 'center',
  },
  segmentedThumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 0,
    borderRadius: 999,
  },
  segmentedItem: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 999,
    zIndex: 1,
  },
  segmentedText: {
    fontSize: 13.5,
  },
  underlineWrap: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  underlineScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
    paddingHorizontal: 4,
    gap: 18,
  },
  underlineItem: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  underlineText: {
    fontSize: 14,
  },
  underlineBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    height: 2,
    borderRadius: 2,
  },
});
