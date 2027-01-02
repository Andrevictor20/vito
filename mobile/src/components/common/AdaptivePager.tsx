import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type LayoutChangeEvent, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  type SharedValue,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { MOTION_CURVES, springs } from '../../theme/motion';
import { ScreenFocusProvider } from '../../theme/screenFocusContext';
import { useReduceMotion } from '../../theme/useReduceMotion';
import {
  clampWithRubberBand,
  resolveSwipeTargetIndex,
} from '../../utils/navigation/pagerNavigation';

export interface AdaptivePagerRef {
  setPage: (index: number) => void;
  setPageWithoutAnimation: (index: number) => void;
}

interface AdaptivePagerProps {
  initialPage?: number;
  /** Habilita arrastar horizontalmente entre seções (estilo Instagram/TikTok). */
  scrollEnabled?: boolean;
  onPageSelected?: (position: number) => void;
  /** Progresso contínuo (0..count-1) na UI thread para sincronizar a FloatingTabBar em tempo real. */
  progressSV?: SharedValue<number>;
  children: React.ReactNode[];
  style?: object;
}

const TAB_SLIDE_Y = 0;
const TAB_SLIDE_X = 28;
const TAB_LEAVE_X = 20;

interface PagerPageProps {
  index: number;
  isActive: boolean;
  pageProgress: SharedValue<number>;
  jumpFromIndex: SharedValue<number>;
  jumpToIndex: SharedValue<number>;
  jumpProgress: SharedValue<number>;
  jumpDir: SharedValue<number>;
  widthSV: SharedValue<number>;
  children: React.ReactNode;
}

const PagerPage: React.FC<PagerPageProps> = React.memo(({
  index,
  isActive,
  pageProgress,
  jumpFromIndex,
  jumpToIndex,
  jumpProgress,
  jumpDir,
  widthSV,
  children,
}) => {
  const pageStyle = useAnimatedStyle(() => {
    const width = widthSV.value > 0 ? widthSV.value : 390;
    const jp = jumpProgress.value;

    // Salto não-adjacente via clique na dock (ex.: 0 -> 2): evita expor a página intermediária.
    if (jp < 0.99) {
      const dir = jumpDir.value;
      if (index === jumpToIndex.value) {
        return {
          opacity: interpolate(jp, [0, 0.28, 1], [0, 0.92, 1], Extrapolation.CLAMP),
          zIndex: 3,
          transform: [
            { translateX: interpolate(jp, [0, 1], [dir * TAB_SLIDE_X, 0], Extrapolation.CLAMP) },
            { translateY: interpolate(jp, [0, 1], [TAB_SLIDE_Y, 0], Extrapolation.CLAMP) },
            { scale: interpolate(jp, [0, 1], [0.985, 1], Extrapolation.CLAMP) },
          ],
        };
      }
      if (index === jumpFromIndex.value) {
        return {
          opacity: interpolate(jp, [0, 0.72, 1], [1, 0.15, 0], Extrapolation.CLAMP),
          zIndex: 2,
          transform: [
            { translateX: interpolate(jp, [0, 1], [0, -dir * TAB_LEAVE_X], Extrapolation.CLAMP) },
            { translateY: 0 },
            { scale: interpolate(jp, [0, 1], [1, 0.988], Extrapolation.CLAMP) },
          ],
        };
      }
      return {
        opacity: 0,
        zIndex: -1,
        transform: [{ translateX: width * 2 + 24 }],
      };
    }

    // Trilho contínuo (swipe interativo ou aba adjacente): apenas página atual e vizinha visível.
    const offset = index - pageProgress.value;
    const absOffset = Math.abs(offset);

    if (absOffset >= 0.998) {
      return {
        opacity: 0,
        zIndex: -1,
        transform: [{ translateX: offset > 0 ? width + 16 : -(width + 16) }],
      };
    }

    return {
      opacity: interpolate(absOffset, [0, 0.85, 1], [1, 0.95, 0], Extrapolation.CLAMP),
      zIndex: absOffset < 0.5 ? 2 : 1,
      transform: [
        { translateX: offset * width },
        { scale: interpolate(absOffset, [0, 1], [1, 0.988], Extrapolation.CLAMP) },
      ],
    };
  }, [index]);

  return (
    <Animated.View
      style={[styles.page, Platform.OS === 'web' && styles.webGpuLayer, pageStyle]}
      pointerEvents={isActive ? 'auto' : 'none'}
      accessibilityElementsHidden={!isActive}
      importantForAccessibility={isActive ? 'auto' : 'no-hide-descendants'}
    >
      <ScreenFocusProvider active={isActive}>{children}</ScreenFocusProvider>
    </Animated.View>
  );
});

