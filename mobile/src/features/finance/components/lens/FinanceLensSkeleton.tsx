import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../../../context/ThemeContext';
import { useReduceMotion } from '../../../../theme/useReduceMotion';

/**
 * FinanceLensSkeleton — skeleton shimmer suave para carregamento inicial
 * e atualização da área de Finanças.
 */
export const FinanceLensSkeleton: React.FC = () => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const pulse = useSharedValue(0.45);

  useEffect(() => {
    if (reduceMotion) {
      pulse.value = 0.65;
      return;
    }
    pulse.value = withRepeat(
      withTiming(0.9, { duration: 750, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [reduceMotion, pulse]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  const blockBg = { backgroundColor: colors.surfaceContainerHighest };

  return (
    <Animated.View style={[styles.wrap, animStyle]} accessibilityLabel="Carregando finanças">
      <View style={[styles.hero, blockBg]} />
      <View style={styles.row}>
        <View style={[styles.pill, blockBg]} />
        <View style={[styles.pill, blockBg]} />
      </View>
      <View style={[styles.card, blockBg]} />
      <View style={[styles.cardShort, blockBg]} />
      <View style={[styles.line, blockBg]} />
      <View style={[styles.line, blockBg]} />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 14, paddingTop: 6 },
  hero: { height: 158, borderRadius: 24 },
  row: { flexDirection: 'row', gap: 10 },
  pill: { flex: 1, height: 48, borderRadius: 20 },
  card: { height: 132, borderRadius: 20 },
  cardShort: { height: 96, borderRadius: 20 },
  line: { height: 52, borderRadius: 14 },
});
