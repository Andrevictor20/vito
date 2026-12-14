import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  type SharedValue,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { MOTION_CURVES, SCREEN_TRANSITIONS } from '../../theme/motion';
import { ScreenFocusProvider } from '../../theme/screenFocusContext';
import { useReduceMotion } from '../../theme/useReduceMotion';

export interface AdaptivePagerRef {
  setPage: (index: number) => void;
  setPageWithoutAnimation: (index: number) => void;
}

interface AdaptivePagerProps {
  initialPage?: number;
  /** Habilita arrastar horizontalmente entre seções (estilo Instagram/TikTok). */
  scrollEnabled?: boolean;
  onPageSelected?: (position: number) => void;
  children: React.ReactNode[];
  style?: object;
}

const TAB_SLIDE_Y = 8;
const TAB_SLIDE_X = 28;
const TAB_LEAVE_X = 18;
const SWIPE_DISTANCE_RATIO = 0.22;
const SWIPE_VELOCITY_THRESHOLD = 550;
const EDGE_RESISTANCE = 0.22;

interface PagerPageProps {
  index: number;
  activeIndex: number;
  leavingIndex: number | null;
  enter: SharedValue<number>;
  leave: SharedValue<number>;
  direction: SharedValue<number>;
  dragX: SharedValue<number>;
  isDragging: SharedValue<boolean>;
  widthSV: SharedValue<number>;
  leaveToY: number;
  children: React.ReactNode;
}

const PagerPage: React.FC<PagerPageProps> = ({
  index,
  activeIndex,
  leavingIndex,
  enter,
  leave,
  direction,
  dragX,
  isDragging,
  widthSV,
  leaveToY,
  children,
}) => {
  const isActive = index === activeIndex;
  const isLeaving = index === leavingIndex;
  const isPrevNeighbor = index === activeIndex - 1;
  const isNextNeighbor = index === activeIndex + 1;

  const pageStyle = useAnimatedStyle(() => {
    const dx = dragX.value;
    const dragging = isDragging.value || Math.abs(dx) > 0.5;
    const width = widthSV.value > 0 ? widthSV.value : 390;

    if (dragging) {
      if (isActive) {
        return {
          opacity: 1,
          zIndex: 3,
          transform: [{ translateX: dx }],
        };
      }
      if (isPrevNeighbor && dx > 0) {
        return {
          opacity: 1,
          zIndex: 2,
          transform: [{ translateX: dx - width }],
        };
      }
      if (isNextNeighbor && dx < 0) {
        return {
          opacity: 1,
          zIndex: 2,
          transform: [{ translateX: dx + width }],
        };
      }
      return {
        opacity: 0,
        zIndex: 0,
        transform: [{ translateX: 0 }],
      };
    }

    if (isActive) {
      const p = enter.value;
      const dir = direction.value;
      return {
        opacity: interpolate(p, [0, 0.25, 1], [0, 0.85, 1], Extrapolation.CLAMP),
        zIndex: 2,
        transform: [
          {
            translateX: interpolate(p, [0, 1], [dir * TAB_SLIDE_X, 0], Extrapolation.CLAMP),
          },
          {
            translateY: interpolate(p, [0, 1], [TAB_SLIDE_Y, 0], Extrapolation.CLAMP),
          },
          {
            scale: interpolate(p, [0, 1], [0.985, 1], Extrapolation.CLAMP),
          },
        ],
      };
    }

    if (isLeaving) {
      const p = leave.value;
      const dir = direction.value;
      return {
        opacity: p,
        zIndex: 1,
        transform: [
          {
            translateX: interpolate(p, [0, 1], [-dir * TAB_LEAVE_X, 0], Extrapolation.CLAMP),
          },
          {
            translateY: interpolate(p, [0, 1], [leaveToY, 0], Extrapolation.CLAMP),
          },
          {
            scale: interpolate(p, [0, 1], [0.988, 1], Extrapolation.CLAMP),
          },
        ],
      };
    }

    return {
      opacity: 0,
      zIndex: 0,
      transform: [{ translateX: 0 }],
    };
  }, [isActive, isLeaving, isPrevNeighbor, isNextNeighbor, leaveToY]);

  return (
    <Animated.View
      style={[styles.page, pageStyle]}
      pointerEvents={isActive ? 'auto' : 'none'}
      accessibilityElementsHidden={!isActive}
      importantForAccessibility={isActive ? 'auto' : 'no-hide-descendants'}
    >
      <ScreenFocusProvider active={isActive}>{children}</ScreenFocusProvider>
    </Animated.View>
  );
};

/**
 * Host de abas fluido na UI thread (Reanimated 4 + Gesture Handler):
 * - swipe horizontal interativo acompanhando o dedo entre abas adjacentes;
 * - todas as abas permanecem sempre montadas (zero remontagem / zero flash);
 * - transição direcional horizontal acompanhando a ordem das abas na navbar
 *   (slide direcional + micro-escala + fade em --ease-q 340ms);
 * - limpeza de leavingIndex isolada do ciclo de entrada (nunca corta o enter no meio).
 */
