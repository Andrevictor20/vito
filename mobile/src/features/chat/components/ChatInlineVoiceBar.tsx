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
import { tabularNumbers, tokens } from '../../../theme/tokens';

export interface ChatInlineVoiceBarProps {
  mode?: 'audio' | 'dictation';
  liveFinalText?: string;
  liveInterimText?: string;
  onCancel: () => void;
  onDone: () => void;
}

const BAR_HEIGHTS = [12, 22, 28, 16, 26, 14, 24, 18, 28, 14, 22, 26, 16, 24, 18, 28] as const;

const VoiceWaveBar: React.FC<{
  baseHeight: number;
  delay: number;
  color: string;
  reduceMotion: boolean;
}> = ({ baseHeight, delay, color, reduceMotion }) => {
  const scaleY = useSharedValue(0.32);

  useEffect(() => {
    cancelAnimation(scaleY);
    if (reduceMotion) {
      scaleY.value = 0.6;
      return;
    }
    scaleY.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 360, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.22, { duration: 360, easing: Easing.inOut(Easing.ease) })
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
 * ChatInlineVoiceBar — Paridade 1:1 com #voiceLive + #voiceRow do protótipo:
 * transcrição ao vivo com cursor + ponto pulsante + ondas animadas + timer + Cancelar/Pronto.
 */
export const ChatInlineVoiceBar: React.FC<ChatInlineVoiceBarProps> = ({
  mode = 'audio',
  liveFinalText = '',
  liveInterimText = '',
  onCancel,
  onDone,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [elapsedSec, setElapsedSec] = useState(0);
  const pulseScale = useSharedValue(1);
  const cursorOpacity = useSharedValue(1);

  useEffect(() => {
    setElapsedSec(0);
    const id = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    cancelAnimation(pulseScale);
    cancelAnimation(cursorOpacity);
    if (reduceMotion) {
      pulseScale.value = 1;
      cursorOpacity.value = 1;
      return;
    }
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.35, { duration: 550, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 550, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
    cursorOpacity.value = withRepeat(
      withSequence(withTiming(0.15, { duration: 420 }), withTiming(1, { duration: 420 })),
      -1,
      false
    );
    return () => {
      cancelAnimation(pulseScale);
      cancelAnimation(cursorOpacity);
    };
  }, [cursorOpacity, pulseScale, reduceMotion]);

  const dotAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));
  const cursorAnimStyle = useAnimatedStyle(() => ({
    opacity: cursorOpacity.value,
  }));

  const trimmedFinal = liveFinalText.trim();
  const trimmedInterim = liveInterimText.trim();
  const hasAnyWords = trimmedFinal.length > 0 || trimmedInterim.length > 0;

  return (
    <View style={styles.container} testID="chat-inline-voice-bar">
      <View style={styles.voiceLive} testID="chat-voice-live">
        <Text style={[styles.liveText, { color: hasAnyWords ? colors.ink : colors.muted }]}>
          {trimmedFinal || null}
          {trimmedFinal && trimmedInterim ? ' ' : null}
          {trimmedInterim ? (
            <Text style={[styles.interimText, { color: colors.ink, textDecorationColor: colors.orange }]}>
              {trimmedInterim}
            </Text>
          ) : null}
          {!hasAnyWords ? (mode === 'audio' ? 'Gravando áudio...' : 'Ouvindo você...') : null}
          {' '}
        </Text>
        <Animated.View style={[styles.cursor, { backgroundColor: colors.muted }, cursorAnimStyle]} />
      </View>

      <View style={styles.voiceRow}>
        <Animated.View style={[styles.voiceDot, { backgroundColor: colors.red }, dotAnimStyle]} />

        <View style={styles.waveRow}>
          {BAR_HEIGHTS.map((h, idx) => (
            <VoiceWaveBar
              key={idx}
              baseHeight={h}
              delay={(idx % 8) * 70}
              color={colors.ink}
              reduceMotion={reduceMotion}
            />
          ))}
        </View>

        <Text style={[styles.timerText, tabularNumbers, { color: colors.muted }]}>
          {formatTimer(elapsedSec)}
        </Text>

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

        <TouchableOpacity
          onPress={onDone}
          hitSlop={tokens.hitSlop.sm}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Concluir gravação de voz"
          style={[styles.doneBtn, { backgroundColor: colors.ink }]}
        >
          <Text style={[styles.doneText, { color: colors.onPrimary }]}>
            {mode === 'audio' ? 'Enviar' : 'Pronto'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingTop: 6,
    gap: 6,
  },
  voiceLive: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingTop: 2,
    minHeight: 26,
  },
  liveText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 23,
  },
  interimText: {
    textDecorationLine: 'underline',
    textDecorationStyle: 'dotted',
  },
  cursor: {
    width: 6,
    height: 16,
    borderRadius: 2,
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 2,
    paddingTop: 4,
    minHeight: 46,
  },
  voiceDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    flexShrink: 0,
  },
  textBtn: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  cancelText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
  },
  waveRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
    height: 32,
    overflow: 'hidden',
  },
  waveBar: {
    flex: 1,
    maxWidth: 3,
    borderRadius: 999,
  },
  timerText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
  },
  doneBtn: {
    minHeight: 40,
    paddingHorizontal: 18,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
  },
});
