import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { getSoftShadow } from '../../theme/surfaces';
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
  showCheck?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * VitoOrgControl — Topo de organização único DS v6:
 * - `underline`: divisor hairline inferior, abas horizontais sem corte com sublinhado sólido deslizante.
 * - `segmented`: cápsula externa `surfaceContainerHigh` com thumb ativo deslizante (`withSpring`) e check opcional.
 */
export function VitoOrgControl<T extends string>({
  variant = 'underline',
  options,
  value,
  onChange,
  showCheck = false,
  fullWidth = false,
  style,
}: VitoOrgControlProps<T>) {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const [widths, setWidths] = useState<Record<string, number>>({});
  const indicatorX = useSharedValue(0);
  const indicatorW = useSharedValue(0);

  const activeLayout = useMemo(() => {
    const targetW = widths[value];
    if (!targetW) return null;
    const activeIdx = options.findIndex((o) => o.key === value);
    if (activeIdx < 0) return null;
    const gap = variant === 'underline' ? 20 : 0;
    const basePad = variant === 'underline' ? 4 : 0;
    let offsetX = basePad;
    for (let i = 0; i < activeIdx; i += 1) {
      const prevW = widths[options[i].key];
      if (!prevW) return null;
      offsetX += prevW + gap;
    }
    return { x: offsetX, width: targetW };
  }, [options, value, variant, widths]);

  useEffect(() => {
    if (!activeLayout) return;
    cancelAnimation(indicatorX);
    cancelAnimation(indicatorW);
    if (reduceMotion || indicatorW.value === 0) {
      indicatorX.value = activeLayout.x;
      indicatorW.value = activeLayout.width;
      return;
    }
    indicatorX.value = withSpring(activeLayout.x, springs.snappy);
    indicatorW.value = withSpring(activeLayout.width, springs.snappy);
    return () => {
      cancelAnimation(indicatorX);
      cancelAnimation(indicatorW);
    };
  }, [activeLayout, indicatorX, indicatorW, reduceMotion]);

  const onItemLayout = useCallback((key: string, event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    if (!width) return;
    setWidths((prev) => {
      const cur = prev[key];
      if (cur !== undefined && Math.abs(cur - width) < 0.5) return prev;
      return { ...prev, [key]: width };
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

  if (variant === 'segmented') {
    return (
      <View
        style={[
          styles.segmentedWrap,
          fullWidth && styles.segmentedWrapFull,
          { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.line },
          style,
        ]}
      >
        <View style={[styles.segmentedTrack, fullWidth && styles.segmentedTrackFull]}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.segmentedThumb,
              getSoftShadow(isDark, 'pill'),
              { backgroundColor: colors.surfaceContainerLowest ?? colors.bg, borderColor: colors.line },
              indicatorStyle,
            ]}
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
                style={[styles.segmentedItem, fullWidth && styles.segmentedItemFull]}
              >
                <Text
                  style={[
                    styles.segmentedText,
                    { color: active ? colors.ink : colors.muted },
                  ]}
                  numberOfLines={1}
                >
                  {showCheck && active ? '✓ ' : ''}
                  {opt.label}
                  {typeof opt.badge === 'number' && opt.badge > 0 ? ` (${opt.badge})` : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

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

const styles = StyleSheet.create({
  underlineWrap: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  underlineScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
    paddingHorizontal: 4,
    gap: 20,
  },
  underlineItem: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  underlineText: {
    fontFamily: 'Inter_400Regular', fontSize: 14,
  },
  underlineBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    height: 2,
    borderRadius: 2,
  },
  segmentedWrap: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  segmentedWrapFull: {
    alignSelf: 'stretch',
    width: '100%',
  },
  segmentedTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  segmentedTrackFull: {
    width: '100%',
  },
  segmentedThumb: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  segmentedItem: {
    minHeight: 36,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  segmentedItemFull: {
    flex: 1,
    paddingHorizontal: 6,
  },
  segmentedText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 13,
  },
});
