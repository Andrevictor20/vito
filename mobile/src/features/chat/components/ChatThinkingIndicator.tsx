import React, { useEffect } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../../context/ThemeContext';

/**
 * Micro-ícone de inteligência orgânica (Sparkle) com pulso calmo e contínuo.
 */
function SparkleIcon({ color, size = 14 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z"
        fill={color}
        stroke={color}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * Indicador de pensamento do Vito no Chat (estilo editorial Claude / Gemini).
 * - Sem loops frenéticos de frases mockadas.
 * - Estado sóbrio e contínuo com "Pensando..." discreto.
 * - Onda suave e fluida de 3 pontos com interpolação de escala e translação vertical a 60fps.
 */
const ThinkingDot: React.FC<{ color: string; delay: number }> = ({ color, delay }) => {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }),
          withTiming(0, { duration: 420, easing: Easing.in(Easing.cubic) }),
          withDelay(Math.max(0, 420 - delay), withTiming(0, { duration: 0 }))
        ),
        -1,
        false
      )
    );
    return () => cancelAnimation(progress);
  }, [delay, progress]);

  const dotStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0.35, 1]),
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [0, -4]) },
      { scale: interpolate(progress.value, [0, 1], [0.85, 1.15]) },
    ],
  }));

  return <Animated.View style={[styles.dot, { backgroundColor: color }, dotStyle]} />;
};

export const ChatThinkingIndicator: React.FC = () => {
  const { colors } = useTheme();
  const pulse = useSharedValue(0.7);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.6, { duration: 1000, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
    return () => cancelAnimation(pulse);
  }, [pulse]);

  const sparkleStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [{ scale: pulse.value }],
  }));

  const dotColor = colors.primary || colors.ink;

  return (
    <View
      style={styles.container}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Vito está pensando"
    >
      <Animated.View style={[styles.sparkleWrapper, sparkleStyle]}>
        <SparkleIcon color={dotColor} size={14} />
      </Animated.View>

      <View style={styles.dotsRow}>
        <ThinkingDot color={dotColor} delay={0} />
        <ThinkingDot color={dotColor} delay={160} />
        <ThinkingDot color={dotColor} delay={320} />
      </View>

      <Text
        style={[
          styles.phraseText,
          { color: colors.onSurfaceVariant || colors.muted },
        ]}
      >
        Pensando...
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: 'transparent',
    paddingVertical: 10,
    paddingHorizontal: 2,
    marginTop: 4,
    marginBottom: 8,
  },
  sparkleWrapper: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 12,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  phraseText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 13.5,
    fontWeight: '500',
    letterSpacing: 0.15,
  },
});
