import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../../../context/ThemeContext';
import { pagerSwipeLockBus } from '../../../services/dataSync';
import { MOTION_CURVES, hapticFeedback, springs } from '../../../theme/motion';
import { useReduceMotion } from '../../../theme/vitoMotion';
import { DeckCardItem, DeckDot } from './ChatIdeasDeckCard';
import {
  CAROUSEL_TIMING,
  IDEA_CARDS,
  getCardOffset,
  type IdeaCard,
} from '../utils/chatIdeasDeckMotion';
import {
  CalIcon,
  CheckCircleIcon,
  MailIcon,
  RadarIcon,
  WhatsAppGlyph,
} from '../../../icons/AppGlyphs';

export { IDEA_CARDS, CAROUSEL_TIMING, getCardOffset, type IdeaCard };

interface ChatIdeasDeckProps {
  onUseIdea: (prompt: string) => void;
  disabled?: boolean;
  cards?: IdeaCard[];
}

/**
 * Baralho interativo em leque V com Liquid Glass e física Reanimated 4 na UI thread.
 */
export const ChatIdeasDeck: React.FC<ChatIdeasDeckProps> = ({
  onUseIdea,
  disabled,
  cards = IDEA_CARDS,
}) => {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const n = cards.length;

  const [cur, setCur] = useState(0);
  const unwrappedIndexRef = useRef(0);
  const activeProgress = useSharedValue(0);
  const dragStartProgress = useSharedValue(0);
  const gestureActive = useSharedValue(false);
  const heroEntrance = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      heroEntrance.value = 1;
      return;
    }
    heroEntrance.value = 0;
    const [qx1, qy1, qx2, qy2] = MOTION_CURVES.q;
    heroEntrance.value = withDelay(
      60,
      withTiming(1, { duration: 480, easing: Easing.bezier(qx1, qy1, qx2, qy2) })
    );
    return () => cancelAnimation(heroEntrance);
  }, [reduceMotion, heroEntrance]);

  const lockPager = useCallback((locked: boolean) => {
    pagerSwipeLockBus.notify(locked);
  }, []);

  useEffect(() => {
    return () => {
      pagerSwipeLockBus.notify(false);
    };
  }, []);

  const syncCurFromTarget = useCallback(
    (unwrappedTarget: number) => {
      unwrappedIndexRef.current = unwrappedTarget;
      const mod = ((unwrappedTarget % n) + n) % n;
      setCur(mod);
      void hapticFeedback.selection();
    },
    [n]
  );

  const animateToUnwrapped = useCallback(
    (unwrappedTarget: number, velocity = 0) => {
      syncCurFromTarget(unwrappedTarget);
      cancelAnimation(activeProgress);
      if (reduceMotion) {
        activeProgress.value = unwrappedTarget;
        return;
      }
      activeProgress.value = withSpring(unwrappedTarget, {
        ...springs.pagerSnap,
        velocity,
      });
    },
    [activeProgress, reduceMotion, syncCurFromTarget]
  );

  const stepBy = useCallback(
    (delta: number) => {
      animateToUnwrapped(unwrappedIndexRef.current + delta);
    },
    [animateToUnwrapped]
  );

  const animateToModularIndex = useCallback(
    (targetIdx: number) => {
      const currentMod = ((unwrappedIndexRef.current % n) + n) % n;
      const diff = getCardOffset(targetIdx, currentMod, n);
      if (diff === 0) return;
      animateToUnwrapped(unwrappedIndexRef.current + diff);
    },
    [animateToUnwrapped, n]
  );

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(n > 1)
        .activeOffsetX([-10, 10])
        .failOffsetY([-12, 12])
        .onStart(() => {
          gestureActive.value = true;
          scheduleOnRN(lockPager, true);
          cancelAnimation(activeProgress);
          dragStartProgress.value = activeProgress.value;
        })
        .onUpdate((e) => {
          const delta = Math.max(-1.25, Math.min(1.25, -e.translationX / CAROUSEL_TIMING.dragScalePx));
          activeProgress.value = dragStartProgress.value + delta;
        })
        .onEnd((e) => {
          gestureActive.value = false;
          const startIdx = Math.round(dragStartProgress.value);
          const { translationX: dx, velocityX: vx } = e;
          const isNext = dx < -CAROUSEL_TIMING.swipeThresholdPx || (dx < -10 && vx < -360);
          const isPrev = dx > CAROUSEL_TIMING.swipeThresholdPx || (dx > 10 && vx > 360);
          const target = isNext ? startIdx + 1 : isPrev ? startIdx - 1 : startIdx;
          const velocity = -vx / CAROUSEL_TIMING.dragScalePx;

          if (target !== startIdx) {
            scheduleOnRN(syncCurFromTarget, target);
          }
          activeProgress.value = reduceMotion
            ? target
            : withSpring(target, { ...springs.pagerSnap, velocity });
        })
        .onFinalize(() => {
          scheduleOnRN(lockPager, false);
          if (gestureActive.value) {
            gestureActive.value = false;
            const snap = Math.round(dragStartProgress.value);
            activeProgress.value = reduceMotion
              ? snap
              : withSpring(snap, springs.pagerSnap);
          }
        }),
    [activeProgress, dragStartProgress, gestureActive, lockPager, n, reduceMotion, syncCurFromTarget]
  );

  const getVisualForLayout = (layout: IdeaCard['layout']) => {
    switch (layout) {
      case 'agenda':
        return { accent: colors.blue, chipBg: colors.blueBg, icon: <CalIcon color={colors.blue} /> };
      case 'gmail':
        return { accent: colors.red, chipBg: colors.redBg, icon: <MailIcon color={colors.red} size={20} /> };
      case 'whatsapp':
        return { accent: colors.acc, chipBg: colors.greenBg, icon: <WhatsAppGlyph color={colors.acc} size={22} /> };
      case 'radar':
        return { accent: colors.orange, chipBg: colors.orangeBg, icon: <RadarIcon color={colors.orange} /> };
      case 'task':
      default:
        return { accent: colors.purple, chipBg: colors.purpleBg, icon: <CheckCircleIcon color={colors.purple} /> };
    }
  };

  const heroDeckStyle = useAnimatedStyle(() => ({
    opacity: heroEntrance.value,
    transform: [
      { translateY: interpolate(heroEntrance.value, [0, 1], [14, 0], Extrapolation.CLAMP) },
    ],
  }));

  return (
    <View style={styles.container}>
      <GestureDetector gesture={panGesture}>
        <Animated.View
          style={[
            styles.deckViewport,
            heroDeckStyle,
            Platform.OS === 'web'
              ? ({ touchAction: 'pan-y', userSelect: 'none' } as Record<string, string>)
              : null,
          ]}
        >
          {cards.map((card, i) => {
            const d = getCardOffset(i, cur, n);
            const isCurrent = d === 0;
            const isSide = Math.abs(d) === 1;
            const visual = getVisualForLayout(card.layout);

            return (
              <DeckCardItem
                key={card.id}
                card={card}
                index={i}
                total={n}
                isCurrent={isCurrent}
                isSide={isSide}
                disabled={disabled}
                activeProgress={activeProgress}
                accentHex={visual.accent}
                chipBg={visual.chipBg}
                icon={visual.icon}
                isDark={isDark}
                inkColor={colors.ink}
                mutedColor={colors.muted}
                bgColor={colors.bg}
                borderColor={colors.line}
                tagBg={colors.surfaceContainerLow}
                onUseIdea={onUseIdea}
                onStepSide={stepBy}
              />
            );
          })}
        </Animated.View>
      </GestureDetector>

      <Animated.View style={[styles.dotsWrap, heroDeckStyle]} accessibilityElementsHidden>
        <View
          style={[
            styles.dotsPill,
            {
              backgroundColor: colors.surfaceContainerLow,
              borderColor: colors.line,
              borderWidth: StyleSheet.hairlineWidth,
            },
          ]}
        >
          <View style={styles.dotsRow}>
            {cards.map((card, i) => (
              <DeckDot
                key={card.id}
                index={i}
                active={i === cur}
                activeColor={colors.ink}
                inactiveColor={colors.line}
                reduceMotion={reduceMotion}
                onPress={() => animateToModularIndex(i)}
              />
            ))}
          </View>
        </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 8,
    width: '100%',
  },
  deckViewport: {
    width: '100%',
    maxWidth: 368,
    height: 244,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dotsWrap: {
    marginTop: 10,
    alignItems: 'center',
  },
  dotsPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 8,
  },
});
