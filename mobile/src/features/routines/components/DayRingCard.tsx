import React, { useEffect } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../../../context/ThemeContext';
import { useReduceMotion } from '../../../theme/useReduceMotion';
import { tabularNumbers } from '../../../theme/tokens';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface DayRingCardProps {
  completed: number;
  total: number;
  title?: string;
  subtitle?: string;
  /** 7 valores (0..1) para as barras SEG..DOM; padrão usa o progresso de hoje. */
  weekValues?: number[];
}

const SIZE = 70;
const STROKE = 7;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const WEEK_LABELS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

function clampRatio(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * DayRingCard — bloco flat "Rotinas de hoje" (DS v6):
 * anel X/Y à esquerda, barras verticais SEG..DOM à direita e divisor hairline.
 */
export const DayRingCard: React.FC<DayRingCardProps> = React.memo(({
  completed,
  total,
  title = 'Rotinas de hoje',
  subtitle,
  weekValues,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const safeTotal = Math.max(0, total);
  const ratio = safeTotal > 0 ? clampRatio(completed / safeTotal) : 0;
  const pct = Math.round(ratio * 100);
  const todayIdx = (new Date().getDay() + 6) % 7;

  const progress = useSharedValue(reduceMotion ? ratio : 0);

  useEffect(() => {
    if (reduceMotion) {
      progress.value = ratio;
      return;
    }
    progress.value = withTiming(ratio, {
      duration: 620,
      easing: Easing.bezier(0.2, 0, 0, 1),
    });
  }, [ratio, reduceMotion, progress]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: CIRCUMFERENCE * (1 - progress.value),
  }));

  const resolvedSub =
    subtitle ??
    (safeTotal === 0
      ? 'Nenhuma execução hoje ainda'
      : `${completed} de ${safeTotal} feitas hoje`);

  const bars = WEEK_LABELS.map((_, idx) => {
    if (weekValues && weekValues.length === 7) {
      return clampRatio(weekValues[idx]);
    }
    return idx === todayIdx ? ratio : 0;
  });

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line },
      ]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
    >
      <View style={styles.ringWrap}>
        <Svg width={SIZE} height={SIZE}>
          <Circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            stroke={colors.surfaceContainerHighest}
            strokeWidth={STROKE}
            fill="none"
          />
          <AnimatedCircle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            stroke={colors.acc}
            strokeWidth={STROKE}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={CIRCUMFERENCE}
            animatedProps={animatedProps}
            rotation={Platform.OS === 'web' ? undefined : -90}
            origin={Platform.OS === 'web' ? undefined : `${SIZE / 2}, ${SIZE / 2}`}
            transform={Platform.OS === 'web' ? `rotate(-90 ${SIZE / 2} ${SIZE / 2})` : undefined}
          />
        </Svg>
        <View style={styles.ringCenter}>
          <Text style={[styles.ringValue, tabularNumbers, { color: colors.ink }]}>
            {completed}/{safeTotal}
          </Text>
          <Text style={[styles.ringLabel, { color: colors.muted }]}>hoje</Text>
        </View>
      </View>

      <View style={styles.info}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
            {title}
          </Text>
          <View style={[styles.pill, { backgroundColor: colors.surfaceContainerHigh }]}>
            <Text
              style={[
                styles.pillText,
                tabularNumbers,
                { color: pct > 0 ? colors.acc : colors.muted },
              ]}
            >
              {pct}%
            </Text>
          </View>
        </View>
        <Text style={[styles.subtitle, tabularNumbers, { color: colors.muted }]} numberOfLines={2}>
          {resolvedSub}
        </Text>

        {safeTotal > 0 && (
          <View style={styles.weekStrip}>
            {WEEK_LABELS.map((label, idx) => {
              const isToday = idx === todayIdx;
              const fillPct = Math.round(bars[idx] * 100);
              const todayBorder = bars[idx] > 0 ? colors.acc : colors.line;
              return (
                <View key={label} style={styles.wsDay}>
                  <Text
                    style={[
                      styles.wsLabel,
                      {
                        color: isToday ? colors.ink : colors.muted,
                        fontWeight: isToday ? '700' : '600',
                      },
                    ]}
                  >
                    {label}
                  </Text>
                  <View
                    style={[
                      styles.wsTrack,
                      {
                        backgroundColor: colors.surfaceContainerHighest,
                        borderColor: isToday ? todayBorder : 'transparent',
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.wsFill,
                        { height: `${fillPct}%`, backgroundColor: colors.acc },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 16,
    rowGap: 10,
    padding: 16,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 14,
  },
  ringWrap: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringValue: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 17,
    fontWeight: '700',
  },
  ringLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 10.5,
    fontWeight: '500',
  },
  info: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 8,
  },
  title: {
    flexShrink: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    fontWeight: '600',
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  pillText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 12,
    fontWeight: '700',
  },
  subtitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 5,
  },
  weekStrip: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    marginTop: 12,
  },
  wsDay: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  wsLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    fontWeight: '600',
  },
  wsTrack: {
    width: 10,
    height: 30,
    borderRadius: 5,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  wsFill: {
    width: '100%',
    borderRadius: 4,
  },
});
