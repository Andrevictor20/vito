import React, { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import { useReduceMotion } from '../../theme/useReduceMotion';

export interface VitoMorphLoadingProps {
  size?: number;
  color?: string;
  label?: string;
  step?: number;
  totalSteps?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * VitoMorphLoading — Indicador orgânico DS v6 (rotação + morph de raio) com passo opcional.
 * Respeita `useReduceMotion()`.
 */
export const VitoMorphLoading: React.FC<VitoMorphLoadingProps> = ({
  size = 44,
  color,
  label,
  step,
  totalSteps,
  style,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const tint = color ?? colors.primary;
  const spin = useSharedValue(0);
  const morph = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(spin);
      cancelAnimation(morph);
      spin.value = 0;
      morph.value = 0;
      return;
    }
    spin.value = withRepeat(withTiming(360, { duration: 2400, easing: Easing.linear }), -1, false);
    morph.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.ease) }), -1, true);
    return () => {
      cancelAnimation(spin);
      cancelAnimation(morph);
    };
  }, [reduceMotion, spin, morph]);

  const shapeStyle = useAnimatedStyle(() => {
    const r = size * (0.28 + morph.value * 0.22);
    return {
      width: size,
      height: size,
      borderRadius: r,
      backgroundColor: tint,
      transform: [{ rotate: `${spin.value}deg` }, { scale: 0.92 + morph.value * 0.1 }],
    };
  }, [size, tint]);

  const stepText =
    typeof step === 'number' && typeof totalSteps === 'number' && totalSteps > 0
      ? `Passo ${step} de ${totalSteps}`
      : null;

  return (
    <View style={[styles.morphWrap, style]} accessibilityRole="progressbar" accessibilityLabel={label ?? 'Carregando'}>
      <Animated.View style={shapeStyle} />
      {stepText ? <Text style={[styles.stepText, { color: colors.muted }]}>{stepText}</Text> : null}
      {label ? <Text style={[styles.labelText, { color: colors.ink }]}>{label}</Text> : null}
    </View>
  );
};

export interface VitoWavyBarProps {
  width?: number;
  height?: number;
  color?: string;
  trackColor?: string;
  style?: StyleProp<ViewStyle>;
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * VitoWavyBar — Barra de progresso/carregamento em onda SVG animada via Reanimated 4.
 * Respeita `useReduceMotion()`.
 */
export const VitoWavyBar: React.FC<VitoWavyBarProps> = ({
  width = 180,
  height = 16,
  color,
  trackColor,
  style,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const tint = color ?? colors.primary;
  const track = trackColor ?? colors.surfaceContainerHigh;
  const phase = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(phase);
      phase.value = 0;
      return;
    }
    phase.value = withRepeat(withTiming(Math.PI * 2, { duration: 1400, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(phase);
  }, [reduceMotion, phase]);

  const animatedProps = useAnimatedProps(() => {
    const mid = height / 2;
    const amp = Math.max(2, height * 0.28);
    const segments = 24;
    let d = '';
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const x = t * width;
      const y = mid + Math.sin(t * Math.PI * 4 - phase.value) * amp;
      d += i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return { d };
  }, [width, height]);

  const mid = height / 2;

  return (
    <View style={[styles.wavyWrap, { width, height }, style]} accessibilityRole="progressbar">
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Path d={`M 0 ${mid} L ${width} ${mid}`} stroke={track} strokeWidth={3} strokeLinecap="round" fill="none" />
        <AnimatedPath
          animatedProps={animatedProps}
          stroke={tint}
          strokeWidth={3}
          strokeLinecap="round"
          fill="none"
        />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  morphWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  stepText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 12,
    fontWeight: '600',
  },
  labelText: {
    fontFamily: 'Inter_500Medium', fontSize: 14,
    fontWeight: '500',
  },
  wavyWrap: {
    justifyContent: 'center',
  },
});
