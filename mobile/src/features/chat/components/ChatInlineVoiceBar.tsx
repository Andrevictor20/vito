import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../../context/ThemeContext';
import { useReduceMotion } from '../../../theme/useReduceMotion';
import { tokens } from '../../../theme/tokens';

export interface ChatInlineVoiceBarProps {
  onCancel: () => void;
  onDone: () => void;
}

const BAR_HEIGHTS = [10, 18, 24, 16, 22, 12, 20, 14] as const;

const VoiceWaveBar: React.FC<{
  baseHeight: number;
  delay: number;
  color: string;
  reduceMotion: boolean;
}> = ({ baseHeight, delay, color, reduceMotion }) => {
  const scaleY = useSharedValue(0.45);

  useEffect(() => {
    cancelAnimation(scaleY);
    if (reduceMotion) {
      scaleY.value = 0.7;
      return;
    }
    scaleY.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 360, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.35, { duration: 360, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        false
      )
    );
    return () => cancelAnimation(scaleY);
  }, [delay, reduceMotion, scaleY]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: scaleY.value }],
  }));

  return (
    <Animated.View
      style={[
        styles.waveBar,
        { height: baseHeight, backgroundColor: color },
        animStyle,
      ]}
    />
  );
};

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * ChatInlineVoiceBar — Barra de voz inline no composer com ondas animadas,
 * timer (`0:02`), botões `Cancelar` e `Pronto`.
 */
export const ChatInlineVoiceBar: React.FC<ChatInlineVoiceBarProps> = ({
  onCancel,
  onDone,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    setElapsedSec(0);
    const id = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line },
      ]}
      testID="chat-inline-voice-bar"
    >
      <TouchableOpacity
        onPress={onCancel}
        hitSlop={tokens.hitSlop.sm}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Cancelar gravação de voz"
        style={styles.textBtn}
      >
        <Text style={[styles.cancelText, { color: colors.muted }]}>Cancelar</Text>
      </TouchableOpacity>

      <View style={styles.center}>
        <View style={styles.waveRow}>
          {BAR_HEIGHTS.map((h, idx) => (
            <VoiceWaveBar
              key={idx}
              baseHeight={h}
              delay={idx * 70}
              color={colors.red}
              reduceMotion={reduceMotion}
            />
          ))}
        </View>
        <Text style={[styles.timerText, { color: colors.ink }]}>
          {formatTimer(elapsedSec)}
        </Text>
      </View>

      <TouchableOpacity
        onPress={onDone}
        hitSlop={tokens.hitSlop.sm}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="Concluir gravação de voz"
        style={[styles.doneBtn, { backgroundColor: colors.ink }]}
      >
        <Text style={[styles.doneText, { color: colors.onPrimary }]}>Pronto</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 10,
  },
  textBtn: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  cancelText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 14,
  },
  center: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 24,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
  },
  timerText: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 13.5,
    fontVariant: ['tabular-nums'],
  },
  doneBtn: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 13.5,
  },
});
