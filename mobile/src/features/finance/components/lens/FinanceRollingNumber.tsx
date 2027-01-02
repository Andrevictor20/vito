import React, { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useReduceMotion } from '../../../../theme/useReduceMotion';
import { tabularNumbers } from '../../../../theme/tokens';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

export interface FinanceRollingNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  isPrivacyHidden?: boolean;
  style?: StyleProp<TextStyle>;
  staggerMs?: number;
}

const DigitWheel: React.FC<{
  digit: number;
  lineHeight: number;
  delayMs: number;
  instant: boolean;
  style?: StyleProp<TextStyle>;
}> = ({ digit, lineHeight, delayMs, instant, style }) => {
  const offset = useSharedValue(instant ? -digit * lineHeight : 0);

  useEffect(() => {
    const target = -digit * lineHeight;
    if (instant) {
      offset.value = target;
      return;
    }
    offset.value = withDelay(
      delayMs,
      withTiming(target, {
        duration: 580,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      }),
    );
  }, [digit, lineHeight, delayMs, instant, offset]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.value }],
  }));

  return (
    <View style={{ height: lineHeight, overflow: 'hidden' }}>
      <Animated.View style={animStyle}>
        {DIGITS.map((d) => (
          <Text
            key={d}
            style={[style, tabularNumbers, { height: lineHeight, lineHeight }]}
            allowFontScaling={false}
          >
            {d}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
};

/**
 * FinanceRollingNumber — port nativo (Reanimated) do RollingNumber do clara-finance / odômetro do protótipo.
 * Respeita Reduce Motion e modo privacidade.
 */
export const FinanceRollingNumber: React.FC<FinanceRollingNumberProps> = ({
  value,
  decimals = 2,
  prefix = 'R$ ',
  suffix = '',
  isPrivacyHidden = false,
  style,
  staggerMs = 28,
}) => {
  const reduceMotion = useReduceMotion();
  const flatStyle = StyleSheet.flatten(style) || {};
  const fontSize = flatStyle.fontSize ?? 36;
  const lineHeight = flatStyle.lineHeight ?? Math.round(fontSize * 1.18);

  if (isPrivacyHidden) {
    return (
      <Text style={[style, tabularNumbers]} numberOfLines={1}>
        {`${prefix}••••${suffix}`}
      </Text>
    );
  }

  const safeVal = Number.isFinite(value) ? value : 0;
  const sign = safeVal < 0 ? '−' : '';
  const formatted = Math.abs(safeVal).toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const chars = Array.from(`${sign}${prefix}${formatted}${suffix}`);

  return (
    <View
      style={styles.row}
      accessibilityRole="text"
      accessibilityLabel={`${sign}${prefix}${formatted}${suffix}`}
    >
      {chars.map((char, i) => {
        const fromRight = chars.length - 1 - i;
        const isDigit = char >= '0' && char <= '9';
        if (!isDigit) {
          return (
            <Text
              key={`c-${i}-${char}`}
              style={[style, tabularNumbers, { height: lineHeight, lineHeight }]}
              allowFontScaling={false}
            >
              {char}
            </Text>
          );
        }
        return (
          <DigitWheel
            key={`d-${fromRight}`}
            digit={Number(char)}
            lineHeight={lineHeight}
            delayMs={reduceMotion ? 0 : Math.min(280, fromRight * staggerMs)}
            instant={reduceMotion}
            style={style}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