export const AdaptivePager = forwardRef<AdaptivePagerRef, AdaptivePagerProps>(
  ({ initialPage = 0, scrollEnabled = true, onPageSelected, children, style }, ref) => {
    const reduceMotion = useReduceMotion();
    const count = React.Children.count(children);
    const [activeIndex, setActiveIndex] = useState(initialPage);
    const [leavingIndex, setLeavingIndex] = useState<number | null>(null);
    const [transitionId, setTransitionId] = useState(0);

    const enter = useSharedValue(1);
    const leave = useSharedValue(0);
    const direction = useSharedValue(1);
    const dragX = useSharedValue(0);
    const isDragging = useSharedValue(false);
    const widthSV = useSharedValue(390);
    const activeSV = useSharedValue(initialPage);

    const activeRef = useRef(initialPage);
    const leavingRef = useRef<number | null>(null);
    const animatedRef = useRef(false);

    const tabSpec = SCREEN_TRANSITIONS.tab;

    const commitSwipePage = useCallback(
      (nextIndex: number) => {
        if (nextIndex < 0 || nextIndex >= count) return;
        activeRef.current = nextIndex;
        activeSV.value = nextIndex;
        animatedRef.current = false;
        leavingRef.current = null;
        setLeavingIndex(null);
        setActiveIndex(nextIndex);
        enter.value = 1;
        leave.value = 0;
        dragX.value = 0;
        isDragging.value = false;
        onPageSelected?.(nextIndex);
      },
      [activeSV, count, dragX, enter, isDragging, leave, onPageSelected]
    );

    const animateTo = useCallback(
      (nextIndex: number, animated: boolean) => {
        const previous = activeRef.current;
        if (nextIndex === previous || nextIndex < 0 || nextIndex >= count) return;

        cancelAnimation(dragX);
        dragX.value = 0;
        isDragging.value = false;

        const shouldAnim = animated && !reduceMotion;
        direction.value = nextIndex > previous ? 1 : -1;
        activeRef.current = nextIndex;
        activeSV.value = nextIndex;
        animatedRef.current = shouldAnim;
        leavingRef.current = shouldAnim ? previous : null;
        setLeavingIndex(shouldAnim ? previous : null);
        setActiveIndex(nextIndex);
        setTransitionId((n) => n + 1);
        onPageSelected?.(nextIndex);
      },
      [activeSV, count, direction, dragX, isDragging, onPageSelected, reduceMotion]
    );

    useEffect(() => {
      if (transitionId === 0) return;
      cancelAnimation(enter);
      cancelAnimation(leave);

      if (!animatedRef.current || reduceMotion || leavingRef.current === null) {
        enter.value = 1;
        leave.value = 0;
        return;
      }

      const [qx1, qy1, qx2, qy2] = MOTION_CURVES.q;
      const [sx1, sy1, sx2, sy2] = MOTION_CURVES.std;

      enter.value = 0;
      leave.value = 1;

      enter.value = withDelay(
        16,
        withTiming(1, {
          duration: 340,
          easing: Easing.bezier(qx1, qy1, qx2, qy2),
        })
      );

      leave.value = withTiming(
        0,
        {
          duration: 210,
          easing: Easing.bezier(sx1, sy1, sx2, sy2),
        },
        (finished) => {
          if (finished) {
            scheduleOnRN(setLeavingIndex, null);
          }
        }
      );

      return () => {
        cancelAnimation(enter);
        cancelAnimation(leave);
      };
    }, [transitionId, reduceMotion, enter, leave]);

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
        animatedRef.current = false;
        leavingRef.current = null;
        setLeavingIndex(null);
        setActiveIndex(initialPage);
      }
    }, [activeSV, count, initialPage]);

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
          .enabled(scrollEnabled && count > 1)
          .activeOffsetX([-18, 18])
          .failOffsetY([-12, 12])
          .onBegin(() => {
            cancelAnimation(dragX);
            isDragging.value = true;
          })
          .onUpdate((e) => {
            const current = activeSV.value;
            const tx = e.translationX;
            const atLeadingEdge = current === 0 && tx > 0;
            const atTrailingEdge = current === count - 1 && tx < 0;
            dragX.value = atLeadingEdge || atTrailingEdge ? tx * EDGE_RESISTANCE : tx;
          })
          .onEnd((e) => {
            const current = activeSV.value;
            const width = widthSV.value > 0 ? widthSV.value : 390;
            const tx = e.translationX;
            const vx = e.velocityX;
            const passedThreshold =
              Math.abs(tx) > width * SWIPE_DISTANCE_RATIO ||
              Math.abs(vx) > SWIPE_VELOCITY_THRESHOLD;

            if (passedThreshold && tx < 0 && current < count - 1) {
              const target = current + 1;
              dragX.value = withTiming(
                -width,
                { duration: reduceMotion ? 0 : 220, easing: Easing.out(Easing.cubic) },
                (finished) => {
                  if (finished) {
                    scheduleOnRN(commitSwipePage, target);
                  }
                }
              );
              return;
            }

            if (passedThreshold && tx > 0 && current > 0) {
              const target = current - 1;
              dragX.value = withTiming(
                width,
                { duration: reduceMotion ? 0 : 220, easing: Easing.out(Easing.cubic) },
                (finished) => {
                  if (finished) {
                    scheduleOnRN(commitSwipePage, target);
                  }
                }
              );
              return;
            }

            dragX.value = withTiming(
              0,
              { duration: reduceMotion ? 0 : 200, easing: Easing.out(Easing.cubic) },
              (finished) => {
                if (finished) {
                  isDragging.value = false;
                }
              }
            );
          })
          .onFinalize(() => {
            if (Math.abs(dragX.value) < 0.5) {
              isDragging.value = false;
            }
          }),
      [activeSV, commitSwipePage, count, dragX, isDragging, reduceMotion, scrollEnabled, widthSV]
    );

    const leaveToY = tabSpec.leaveOffset.y;

    return (
      <GestureDetector gesture={panGesture}>
        <View style={[styles.container, style]} onLayout={handleLayout}>
          {React.Children.map(children, (child, index) => (
            <PagerPage
              key={index}
              index={index}
              activeIndex={activeIndex}
              leavingIndex={leavingIndex}
              enter={enter}
              leave={leave}
              direction={direction}
              dragX={dragX}
              isDragging={isDragging}
              widthSV={widthSV}
              leaveToY={leaveToY}
            >
              {child}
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
});
