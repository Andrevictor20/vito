import React, { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../../../context/ThemeContext';
import { VitoGlassSurface } from '../../../../components/glass';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../../icons/ProtoUiIcons';
import { tabularNumbers } from '../../../../theme/tokens';
import { AnimatedProgressBar, useReduceMotion } from '../../../../theme/vitoMotion';
import { withHexAlpha } from '../../../finance/utils/financeHelpers';

export {
  SummaryBalanceDonut,
  SummaryInteractiveBars,
  SummaryTrendLineChart,
  type SummaryBarDatum,
} from './SummaryCharts';

export const SummaryHeroCard: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => {
  const { colors, isDark } = useTheme();
  return (
    <VitoGlassSurface variant="card" borderRadius={24} style={[styles.heroCard, style]}>
      <LinearGradient
        pointerEvents="none"
        colors={[
          withHexAlpha(colors.blue, isDark ? 0.18 : 0.13),
          withHexAlpha(colors.purple, isDark ? 0.12 : 0.09),
          'transparent',
        ]}
        locations={[0, 0.65, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </VitoGlassSurface>
  );
};

export const SummaryCard: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => {
  return (
    <VitoGlassSurface variant="card" borderRadius={24} style={[styles.card, style]}>
      {children}
    </VitoGlassSurface>
  );
};

export const SummaryEyebrow: React.FC<{
  label: string;
  icon?: ProtoUiIconName;
  color?: string;
}> = ({ label, icon, color }) => {
  const { colors } = useTheme();
  const fg = color ?? colors.muted;
  return (
    <View style={styles.ebRow}>
      {icon ? <ProtoUiIcon name={icon} size={14} color={fg} /> : null}
      <Text style={[styles.eyebrow, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

export interface SummaryCategoryRow {
  name: string;
  hours: number;
  color: string;
}

export const SummaryCategoryBreakdown: React.FC<{
  items: readonly SummaryCategoryRow[];
  replayKey?: number;
}> = ({ items, replayKey = 0 }) => {
  const { colors } = useTheme();
  const total = items.reduce((sum, i) => sum + i.hours, 0) || 1;
  if (items.length === 0) return null;

  return (
    <View style={styles.catList}>
      {items.map((item, idx) => {
        const sharePct = Math.round((item.hours / total) * 100);
        const barPct = Math.max(4, sharePct);
        return (
          <View key={`${item.name}_${idx}`} style={styles.catRow}>
            <View style={styles.catHeadRow}>
              <View style={styles.catNameRow}>
                <View style={[styles.catDot, { backgroundColor: item.color }]} />
                <Text style={[styles.catName, { color: colors.ink }]} numberOfLines={1}>
                  {item.name}
                </Text>
              </View>
              <Text style={[styles.catVal, tabularNumbers, { color: colors.muted }]} numberOfLines={1}>
                {item.hours.toFixed(1).replace('.', ',')}h · {sharePct}%
              </Text>
            </View>
            <AnimatedProgressBar
              pct={barPct}
              color={item.color}
              trackColor={withHexAlpha(colors.ink, 0.08)}
              height={7}
              delayMs={200 + idx * 100}
              durationMs={900}
              replayKey={replayKey}
            />
          </View>
        );
      })}
    </View>
  );
};

export const SummaryNowIndicator: React.FC<{ leftPct: number }> = ({ leftPct }) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    cancelAnimation(pulse);
    if (reduceMotion) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(
      withSequence(
        withTiming(0.45, { duration: 850, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 850, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
    return () => cancelAnimation(pulse);
  }, [reduceMotion, pulse]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  const clamped = Math.max(2, Math.min(98, leftPct));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.nowMarker,
        { left: `${clamped}%`, backgroundColor: colors.red },
        animStyle,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  heroCard: { width: '100%', borderRadius: 24, padding: 18, overflow: 'hidden' },
  card: { width: '100%', borderRadius: 24, padding: 18 },
  ebRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrow: { fontFamily: 'Geist_500Medium', fontSize: 11.5, letterSpacing: 0.7, textTransform: 'uppercase' },
  catList: { marginTop: 14, gap: 12 },
  catRow: { gap: 6 },
  catHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  catNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  catDot: { width: 9, height: 9, borderRadius: 4.5 },
  catName: { fontFamily: 'Geist_500Medium', fontSize: 13.5 },
  catVal: { fontFamily: 'Geist_500Medium', fontSize: 12.5, flexShrink: 0 },
  nowMarker: { position: 'absolute', top: -4, width: 3, height: 24, borderRadius: 2, marginLeft: -1.5 },
});
