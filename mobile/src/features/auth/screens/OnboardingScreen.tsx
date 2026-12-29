import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { scheduleOnRN } from 'react-native-worklets'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../../context/ThemeContext'
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons'
import { loginPalette } from '../utils/loginPalette'
import { MOTION_CURVES, hapticFeedback, springs } from '../../../theme/motion'
import { PressableScale } from '../../../theme/vitoMotion'
import { MascotVectorRig } from '../../../components/mascot/MascotVectorRig'
import { useResponsiveLayout } from '../../../utils/device/responsiveLayout'
import {
  clampWithRubberBand,
  resolveSwipeTargetIndex,
} from '../../../utils/navigation/pagerNavigation'
import {
  ONBOARDING_OUT_MS,
  ONBOARDING_SWIPE_THRESHOLD,
  ONBOARDING_TEXT_MS,
  ONBOARDING_TRACK_MS,
} from '../utils/onboardingMotion'
import { ONBOARDING_SLIDES } from '../utils/onboardingSlides'
import { plano05Api } from '../../../services/plano05Api'
import { api } from '../../../services/api'
import {
  OB_ANCHOR,
  OnboardingProgressSeg,
  OnboardingSlideSlot,
  OnboardingWashLayer,
  onboardingStyles as styles,
} from './OnboardingScreen.parts'

export { ONBOARDING_SLIDES, type OnboardingSlide } from '../utils/onboardingSlides'

export interface OnboardingScreenProps {
  onComplete: () => void
}

/**
 * OnboardingScreen (#onb) — paridade 1:1 com o protótipo Vito reorganizado:
 * 5 cenas com parallax contínuo Reanimated 4 + Gesture.Pan e mascote herói viajando pelos pontos de ancoragem.
 */