/**
 * Host de abas contínuo na UI thread (Reanimated 4 + Gesture Handler):
 * - trilho único `pageProgress` sem estado bifurcado (zero flash e zero corte no swipe);
 * - swipes consecutivos rápidos preservam momentum e resistência elástica nas bordas;
 * - saltos não-adjacentes via dock usam `jumpProgress` e nunca expõem abas intermediárias.
 */
export const AdaptivePager = forwardRef<AdaptivePagerRef, AdaptivePagerProps>(
  ({ initialPage = 0, scrollEnabled = true, onPageSelected, progressSV, children, style }, ref) => {
    const reduceMotion = useReduceMotion();
    const { width: windowWidth } = useWindowDimensions();
    const count = React.Children.count(children);
    const [activeIndex, setActiveIndex] = useState(initialPage);
    const [visited, setVisited] = useState<Set<number>>(() => new Set([initialPage]));

    useEffect(() => {
      setVisited((prev) => {
        if (prev.has(activeIndex)) return prev;
        const next = new Set(prev);
        next.add(activeIndex);
        return next;
      });
    }, [activeIndex]);

    // Pré-aquece as demais abas de forma escalonada em segundo plano para eliminar freeze na 1ª troca.
    useEffect(() => {
      if (count <= 1) return;
      const timers: ReturnType<typeof setTimeout>[] = [];
      let step = 0;
      for (let i = 0; i < count; i++) {
        if (i === initialPage) continue;
        step += 1;
        timers.push(
          setTimeout(() => {
            setVisited((prev) => {
              if (prev.has(i)) return prev;
              const next = new Set(prev);
              next.add(i);
              return next;
            });
          }, step * 220)
        );
      }
      return () => {
        timers.forEach((t) => clearTimeout(t));
      };
    }, [count, initialPage]);

    const internalProgress = useSharedValue(initialPage);
    const pageProgress = progressSV ?? internalProgress;
    const dragStartProgress = useSharedValue(initialPage);
    const dragStartIndex = useSharedValue(initialPage);
    const gestureActive = useSharedValue(false);
    const jumpFromIndex = useSharedValue(-1);
    const jumpToIndex = useSharedValue(-1);
    const jumpProgress = useSharedValue(1);
    const jumpDir = useSharedValue(1);
    const widthSV = useSharedValue(windowWidth > 0 ? windowWidth : 390);
    const activeSV = useSharedValue(initialPage);

    useEffect(() => {
      if (windowWidth > 0) {
        widthSV.value = windowWidth;
      }
    }, [windowWidth, widthSV]);

    const activeRef = useRef(initialPage);

    const syncReactActiveIndex = useCallback(
      (nextIndex: number) => {
        if (nextIndex < 0 || nextIndex >= count || nextIndex === activeRef.current) return;
        activeRef.current = nextIndex;
        setVisited((prev) => {
          if (prev.has(nextIndex)) return prev;
          const next = new Set(prev);
          next.add(nextIndex);
          return next;
        });
        setActiveIndex(nextIndex);
        onPageSelected?.(nextIndex);
      },
      [count, onPageSelected]
    );

    const animateTo = useCallback(
      (nextIndex: number, animated: boolean) => {
        const previous = activeRef.current;
        if (nextIndex === previous || nextIndex < 0 || nextIndex >= count) return;

        const delta = Math.abs(nextIndex - previous);
        activeRef.current = nextIndex;
        activeSV.value = nextIndex;
        setVisited((prev) => {
          if (prev.has(nextIndex)) return prev;
          const next = new Set(prev);
          next.add(nextIndex);
          return next;
        });
        setActiveIndex(nextIndex);
        onPageSelected?.(nextIndex);

        cancelAnimation(pageProgress);
        cancelAnimation(jumpProgress);

        if (!animated || reduceMotion) {
          jumpProgress.value = 1;
          pageProgress.value = nextIndex;
          return;
        }

        const easeOutQuint = Easing.bezier(0.22, 1, 0.36, 1);
        if (delta === 1) {
          jumpProgress.value = 1;
          pageProgress.value = withTiming(nextIndex, {
            duration: 260,
            easing: easeOutQuint,
          });
          return;
        }

        jumpFromIndex.value = previous;
        jumpToIndex.value = nextIndex;
        // Na dock, o FAB do Chat fica à direita da aba Você; alinha a direção visual do cross-slide.
        if (previous === count - 1 && nextIndex === 0) {
          jumpDir.value = 1;
        } else if (previous === 0 && nextIndex === count - 1) {
          jumpDir.value = -1;
        } else {
          jumpDir.value = nextIndex > previous ? 1 : -1;
        }
        jumpProgress.value = 0;

        // Anima pageProgress continuamente para a pílula da FloatingTabBar deslizar sem teleporte.
        pageProgress.value = withTiming(nextIndex, {
          duration: 260,
          easing: easeOutQuint,
        });
        jumpProgress.value = withTiming(1, {
          duration: 250,
          easing: easeOutQuint,
        });
      },
      [
        activeSV,
        count,
        jumpDir,
        jumpFromIndex,
        jumpProgress,
        jumpToIndex,
        onPageSelected,
        pageProgress,
        reduceMotion,
      ]
    );

    useImperativeHandle(
      ref,
      () => ({
        setPage: (index: number) => animateTo(index, true),
        setPageWithoutAnimation: (index: number) => animateTo(index, false),
      }),
      [animateTo]
    );

    useEffect(() => {
      if (initialPage >= 0 && initialPage < count && initialPage !== activeRef.current) {
        activeRef.current = initialPage;
        activeSV.value = initialPage;
        jumpProgress.value = 1;
        pageProgress.value = initialPage;
        setActiveIndex(initialPage);
      }
    }, [activeSV, count, initialPage, jumpProgress, pageProgress]);

    const handleLayout = useCallback(
      (e: LayoutChangeEvent) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0) {
          widthSV.value = w;
        }
      },
      [widthSV]
    );

    const panGesture = useMemo(
      () =>
        Gesture.Pan()
          .enabled(scrollEnabled && count > 1 && Platform.OS !== 'web')
          .activeOffsetX([-16, 16])
          .failOffsetY([-12, 12])
          .onStart(() => {
            gestureActive.value = true;
            cancelAnimation(pageProgress);
            cancelAnimation(jumpProgress);
            jumpProgress.value = 1;
            dragStartProgress.value = pageProgress.value;
            dragStartIndex.value = Math.max(0, Math.min(count - 1, Math.round(pageProgress.value)));
          })
          .onUpdate((e) => {
            const width = widthSV.value > 0 ? widthSV.value : 390;
            const raw = dragStartProgress.value - e.translationX / width;
            pageProgress.value = clampWithRubberBand(raw, 0, count - 1);
          })
          .onEnd((e) => {
            gestureActive.value = false;
            const width = widthSV.value > 0 ? widthSV.value : 390;
            const target = resolveSwipeTargetIndex({
              startIndex: dragStartIndex.value,
              currentProgress: pageProgress.value,
              velocityX: e.velocityX,
              pageWidth: width,
              count,
            });
            if (target !== activeSV.value) {
              activeSV.value = target;
              scheduleOnRN(syncReactActiveIndex, target);
            }
            pageProgress.value = reduceMotion
              ? target
              : withSpring(target, {
                  ...springs.pagerSnap,
                  velocity: -e.velocityX / width,
                });
          })
          .onFinalize(() => {
            if (gestureActive.value) {
              gestureActive.value = false;
              pageProgress.value = reduceMotion
                ? activeSV.value
                : withSpring(activeSV.value, springs.pagerSnap);
            }
          }),
      [
        activeSV,
        count,
        dragStartIndex,
        dragStartProgress,
        gestureActive,
        jumpProgress,
        pageProgress,
        reduceMotion,
        scrollEnabled,
        syncReactActiveIndex,
        widthSV,
      ]
    );

    return (
      <GestureDetector gesture={panGesture}>
        <View style={[styles.container, style]} onLayout={handleLayout}>
          {React.Children.map(children, (child, index) => (
            <PagerPage
              key={index}
              index={index}
              isActive={index === activeIndex}
              pageProgress={pageProgress}
              jumpFromIndex={jumpFromIndex}
              jumpToIndex={jumpToIndex}
              jumpProgress={jumpProgress}
              jumpDir={jumpDir}
              widthSV={widthSV}
            >
              {visited.has(index) ? child : null}
            </PagerPage>
          ))}
        </View>
      </GestureDetector>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  page: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  webGpuLayer: {
    ...(Platform.OS === 'web'
      ? ({ willChange: 'transform, opacity', backfaceVisibility: 'hidden' } as object)
      : {}),
  },
});
