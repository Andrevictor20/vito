import React, { useCallback, useEffect, useMemo } from 'react';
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
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback, motionTiming, springs } from '../../theme/motion';
import { useReduceMotion } from '../../theme/useReduceMotion';

export interface VitoAreaProps {
  visible: boolean;
  onBack: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  edgeWidth?: number;
}

/**
 * VitoArea — Área em tela inteira com **Voltar Preditivo** da borda esquerda (Plano 08 DS v6).
 * Tracking 1:1 na UI thread, rubber-band no overshoot e handoff de velocidade para o spring `gesto`.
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
  const translateX = useSharedValue(visible ? 0 : width);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [visible, onBack]);

  useEffect(() => {
    if (visible) {
      if (reduceMotion) {
        translateX.value = 0;
        backdropOpacity.value = 1;
        return;
      }
      translateX.value = width * 0.22;
      backdropOpacity.value = 0;
      translateX.value = withSpring(0, springs.suave);
      backdropOpacity.value = withTiming(1, { duration: 220 });
      return;
    }
    if (reduceMotion) {
      translateX.value = width;
      backdropOpacity.value = 0;
      return;
    }
    translateX.value = withTiming(width, { duration: Math.round(280 * motionTiming.exitRatio) });
    backdropOpacity.value = withTiming(0, { duration: Math.round(240 * motionTiming.exitRatio) });
  }, [visible, width, reduceMotion, translateX, backdropOpacity]);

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
            // Rubber-band left overshoot
            translateX.value = e.translationX * 0.2;
          }
          backdropOpacity.value = interpolate(
            translateX.value,
            [0, width],
            [1, 0],
            Extrapolation.CLAMP
          );
        })
        .onEnd((e) => {
          const shouldPop = e.translationX > width * 0.3 || e.velocityX > 720;
          if (shouldPop) {
            scheduleOnRN(triggerBackHaptic);
            translateX.value = withSpring(
              width,
              { ...springs.gesto, velocity: e.velocityX },
              (finished) => {
                if (finished) scheduleOnRN(onBack);
              }
            );
            backdropOpacity.value = withTiming(0, { duration: 160 });
          } else {
            translateX.value = withSpring(0, { ...springs.gesto, velocity: e.velocityX });
            backdropOpacity.value = withTiming(1, { duration: 160 });
          }
        }),
    [translateX, backdropOpacity, width, onBack, triggerBackHaptic]
  );

  const areaStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value * 0.35,
  }));

  if (!visible) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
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