export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({ onComplete }) => {
  const { isDark, colors } = useTheme()
  const palette = loginPalette(isDark)
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const layout = useResponsiveLayout()

  const [index, setIndex] = useState(0)
  const [reduceMotion, setReduceMotion] = useState(false)
  const [stageWidth, setStageWidth] = useState(width > 0 ? Math.max(260, width - 48) : 320)
  const [mascotPulse, setMascotPulse] = useState(0)
  const indexRef = useRef(0)

  const slideCount = ONBOARDING_SLIDES.length
  const last = slideCount - 1
  const isLast = index === last
  const currentSlide = ONBOARDING_SLIDES[index] ?? ONBOARDING_SLIDES[0]

  const slideProgress = useSharedValue(0)
  const dragStartProgress = useSharedValue(0)
  const dragStartIndex = useSharedValue(0)
  const gestureActive = useSharedValue(false)
  const activeSV = useSharedValue(0)
  const stageWidthSV = useSharedValue(stageWidth)
  const mascotReactScale = useSharedValue(1)
  const outV = useSharedValue(0)

  const washColors = useMemo(() => [
    [palette.purpleBg, 'transparent'] as const,
    [palette.blueBg, 'transparent'] as const,
    [palette.finBg, 'transparent'] as const,
    [palette.greenBg, 'transparent'] as const,
    [palette.purpleBg, 'transparent'] as const,
  ], [palette])

  useEffect(() => {
    if (stageWidth > 0) stageWidthSV.value = stageWidth
  }, [stageWidth, stageWidthSV])

  useEffect(() => {
    let alive = true
    AccessibilityInfo.isReduceMotionEnabled()
      .then((rm) => {
        if (alive) setReduceMotion(rm)
      })
      .catch(() => undefined)
    return () => { alive = false }
  }, [])

  const syncSlideIndex = useCallback((nextIndex: number) => {
    if (nextIndex === indexRef.current) return
    void hapticFeedback.selection()
    indexRef.current = nextIndex
    setIndex(nextIndex)
  }, [])

  const goToSlide = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(last, next))
    const prev = indexRef.current
    if (clamped !== prev) void hapticFeedback.selection()
    indexRef.current = clamped
    activeSV.value = clamped
    setIndex(clamped)
    cancelAnimation(slideProgress)
    if (reduceMotion) {
      slideProgress.value = clamped
      return
    }
    if (Math.abs(clamped - prev) > 1) {
      const [qx1, qy1, qx2, qy2] = MOTION_CURVES.q
      slideProgress.value = withTiming(clamped, {
        duration: Math.min(ONBOARDING_TRACK_MS, Math.max(ONBOARDING_TEXT_MS - 180, 360)),
        easing: Easing.bezier(qx1, qy1, qx2, qy2),
      })
    } else {
      slideProgress.value = withSpring(clamped, springs.pagerSnap)
    }
  }, [activeSV, last, reduceMotion, slideProgress])

  const finish = useCallback(() => {
    if (api.getToken()) {
      void plano05Api.runOnboardingBootstrapScan().catch(() => {})
    }
    if (reduceMotion) {
      outV.value = 1
      onComplete()
      return
    }
    const [sx1, sy1, sx2, sy2] = MOTION_CURVES.std
    outV.value = withTiming(
      1,
      { duration: ONBOARDING_OUT_MS, easing: Easing.bezier(sx1, sy1, sx2, sy2) },
      (finished) => { if (finished) scheduleOnRN(onComplete) },
    )
  }, [outV, reduceMotion, onComplete])

  const handleNext = useCallback(() => {
    void hapticFeedback.light()
    if (indexRef.current >= last) finish()
    else goToSlide(indexRef.current + 1)
  }, [last, finish, goToSlide])

  const handleMascotTap = useCallback(() => {
    void hapticFeedback.selection()
    setMascotPulse((p) => p + 1)
    if (reduceMotion) return
    mascotReactScale.value = withSequence(
      withTiming(1.1, { duration: 110 }),
      withSpring(1, springs.snappy),
    )
  }, [mascotReactScale, reduceMotion])

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-14, 14])
        .failOffsetY([-12, 12])
        .onStart(() => {
          gestureActive.value = true
          cancelAnimation(slideProgress)
          dragStartProgress.value = slideProgress.value
          dragStartIndex.value = Math.max(0, Math.min(last, Math.round(slideProgress.value)))
        })
        .onUpdate((e) => {
          const w = stageWidthSV.value > 0 ? stageWidthSV.value : 320
          slideProgress.value = clampWithRubberBand(dragStartProgress.value - e.translationX / w, 0, last)
        })
        .onEnd((e) => {
          gestureActive.value = false
          const w = stageWidthSV.value > 0 ? stageWidthSV.value : 320
          const target = resolveSwipeTargetIndex({
            startIndex: dragStartIndex.value,
            currentProgress: slideProgress.value,
            velocityX: e.velocityX,
            pageWidth: w,
            count: slideCount,
            distanceThreshold: Math.min(0.24, ONBOARDING_SWIPE_THRESHOLD / w),
            velocityThreshold: 450,
          })
          if (target !== activeSV.value) {
            activeSV.value = target
            scheduleOnRN(syncSlideIndex, target)
          }
          slideProgress.value = reduceMotion
            ? target
            : withSpring(target, { ...springs.pagerSnap, velocity: -e.velocityX / w })
        })
        .onFinalize(() => {
          if (gestureActive.value) {
            gestureActive.value = false
            slideProgress.value = reduceMotion ? activeSV.value : withSpring(activeSV.value, springs.pagerSnap)
          }
        }),
    [activeSV, dragStartIndex, dragStartProgress, gestureActive, last, reduceMotion, slideCount, slideProgress, stageWidthSV, syncSlideIndex],
  )

  const mascotSize = layout.isCompact ? 112 : 126
  const mascotHeroStyle = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(4, slideProgress.value))
    const lo = Math.floor(p)
    const hi = Math.min(4, lo + 1)
    const rawT = p - lo
    const t = rawT * rawT * (3 - 2 * rawT)
    const ax = lo === 0 ? 0.25 : lo === 1 ? 0.76 : lo === 2 ? 0.23 : lo === 3 ? 0.78 : 0.50
    const bx = hi === 0 ? 0.25 : hi === 1 ? 0.76 : hi === 2 ? 0.23 : hi === 3 ? 0.78 : 0.50
    const ay = lo === 0 ? 90 : lo === 1 ? 26 : lo === 2 ? 22 : lo === 3 ? 20 : 12
    const by = hi === 0 ? 90 : hi === 1 ? 26 : hi === 2 ? 22 : hi === 3 ? 20 : 12
    const as = lo === 0 ? 1.08 : lo === 1 ? 0.84 : lo === 2 ? 0.88 : lo === 3 ? 0.82 : 0.94
    const bs = hi === 0 ? 1.08 : hi === 1 ? 0.84 : hi === 2 ? 0.88 : hi === 3 ? 0.82 : 0.94
    const ar = lo === 0 ? -3 : lo === 1 ? 4 : lo === 2 ? -4 : lo === 3 ? 3 : 0
    const br = hi === 0 ? -3 : hi === 1 ? 4 : hi === 2 ? -4 : hi === 3 ? 3 : 0

    const w = stageWidthSV.value > 0 ? stageWidthSV.value : 320
    const arc = Math.sin(t * Math.PI) * -14
    const x = (ax + (bx - ax) * t) * w - mascotSize / 2
    const y = ay + (by - ay) * t + arc
    const sc = (as + (bs - as) * t) * mascotReactScale.value
    const rot = ar + (br - ar) * t
    return {
      transform: [{ translateX: x }, { translateY: y }, { rotate: `${rot}deg` }, { scale: sc }],
    }
  })

  const rootExitStyle = useAnimatedStyle(() => ({
    opacity: interpolate(outV.value, [0, 1], [1, 0], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(outV.value, [0, 1], [0, -18], Extrapolation.CLAMP) },
      { scale: interpolate(outV.value, [0, 1], [1, 0.985], Extrapolation.CLAMP) },
    ],
  }))

  const contentWidthStyle = layout.isTablet ? { maxWidth: 520, width: '100%' as const, alignSelf: 'center' as const } : undefined
  const flipSpeech = OB_ANCHOR[index].x > 0.55

  return (
    <Animated.View
      testID="vonb"
      style={[
        styles.root,
        {
          backgroundColor: palette.bg,
          paddingTop: Math.max(insets.top, 14),
          paddingBottom: Math.max(insets.bottom, 16),
          paddingHorizontal: Math.max(layout.gutter, 22),
        },
        rootExitStyle,
      ]}
    >
      <View style={styles.washWrap} pointerEvents="none">
        {washColors.map((pair, wIdx) => (
          <OnboardingWashLayer
            key={wIdx}
            idx={wIdx}
            pair={pair}
            isDark={isDark}
            slideProgress={slideProgress}
          />
        ))}
      </View>

      <View style={[styles.topbar, contentWidthStyle]}>
        <Text style={[styles.brandName, { color: palette.ink }]}>vito</Text>
        <PressableScale
          testID="ob-skip"
          onPress={() => {
            void hapticFeedback.light()
            finish()
          }}
          accessibilityRole="button"
          accessibilityLabel={isLast ? 'Entrar' : 'Pular introdução'}
        >
          <View style={[styles.skipPill, { backgroundColor: palette.surf, borderColor: palette.line }]}>
            <Text style={[styles.skipText, { color: palette.ink }]}>{isLast ? 'Entrar' : 'Pular'}</Text>
          </View>
        </PressableScale>
      </View>

      <View style={[styles.progRow, contentWidthStyle]}>
        <View style={styles.segRow}>
          {ONBOARDING_SLIDES.map((slide, idx) => (
            <OnboardingProgressSeg
              key={slide.id}
              idx={idx}
              slideProgress={slideProgress}
              trackColor={palette.line}
              fillColor={palette.ink}
            />
          ))}
        </View>
        <Text style={[styles.stepLabel, { color: palette.muted }]}>{`${index + 1} de 5`}</Text>
      </View>

      <GestureDetector gesture={panGesture}>
        <View
          style={[styles.stage, contentWidthStyle]}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width
            if (w > 0 && Math.abs(w - stageWidth) > 1) setStageWidth(w)
          }}
        >
          {ONBOARDING_SLIDES.map((slide, idx) => (
            <OnboardingSlideSlot
              key={slide.id}
              slide={slide}
              idx={idx}
              active={idx === index}
              reduceMotion={reduceMotion}
              compact={layout.isCompact}
              maxCopyWidth={layout.isTablet ? 460 : undefined}
              stageWidthSV={stageWidthSV}
              slideProgress={slideProgress}
              palette={palette}
            />
          ))}

          <Animated.View style={[styles.mascotHero, mascotHeroStyle]}>
            <Pressable
              onPress={handleMascotTap}
              accessibilityRole="button"
              accessibilityLabel="Vito, toque para ele reagir"
            >
              <View style={styles.mascotShadow} pointerEvents="none" />
              <MascotVectorRig
                key={mascotPulse > 0 ? `tap-${mascotPulse}` : 'base'}
                size={mascotSize}
                state={currentSlide.mascotState}
                animated={!reduceMotion}
              />
              <View
                pointerEvents="none"
                style={[
                  styles.speechBubble,
                  flipSpeech ? styles.speechLeft : styles.speechRight,
                  { backgroundColor: palette.bg, borderColor: palette.line },
                ]}
              >
                <Text style={[styles.speechText, { color: palette.ink }]} numberOfLines={1}>
                  {currentSlide.bubble}
                </Text>
              </View>
            </Pressable>
          </Animated.View>
        </View>
      </GestureDetector>

      <View style={[styles.footer, contentWidthStyle]}>
        <View style={styles.footerRow}>
          <Pressable
            testID="ob-back"
            disabled={index === 0}
            onPress={() => goToSlide(index - 1)}
            accessibilityRole="button"
            accessibilityLabel="Voltar uma cena"
            accessibilityState={{ disabled: index === 0 }}
            style={[
              styles.backBtn,
              {
                backgroundColor: palette.surf,
                borderColor: palette.line,
                opacity: index === 0 ? 0.35 : 1,
                transform: [{ scale: index === 0 ? 0.92 : 1 }],
              },
            ]}
          >
            <ProtoUiIcon name="arrow-back" size={20} color={palette.ink} />
          </Pressable>

          <PressableScale
            testID="ob-next"
            containerStyle={styles.ctaContainer}
            onPress={handleNext}
            accessibilityRole="button"
            accessibilityLabel={isLast ? 'Começar agora' : 'Continuar'}
            style={[styles.ctaBtn, { backgroundColor: colors.ink }]}
          >
            <Text style={[styles.ctaText, { color: colors.onPrimary }]}>
              {isLast ? 'Começar agora' : 'Continuar'}
            </Text>
            <ProtoUiIcon name="arrow-forward" size={18} color={colors.onPrimary} />
          </PressableScale>
        </View>

        <Text style={[styles.footerHint, { color: palette.muted, opacity: index > 0 ? 0 : 1 }]}>
          Arraste para o lado ou toque em Continuar
        </Text>
      </View>
    </Animated.View>
  )
}
