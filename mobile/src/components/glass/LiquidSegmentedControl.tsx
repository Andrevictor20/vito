import React, { useCallback, useEffect, useRef } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback, springs } from '../../theme/motion';
import { useReduceMotion } from '../../theme/useReduceMotion';
import { v5Radii } from '../../theme/tokens';
import { VitoGlassSurface } from './VitoGlassSurface';

export interface SegmentedOption { id: string; label: string; badge?: string | number; }

export interface LiquidSegmentedControlProps {
  options: readonly SegmentedOption[];
  value: string;
  onChange: (id: string) => void;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Controle segmentado estilo Apple Liquid Glass com pílula deslizante única
 * animada na UI thread via `withSpring(springs.liquidTab)`.
 */
export const LiquidSegmentedControl: React.FC<LiquidSegmentedControlProps> = ({
  options, value, onChange, size = 'md', style, testID,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const layoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const readyRef = useRef(false);
  const pillX = useSharedValue(4);
  const pillW = useSharedValue(0);
  const pillOpacity = useSharedValue(0);

  const syncPill = useCallback((id: string, animate: boolean) => {
    const m = layoutsRef.current[id];
    if (!m || m.width <= 0) return;
    if (!readyRef.current || !animate || reduceMotion) {
      readyRef.current = true;
      cancelAnimation(pillX);
      cancelAnimation(pillW);
      pillX.value = m.x;
      pillW.value = m.width;
      pillOpacity.value = 1;
      return;
    }
    pillX.value = withSpring(m.x, springs.liquidTab);
    pillW.value = withSpring(m.width, springs.liquidTab);
    pillOpacity.value = 1;
  }, [pillOpacity, pillW, pillX, reduceMotion]);

  useEffect(() => { syncPill(value, true); }, [value, syncPill]);

  const handleOptionLayout = useCallback((id: string, e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    layoutsRef.current[id] = { x, width };
    if (id === value) syncPill(id, readyRef.current);
  }, [syncPill, value]);

  const pillStyle = useAnimatedStyle(() => ({
    opacity: pillOpacity.value,
    width: pillW.value,
    transform: [{ translateX: pillX.value }],
  }));

  const isSmall = size === 'sm';
  const dense = options.length >= 4;

  return (
    <VitoGlassSurface
      testID={testID}
      variant="pill"
      borderRadius={v5Radii.pill}
      accessibilityRole="tablist"
      style={[styles.track, isSmall && styles.trackSm, style]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.pill,
          isSmall && styles.pillSm,
          {
            backgroundColor: colors.glassActivePillBg,
            borderColor: colors.glassActivePillBorder,
            borderTopColor: colors.glassRimTop,
          },
          pillStyle,
        ]}
      />
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <Pressable
            key={opt.id}
            onLayout={(e) => handleOptionLayout(opt.id, e)}
            onPress={() => {
              if (!active) {
                void hapticFeedback.selection();
                onChange(opt.id);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.option, isSmall && styles.optionSm, dense && styles.optionDense]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
              style={[
                styles.label,
                isSmall && styles.labelSm,
                dense && styles.labelDense,
                { color: active ? colors.ink : colors.muted },
              ]}
            >
              {opt.label}
            </Text>
            {opt.badge !== undefined ? (
              <View style={[styles.badge, { backgroundColor: colors.btn }]}>
                <Text style={[styles.badgeText, { color: active ? colors.ink : colors.muted }]}>{opt.badge}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </VitoGlassSurface>
  );
};

const styles = StyleSheet.create({
  track: { position: 'relative', flexDirection: 'row', alignItems: 'center', padding: 4, borderRadius: v5Radii.pill, gap: 2 },
  trackSm: { padding: 3 },
  pill: {
    position: 'absolute', left: 0, top: 4, bottom: 4,
    borderRadius: v5Radii.pill, borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 2,
  },
  pillSm: { top: 3, bottom: 3 },
  option: { flex: 1, minHeight: 38, borderRadius: v5Radii.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 10 },
  optionSm: { minHeight: 30, paddingHorizontal: 8 },
  optionDense: { paddingHorizontal: 6, gap: 4 },
  label: { fontFamily: 'Geist_500Medium', fontSize: 13.5, fontWeight: '500' },
  labelSm: { fontSize: 12 },
  labelDense: { fontSize: 12.5, letterSpacing: -0.15 },
  badge: { paddingHorizontal: 7, paddingVertical: 1, borderRadius: 9 },
  badgeText: { fontFamily: 'Geist_500Medium', fontSize: 11.5, fontWeight: '500' },
});
