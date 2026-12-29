import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
import { VitoMascot } from '../../../components/common/VitoMascot';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { tokens } from '../../../theme/tokens';
import { useReduceMotion } from '../../../theme/useReduceMotion';
import { sanitizeReasoningText, translateToolLabelToPtBr } from '../utils/thinkingSanitizer';
import { ChatThinkingIndicator } from './ChatThinkingIndicator';
import { VitoChatReceiptRow } from './VitoChatReceiptRow';

export interface ThinkingProcessAccordionProps {
  steps?: string[];
  reasoning?: string;
  durationSec?: number;
  isStreaming?: boolean;
}

function renderFormattedReasoning(text: string, baseColor: string, boldColor: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <Text key={idx} style={{ fontFamily: 'Inter_600SemiBold', color: boldColor }}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    return (
      <Text key={idx} style={{ color: baseColor }}>
        {part}
      </Text>
    );
  });
}

const PulsingDot: React.FC<{ color: string; delay: number; reduceMotion: boolean }> = ({
  color,
  delay,
  reduceMotion,
}) => {
  const progress = useSharedValue(0.35);

  useEffect(() => {
    cancelAnimation(progress);
    if (reduceMotion) {
      progress.value = 0.7;
      return;
    }
    progress.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }),
          withTiming(0.28, { duration: 420, easing: Easing.in(Easing.cubic) }),
          withDelay(Math.max(0, 320 - delay), withTiming(0.28, { duration: 0 }))
        ),
        -1,
        false
      )
    );
    return () => cancelAnimation(progress);
  }, [delay, progress, reduceMotion]);

  const dotStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: interpolate(progress.value, [0.28, 1], [0.8, 1.1]) }],
  }));

  return <Animated.View style={[styles.pulseDot, { backgroundColor: color }, dotStyle]} />;
};

/**
 * ThinkingProcessAccordion exibe o raciocínio e as etapas de execução
 * em visual editorial minimalista DS v6 (flat hairline).
 */
export const ThinkingProcessAccordion: React.FC<ThinkingProcessAccordionProps> = ({
  steps = [],
  reasoning,
  durationSec,
  isStreaming = true,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [expanded, setExpanded] = useState(false);
  const [userToggled, setUserToggled] = useState(false);
  const shimmer = useSharedValue(0.85);

  const sanitizedReasoning = useMemo(() => sanitizeReasoningText(reasoning), [reasoning]);
  const sanitizedSteps = useMemo(
    () => steps.map((step) => translateToolLabelToPtBr(step)),
    [steps]
  );
  const hasReasoning = Boolean(sanitizedReasoning && sanitizedReasoning.length > 0);
  const hasVisibleSteps = sanitizedSteps.length > 0;

  useEffect(() => {
    if (!isStreaming && !userToggled) {
      setExpanded(false);
    }
  }, [isStreaming, userToggled]);

  useEffect(() => {
    cancelAnimation(shimmer);
    if (!isStreaming || reduceMotion) {
      shimmer.value = 1;
      return;
    }
    shimmer.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 760, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.55, { duration: 760, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
    return () => cancelAnimation(shimmer);
  }, [isStreaming, reduceMotion, shimmer]);

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: shimmer.value,
  }));

  if (!hasVisibleSteps && !hasReasoning) {
    return isStreaming ? <ChatThinkingIndicator /> : null;
  }

  const currentStep = hasVisibleSteps
    ? sanitizedSteps[sanitizedSteps.length - 1]
    : 'Analisando contexto...';
  const summaryParts: string[] = [];
  if (durationSec && durationSec > 0) {
    summaryParts.push(`Pensou por ${durationSec}s`);
  } else if (hasReasoning) {
    summaryParts.push('Mostrar raciocínio');
  }
  if (hasVisibleSteps) {
    summaryParts.push(
      `${sanitizedSteps.length} ${sanitizedSteps.length === 1 ? 'etapa' : 'etapas'}`
    );
  }
  const summaryLabel = summaryParts.join(' · ') || 'Etapas concluídas';

  return (
    <View style={styles.wrapper} collapsable={false}>
      {!isStreaming ? (
        <VitoChatReceiptRow
          summaryLabel={summaryLabel}
          expanded={expanded}
          onPress={() => {
            setUserToggled(true);
            setExpanded((prev) => !prev);
          }}
        />
      ) : (
        <TouchableOpacity
          style={styles.headerRow}
          onPress={() => {
            setUserToggled(true);
            setExpanded((prev) => !prev);
          }}
          hitSlop={tokens.hitSlop.sm}
          activeOpacity={0.65}
          accessibilityRole="button"
          accessibilityLabel="Ver etapas de execução do Vito"
          accessibilityLiveRegion="polite"
        >
          <View style={styles.leadingIndicator}>
            <VitoMascot size={18} state="think" />
          </View>
          <Animated.Text
            style={[
              styles.headerText,
              { color: colors.ink },
              !reduceMotion ? shimmerStyle : null,
            ]}
            numberOfLines={1}
          >
            {currentStep}
          </Animated.Text>
          <View style={styles.dotsRow}>
            <PulsingDot color={colors.muted} delay={0} reduceMotion={reduceMotion} />
            <PulsingDot color={colors.muted} delay={140} reduceMotion={reduceMotion} />
            <PulsingDot color={colors.muted} delay={280} reduceMotion={reduceMotion} />
          </View>
          <ProtoUiIcon
            name={expanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
            size={15}
            color={colors.muted}
          />
        </TouchableOpacity>
      )}

      {expanded && (
        <View style={[styles.guideBlock, { borderLeftColor: colors.line }]} collapsable={false}>
          {hasReasoning && (
            <Text style={[styles.reasoningText, { color: colors.muted }]}>
              {renderFormattedReasoning(sanitizedReasoning!, colors.muted, colors.ink)}
            </Text>
          )}
          {sanitizedSteps.map((step, idx) => {
            const isLast = idx === sanitizedSteps.length - 1;
            const isActive = isStreaming && isLast;
            return (
              <View key={`${step}-${idx}`} style={styles.stepRow}>
                <View style={styles.stepMarker}>
                  {isActive ? (
                    <View style={[styles.activeDot, { backgroundColor: colors.ink }]} />
                  ) : (
                    <ProtoUiIcon name="check" size={11} color={colors.muted} />
                  )}
                </View>
                <Text
                  style={[
                    styles.stepText,
                    { color: isActive ? colors.ink : colors.muted },
                    isActive && styles.stepTextActive,
                  ]}
                >
                  {step}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    alignSelf: 'stretch',
    overflow: 'hidden',
    marginTop: 2,
    marginBottom: 8,
  },
  headerRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingRight: 8,
    backgroundColor: 'transparent',
  },
  leadingIndicator: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    flexShrink: 1,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginLeft: 2,
  },
  pulseDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  guideBlock: {
    marginLeft: 8,
    marginTop: 2,
    marginBottom: 4,
    paddingLeft: 12,
    borderLeftWidth: StyleSheet.hairlineWidth * 2,
    gap: 6,
  },
  reasoningText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: 2,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  stepMarker: {
    width: 12,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  stepText: {
    flex: 1,
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 18,
  },
  stepTextActive: {
    fontFamily: 'Inter_500Medium',
  },
});
