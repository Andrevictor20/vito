import React, { useEffect, useState } from 'react';
import { BackHandler, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback, motionTiming, springs } from '../../theme/motion';
import { useReduceMotion } from '../../theme/useReduceMotion';

export interface VitoDialogProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * VitoDialog — AlertDialog M3 DS v6 exclusivo para ações destrutivas ou irreversíveis.
 */
export const VitoDialog: React.FC<VitoDialogProps> = ({
  visible,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!loading) onCancel();
      return true;
    });
    return () => sub.remove();
  }, [visible, loading, onCancel]);

  useEffect(() => {
    cancelAnimation(progress);
    if (visible) {
      if (!mounted) {
        progress.value = 0;
        setMounted(true);
      }
      progress.value = reduceMotion ? 1 : withSpring(1, springs.snappy);
      return;
    }
    if (!mounted) return;
    if (reduceMotion) {
      progress.value = 0;
      setMounted(false);
      return;
    }
    progress.value = withTiming(
      0,
      {
        duration: Math.round(180 * motionTiming.exitRatio),
        easing: Easing.bezier(0.32, 0.72, 0, 1),
      },
      (finished) => {
        if (finished) scheduleOnRN(setMounted, false);
      },
    );
    return () => cancelAnimation(progress);
  }, [visible, mounted, reduceMotion, progress]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.94 + progress.value * 0.06 }],
  }));

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  if (!mounted) return null;

  const confirmBg = destructive ? colors.error : colors.primary;
  const confirmFg = destructive ? colors.onError : colors.onPrimary;

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onCancel}>
      <View style={styles.root} pointerEvents={visible ? 'box-none' : 'none'}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => !loading && onCancel()} />
        </Animated.View>
        <Animated.View
          style={[
            styles.card,
            { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.line },
            cardStyle,
          ]}
        >
          <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
          {message ? <Text style={[styles.message, { color: colors.muted }]}>{message}</Text> : null}
          <View style={styles.actions}>
            <Pressable
              disabled={loading}
              onPress={() => {
                hapticFeedback.light();
                onCancel();
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.btn,
                { backgroundColor: colors.surfaceContainer, opacity: pressed ? 0.78 : 1 },
              ]}
            >
              <Text style={[styles.btnText, { color: colors.ink }]}>{cancelLabel}</Text>
            </Pressable>
            <Pressable
              disabled={loading}
              onPress={() => {
                hapticFeedback.medium();
                onConfirm();
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.btn,
                { backgroundColor: confirmBg, opacity: pressed || loading ? 0.8 : 1 },
              ]}
            >
              <Text style={[styles.btnText, { color: confirmFg }]}>{confirmLabel}</Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  scrim: {
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
    gap: 12,
  },
  title: {
    fontFamily: 'Inter_600SemiBold', fontSize: 18,
    fontWeight: '600',
  },
  message: {
    fontFamily: 'Inter_400Regular', fontSize: 14,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
  },
  btn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 14,
    fontWeight: '600',
  },
});
