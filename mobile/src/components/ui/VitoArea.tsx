import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback, springs } from '../../theme/motion';
import { useReduceMotion } from '../../theme/useReduceMotion';

export interface VitoAreaProps {
  visible: boolean;
  onBack: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  edgeWidth?: number;
}

const ENTER_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const EXIT_EASING = Easing.bezier(0.32, 0.72, 0, 1);

/**
 * VitoArea — Área em tela inteira com **Voltar Preditivo** da borda esquerda (Plano 08 DS v6).
 * Tracking 1:1 na UI thread, rubber-band no overshoot e handoff de velocidade para o spring `gesto`.
 * Mantém o conteúdo montado até o fim da animação de saída para evitar corte seco na volta.
 */
export const VitoArea: React.FC<VitoAreaProps> = ({
  visible,
  onBack,
  children,
  style,
  edgeWidth = 36,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const { width } = useWindowDimensions();
  const isTablet = width >= 600;
  const [mounted, setMounted] = useState(visible);
  const mountedRef = useRef(visible);
  const translateX = useSharedValue(visible ? 0 : 36);
  const opacity = useSharedValue(visible ? 1 : 0);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);

  const finishUnmount = useCallback(() => {
    mountedRef.current = false;
    setMounted(false);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [visible, onBack]);

  useEffect(() => {
    cancelAnimation(translateX);
    cancelAnimation(opacity);
    cancelAnimation(backdropOpacity);

    if (visible) {
      if (!mountedRef.current) {
        translateX.value = reduceMotion ? 0 : 36;
        opacity.value = reduceMotion ? 1 : 0;
        backdropOpacity.value = reduceMotion ? 1 : 0;
        mountedRef.current = true;
        setMounted(true);
      }
      if (reduceMotion) {
        translateX.value = 0;
        opacity.value = 1;
        backdropOpacity.value = 1;
        return;
      }
      translateX.value = withSpring(0, springs.suave);
      opacity.value = withTiming(1, { duration: 190, easing: ENTER_EASING });
      backdropOpacity.value = withTiming(1, { duration: 190, easing: ENTER_EASING });
      return;
    }

    if (!mountedRef.current) return;
    if (reduceMotion) {
      translateX.value = 0;
      opacity.value = 0;
      backdropOpacity.value = 0;
      finishUnmount();
      return;
    }
    translateX.value = withTiming(Math.min(width, 96), { duration: 180, easing: EXIT_EASING });
    backdropOpacity.value = withTiming(0, { duration: 160, easing: EXIT_EASING });
    opacity.value = withTiming(
      0,
      { duration: 170, easing: EXIT_EASING },
      (finished) => {
        if (finished) {
          scheduleOnRN(finishUnmount);
        }
      },
    );
  }, [visible, width, reduceMotion, translateX, opacity, backdropOpacity, finishUnmount]);

  const triggerBackHaptic = useCallback(() => {
    void hapticFeedback.light();
  }, []);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(Platform.OS !== 'web')
        .activeOffsetX([12, 9999])
        .failOffsetY([-12, 12])
        .onUpdate((e) => {
          if (e.translationX >= 0) {
            translateX.value = e.translationX;
          } else {
            // Rubber-band fórmula Apple/Batuhan: (over * dim * 0.55) / (dim + 0.55 * |over|)
            const absX = Math.abs(e.translationX);
            const dim = Math.max(width, 320);
            translateX.value = -((absX * dim * 0.55) / (dim + 0.55 * absX));
          }
          backdropOpacity.value = interpolate(
            translateX.value,
            [0, width],
            [1, 0],
            Extrapolation.CLAMP
          );
        })
        .onEnd((e) => {
          // Projeção de momentum (d = 0.995, ~0.2s * v) conforme Motion Atlas drag-physics.
          const projectedX = e.translationX + (e.velocityX / 1000) * (0.995 / (1 - 0.995));
          const shouldPop = projectedX > width * 0.38 || e.velocityX > 650;
          if (shouldPop) {
            scheduleOnRN(triggerBackHaptic);
            translateX.value = withSpring(
              width,
              { ...springs.gesto, velocity: e.velocityX },
              (finished) => {
                if (finished) scheduleOnRN(onBack);
              }
            );
            opacity.value = withTiming(0, { duration: 150, easing: EXIT_EASING });
            backdropOpacity.value = withTiming(0, { duration: 150, easing: EXIT_EASING });
          } else {
            translateX.value = withSpring(0, { ...springs.gesto, velocity: e.velocityX });
            opacity.value = withTiming(1, { duration: 150, easing: ENTER_EASING });
            backdropOpacity.value = withTiming(1, { duration: 150, easing: ENTER_EASING });
          }
        }),
    [translateX, opacity, backdropOpacity, width, onBack, triggerBackHaptic]
  );

  const areaStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: translateX.value },
      { scale: interpolate(opacity.value, [0, 1], [0.988, 1], Extrapolation.CLAMP) },
    ],
  }));

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value * 0.35,
  }));

  if (!mounted) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'box-none' : 'none'}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.ink }, scrimStyle]}
      />
      <Animated.View
        style={[
          styles.container,
          { backgroundColor: colors.bg, width: '100%' },
          isTablet && { maxWidth: 520, alignSelf: 'center' },
          areaStyle,
          style,
        ]}
      >
        {children}
        <GestureDetector gesture={pan}>
          <View style={[styles.edgeHit, { width: edgeWidth }]} />
        </GestureDetector>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  edgeHit: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
  },
});
