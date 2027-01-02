import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  type KeyboardEvent,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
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
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { createPortal } from 'react-dom';
import { scheduleOnRN } from 'react-native-worklets';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { getSoftShadow } from '../../theme/surfaces';
import { hapticFeedback, springs } from '../../theme/motion';
import { resolveKeyboardHeight } from '../../utils/device/keyboardHeight';
import { PressableScale, useReduceMotion } from '../../theme/vitoMotion';
import { withHexAlpha } from '../../features/finance/utils/financeHelpers';

export interface VitoSheetProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  /** Alça superior de arrastar/fechar (padrão do protótipo). */
  showHandle?: boolean;
}

/**
 * VitoSheet — port fiel do `.sheet2` de Vito-telas-atualizadas.html (L511–L516, L1126–L1130)
 * na UI thread (Reanimated 4 + Gesture Handler Pan para arrastar e fechar).
 *
 * - scrim `rgba(0,0,0,.44)` flat, fade 340ms ease-std;
 * - sheet sobe de `translateY(105%)` para `0` em 460ms ease-q e desce em 300ms ease-in;
 * - raio superior 28px, `max-height: 94%`, superfície flat hairline DS v6;
 * - alça `.hd` (barra 38×4) e botão `.sh-close` circular de 44px;
 * - respeita ReduceMotion e sobe acima do teclado.
 */
