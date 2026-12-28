import React, { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTheme } from '../../../context/ThemeContext';

const PARTICLE_COUNT = 12;

interface TaskVfxBurstProps {
  triggerKey: number;
}

const BurstParticle: React.FC<{
  index: number;
  progress: SharedValue<number>;
  color: string;
}> = ({ index, progress, color }) => {
  const angle = (index / PARTICLE_COUNT) * Math.PI * 2;
  const dist = 22 + (index % 3) * 7;
  const targetX = Math.cos(angle) * dist;
  const targetY = Math.sin(angle) * dist;
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.25, 1], [0.95, 0.85, 0], Extrapolation.CLAMP),
    transform: [
      { translateX: interpolate(progress.value, [0, 1], [0, targetX], Extrapolation.CLAMP) },
      { translateY: interpolate(progress.value, [0, 1], [0, targetY], Extrapolation.CLAMP) },
      { scale: interpolate(progress.value, [0, 0.4, 1], [0.5, 1.15, 0.1], Extrapolation.CLAMP) },
    ],
  }));
  return <Animated.View style={[styles.particle, { backgroundColor: color }, animatedStyle]} />;
};

export const TaskVfxBurst: React.FC<TaskVfxBurstProps> = ({ triggerKey }) => {
  const { colors } = useTheme();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (triggerKey <= 0) return;
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!mounted || reduced) return;
        cancelAnimation(progress);
        progress.value = 0;
        progress.value = withTiming(1, {
          duration: 520,
          easing: Easing.out(Easing.cubic),
        });
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
      cancelAnimation(progress);
    };
  }, [triggerKey, progress]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.25, 1], [0.95, 0.85, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.3, 2.2], Extrapolation.CLAMP) }],
  }));

  if (triggerKey <= 0) return null;

  const palette = [colors.purple, colors.acc, colors.blue, colors.orange];

  return (
    <View style={styles.overlay} pointerEvents="none">
      <Animated.View style={[styles.ring, { borderColor: colors.purple }, ringStyle]} />
      {Array.from({ length: PARTICLE_COUNT }).map((_, i) => (
        <BurstParticle key={i} index={i} progress={progress} color={palette[i % palette.length]} />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 20,
    top: 14,
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  ring: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
  },
  particle: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
});
