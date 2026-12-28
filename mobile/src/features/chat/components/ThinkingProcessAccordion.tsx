import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { tokens } from '../../../theme/tokens';
import { ChatThinkingIndicator } from './ChatThinkingIndicator';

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
        <Text key={idx} style={{ fontFamily: 'Geist_600SemiBold', color: boldColor }}>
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

/**
 * ThinkingProcessAccordion exibe o raciocínio e as etapas de execução
 * em um visual editorial minimalista (estilo Gemini / Claude / Antigravity):
 * sem cards, sem bordas e sem fundo pesado.
 */
export const ThinkingProcessAccordion: React.FC<ThinkingProcessAccordionProps> = ({
  steps = [],
  reasoning,
  durationSec,
  isStreaming = true,
}) => {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [userToggled, setUserToggled] = useState(false);
  const pulse = useSharedValue(0.65);
  const hasReasoning = Boolean(reasoning && reasoning.trim().length > 0);

  useEffect(() => {
    if (!isStreaming && !userToggled) {
      setExpanded(false);
    }
  }, [isStreaming, userToggled]);

  useEffect(() => {
    cancelAnimation(pulse);
    if (!isStreaming) {
      pulse.value = 0.7;
      return;
    }
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 750, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.4, { duration: 750, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
    return () => cancelAnimation(pulse);
  }, [isStreaming, pulse]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  if (steps.length === 0 && !hasReasoning) {
    return isStreaming ? <ChatThinkingIndicator /> : null;
  }

  const currentStep = steps.length > 0 ? steps[steps.length - 1] : 'Pensando...';
  const summaryParts: string[] = [];
  if (durationSec && durationSec > 0) {
    summaryParts.push(`Pensou por ${durationSec}s`);
  } else if (hasReasoning) {
    summaryParts.push('Mostrar raciocínio');
  }
  if (steps.length > 0) {
    summaryParts.push(`${steps.length} ${steps.length === 1 ? 'etapa' : 'etapas'}`);
  }
  const summaryLabel = summaryParts.join(' · ') || 'Etapas concluídas';

  return (
    <View style={styles.wrapper} collapsable={false}>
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
        <Animated.View style={pulseStyle}>
          <ProtoUiIcon name="auto-awesome" size={14} color={isStreaming ? colors.ink : colors.muted} />
        </Animated.View>
        <Text
          style={[
            styles.headerText,
            { color: isStreaming ? colors.ink : colors.muted },
          ]}
          numberOfLines={1}
        >
          {isStreaming ? currentStep : summaryLabel}
        </Text>
        <ProtoUiIcon
          name={expanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
          size={15}
          color={colors.muted}
        />
      </TouchableOpacity>

      {expanded && (
        <View style={[styles.guideBlock, { borderLeftColor: colors.hairline || colors.line }]} collapsable={false}>
          {hasReasoning && (
            <Text style={[styles.reasoningText, { color: colors.muted }]}>
              {renderFormattedReasoning(reasoning!.trim(), colors.muted, colors.ink)}
            </Text>
          )}
          {steps.map((step, idx) => {
            const isLast = idx === steps.length - 1;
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
  headerText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 13,
    flexShrink: 1,
  },
  guideBlock: {
    marginLeft: 6,
    marginTop: 2,
    marginBottom: 4,
    paddingLeft: 12,
    borderLeftWidth: 1.5,
    gap: 6,
  },
  reasoningText: {
    fontFamily: 'Geist',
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
    fontFamily: 'Geist',
    fontSize: 12.5,
    lineHeight: 18,
  },
  stepTextActive: {
    fontFamily: 'Geist_500Medium',
  },
});