export const VitoSheet: React.FC<VitoSheetProps> = ({
  visible,
  onClose,
  children,
  title,
  subtitle,
  showHandle = true,
}) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isTablet = windowWidth >= 600;

  const [mounted, setMounted] = useState(visible);
  const mountedRef = useRef(visible);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const keyboardOpenRef = useRef(false);
  const keyboardHeightRef = useRef(0);

  const progress = useSharedValue(visible ? 1 : 0);
  const scrim = useSharedValue(visible ? 1 : 0);
  const dragY = useSharedValue(0);

  const finishUnmount = useCallback(() => {
    mountedRef.current = false;
    setMounted(false);
  }, []);

  const handleClose = useCallback(() => {
    hapticFeedback.light();
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, handleClose]);

  useEffect(() => {
    if (!visible) {
      keyboardOpenRef.current = false;
      keyboardHeightRef.current = 0;
      setKeyboardHeight(0);
      return;
    }
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = (e: KeyboardEvent) => {
      const h = e?.endCoordinates?.height || 0;
      const resolved = resolveKeyboardHeight(keyboardHeightRef.current, keyboardOpenRef.current, h);
      if (resolved === null) return;
      keyboardHeightRef.current = resolved;
      keyboardOpenRef.current = true;
      setKeyboardHeight(resolved);
    };
    const onHide = () => {
      keyboardHeightRef.current = 0;
      keyboardOpenRef.current = false;
      setKeyboardHeight(0);
    };
    const subShow = Keyboard.addListener(showEvent, onShow);
    const subHide = Keyboard.addListener(hideEvent, onHide);
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, [visible]);

  useEffect(() => {
    cancelAnimation(progress);
    cancelAnimation(scrim);
    cancelAnimation(dragY);

    if (visible) {
      if (!mountedRef.current) {
        progress.value = 0;
        scrim.value = 0;
        dragY.value = 0;
        mountedRef.current = true;
        setMounted(true);
      }
      if (reduceMotion) {
        progress.value = 1;
        scrim.value = 1;
        dragY.value = 0;
        return;
      }
      dragY.value = withSpring(0, springs.fluidSheet);
      progress.value = withSpring(1, springs.fluidSheet);
      scrim.value = withTiming(1, {
        duration: 240,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      });
      return;
    }

    if (!mountedRef.current) return;
    if (reduceMotion || dragY.value >= windowHeight * 0.85) {
      progress.value = 0;
      scrim.value = 0;
      dragY.value = 0;
      finishUnmount();
      return;
    }
    progress.value = withTiming(
      0,
      {
        duration: 200,
        easing: Easing.bezier(0.32, 0.72, 0, 1),
      },
      (finished) => {
        if (finished) {
          dragY.value = 0;
          scheduleOnRN(finishUnmount);
        }
      }
    );
    scrim.value = withTiming(0, {
      duration: 180,
      easing: Easing.bezier(0.32, 0.72, 0, 1),
    });
  }, [visible, reduceMotion, progress, scrim, dragY, windowHeight, finishUnmount]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([8, 9999])
        .failOffsetX([-16, 16])
        .onUpdate((e) => {
          if (e.translationY < 0) {
            const up = Math.abs(e.translationY);
            const dim = Math.max(windowHeight, 480);
            dragY.value = -((up * dim * 0.22) / (dim + 0.55 * up));
          } else {
            dragY.value = e.translationY;
          }
        })
        .onEnd((e) => {
          // Projeção de momentum (d = 0.995) para flicks rápidos fecharem com naturalidade iOS.
          const projectedY = e.translationY + (e.velocityY / 1000) * (0.995 / (1 - 0.995));
          const shouldClose = e.translationY > 100 || projectedY > 220 || e.velocityY > 650;
          if (shouldClose) {
            if (reduceMotion) {
              scheduleOnRN(handleClose);
              return;
            }
            scrim.value = withTiming(0, { duration: 165, easing: Easing.bezier(0.32, 0.72, 0, 1) });
            dragY.value = withSpring(
              windowHeight,
              {
                damping: 30,
                stiffness: 320,
                mass: 0.9,
                overshootClamping: true,
                energyThreshold: 6e-9,
                velocity: e.velocityY,
              },
              (finished) => {
                if (finished) {
                  scheduleOnRN(handleClose);
                }
              }
            );
          } else {
            dragY.value = withSpring(0, { ...springs.fluidSheet, velocity: e.velocityY });
          }
        }),
    [dragY, handleClose, reduceMotion, scrim, windowHeight]
  );

  const scrimAnimatedStyle = useAnimatedStyle(() => {
    const dragFade = interpolate(dragY.value, [0, 260], [1, 0.25], Extrapolation.CLAMP);
    return { opacity: scrim.value * dragFade };
  });

  const sheetAnimatedStyle = useAnimatedStyle(() => {
    const baseY = interpolate(progress.value, [0, 1], [windowHeight, 0], Extrapolation.CLAMP);
    const scale = interpolate(progress.value, [0, 1], [0.975, 1], Extrapolation.CLAMP);
    return {
      transform: [{ translateY: baseY + dragY.value }, { scale }],
    };
  }, [windowHeight]);

  if (!mounted) return null;

  const scrimColor = 'rgba(0, 0, 0, 0.44)';
  const isFloating = keyboardHeight === 0;
  const floatingBottom = Math.max(insets.bottom, 10);
  const handleBg = withHexAlpha(colors.ink, isDark ? 0.28 : 0.18);

  const content = (
    <View style={styles.root} pointerEvents={visible ? 'box-none' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, scrimAnimatedStyle]}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor }]} />
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleClose}
          accessibilityLabel="Fechar painel"
          accessibilityRole="button"
        />
      </Animated.View>

      <Animated.View
        style={[
          styles.sheet,
          isTablet && {
            width: '100%',
            maxWidth: 520,
            alignSelf: 'center',
          },
          isFloating
            ? {
                left: isTablet ? undefined : 8,
                right: isTablet ? undefined : 8,
                bottom: floatingBottom,
                borderRadius: 32,
                maxHeight: windowHeight * 0.9,
              }
            : {
                left: isTablet ? undefined : 0,
                right: isTablet ? undefined : 0,
                bottom: keyboardHeight,
                borderTopLeftRadius: 30,
                borderTopRightRadius: 30,
                maxHeight: windowHeight * 0.92,
              },
          sheetAnimatedStyle,
        ]}
      >
        <View
          style={[
            styles.sheetSurface,
            getSoftShadow(isDark, 'sheet'),
            {
              paddingBottom: isFloating ? 18 : 14,
              backgroundColor: colors.bg,
              borderColor: colors.line,
              borderRadius: isFloating ? 32 : 0,
              borderTopLeftRadius: isFloating ? 32 : 30,
              borderTopRightRadius: isFloating ? 32 : 30,
            },
          ]}
        >
          {showHandle || title || subtitle ? (
            <GestureDetector gesture={panGesture}>
              <View>
                {showHandle ? (
                  <Pressable
                    onPress={handleClose}
                    style={styles.handleHit}
                    accessibilityLabel="Arrastar ou fechar"
                    accessibilityRole="button"
                    hitSlop={8}
                  >
                    <View style={[styles.handleBar, { backgroundColor: handleBg }]} />
                  </Pressable>
                ) : null}

                {title || subtitle ? (
                  <View style={styles.headerRow}>
                    <View style={styles.titleWrap}>
                      {title ? <Text style={[styles.title, { color: colors.onSurface }]}>{title}</Text> : null}
                      {subtitle ? (
                        <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text>
                      ) : null}
                    </View>
                    <PressableScale
                      onPress={handleClose}
                      accessibilityLabel="Fechar"
                      accessibilityRole="button"
                      hitSlop={6}
                    >
                      <View
                        style={[
                          styles.closeBtn,
                          { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line },
                        ]}
                      >
                        <ProtoUiIcon name="close" size={18} color={colors.onSurface} />
                      </View>
                    </PressableScale>
                  </View>
                ) : null}
              </View>
            </GestureDetector>
          ) : null}

          <View style={styles.body}>{children}</View>
        </View>
      </Animated.View>
    </View>
  );

  if (Platform.OS === 'web') {
    const portalNode = (
      <View style={styles.webOverlay} pointerEvents={visible ? 'box-none' : 'none'}>
        {content}
      </View>
    );
    if (typeof document !== 'undefined' && typeof createPortal === 'function') {
      return createPortal(portalNode, document.body);
    }
    return portalNode;
  }

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={handleClose}>
      {content}
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  webOverlay: {
    position: (Platform.OS === 'web' ? 'fixed' : 'absolute') as 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2000,
    overflow: 'hidden',
  },
  sheet: {
    position: 'absolute',
  },
  sheetSurface: {
    paddingTop: 8,
    paddingHorizontal: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  handleHit: {
    minHeight: 18,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleBar: {
    width: 44,
    height: 4.5,
    borderRadius: 3,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 6,
    marginBottom: 14,
  },
  titleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
    letterSpacing: -0.22,
  },
  subtitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    lineHeight: 20,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -2,
  },
  body: {
    flexShrink: 1,
  },
});
