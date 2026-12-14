import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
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
} from 'react-native-reanimated'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { scheduleOnRN } from 'react-native-worklets'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../../context/ThemeContext'
import { loginPalette } from '../utils/loginPalette'
import { MOTION_CURVES, hapticFeedback, springs } from '../../../theme/motion'
import { PressableScale } from '../../../theme/vitoMotion'
import { VitoGlassSurface } from '../../../components/glass'
import { MascotVectorRig } from '../../../components/mascot/MascotVectorRig'
import {
  clampWithRubberBand,
  resolveSwipeTargetIndex,
} from '../../../utils/navigation/pagerNavigation'
import {
  ONBOARDING_DESC_DELAY_MS,
  ONBOARDING_LIVE_DELAY_MS,
  ONBOARDING_OUT_MS,
  ONBOARDING_OUT_SCALE,
  ONBOARDING_SKIP_FADE_MS,
  ONBOARDING_SWIPE_THRESHOLD,
  ONBOARDING_TEXT_MS,
  ONBOARDING_TITLE_DELAY_MS,
  ONBOARDING_TRACK_MS,
} from '../utils/onboardingMotion'
import { OnboardingSlideArt } from '../components/OnboardingSlideArt'
import { ONBOARDING_SLIDES } from '../utils/onboardingSlides'

export { ONBOARDING_SLIDES, type OnboardingSlide } from '../utils/onboardingSlides'

export interface OnboardingScreenProps {
  onComplete: () => void
}

/**
 * Onboarding v5 (#vonb):
 * - 4 slides com trilho contínuo Reanimated 4 + Gesture.Pan e resistência nas bordas
 * - Topbar com mascote blink + "vito" + cápsula Liquid Glass "Pular" (oculta no slide 4)
 * - Dots expansiveis em cápsula glass + CTA tátil "Continuar" / "Começar" -> #s-login
 */

/** obUp: translateY 14 -> 0 + escala sutil + fade na UI thread (só quando o slide está ativo). */
const RiseText: React.FC<{
  active: boolean
  delay: number
  reduceMotion: boolean
  style: TextStyle[]
  children: string
}> = ({ active, delay, reduceMotion, style, children }) => {
  const v = useSharedValue(active ? 1 : 0)
  useEffect(() => {
    cancelAnimation(v)
    if (!active) {
      v.value = 0
      return
    }
    if (reduceMotion) {
      v.value = 1
      return
    }
    v.value = 0
    v.value = withDelay(
      delay,
      withSpring(1, springs.entrance),
    )
    return () => cancelAnimation(v)
  }, [active, delay, reduceMotion, v])

  const animStyle = useAnimatedStyle(() => ({
    opacity: v.value,
    transform: [
      { translateY: interpolate(v.value, [0, 1], [14, 0], Extrapolation.CLAMP) },
      { scale: interpolate(v.value, [0, 1], [0.985, 1], Extrapolation.CLAMP) },
    ],
  }))

  return <Animated.Text style={[...style, animStyle]}>{children}</Animated.Text>
}

/** .ob-dots button: largura 7 -> 24 com mola física (Reanimated 4 UI thread). */
const Dot: React.FC<{ active: boolean; on: string; off: string }> = ({ active, on, off }) => {
  const w = useSharedValue(active ? 24 : 7)
  useEffect(() => {
    cancelAnimation(w)
    w.value = withSpring(active ? 24 : 7, springs.liquidTab)
    return () => cancelAnimation(w)
  }, [active, w])
  const animStyle = useAnimatedStyle(() => ({
    width: w.value,
  }))
  return <Animated.View style={[styles.dot, { backgroundColor: active ? on : off }, animStyle]} />
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({ onComplete }) => {
  const { isDark } = useTheme()
  const palette = loginPalette(isDark)
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()

  const [index, setIndex] = useState(0)
  const [live, setLive] = useState(false)
  const [reduceMotion, setReduceMotion] = useState(false)
  const indexRef = useRef(0)

  const slideCount = ONBOARDING_SLIDES.length
  const last = slideCount - 1
  const isLast = index === last

  const slideProgress = useSharedValue(0)
  const dragStartProgress = useSharedValue(0)
  const dragStartIndex = useSharedValue(0)
  const gestureActive = useSharedValue(false)
  const activeSV = useSharedValue(0)
  const widthSV = useSharedValue(width > 0 ? width : 390)
  const outV = useSharedValue(0)
  const skipOpacity = useSharedValue(1)

  useEffect(() => {
    if (width > 0) {
      widthSV.value = width
    }
  }, [width, widthSV])

  useEffect(() => {
    let alive = true
    AccessibilityInfo.isReduceMotionEnabled()
      .then((rm) => {
        if (!alive) return
        setReduceMotion(rm)
        if (rm) setLive(true)
      })
      .catch(() => undefined)
    const t = setTimeout(() => setLive(true), ONBOARDING_LIVE_DELAY_MS)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [])

  const syncSlideIndex = useCallback((nextIndex: number) => {
    if (nextIndex === indexRef.current) return
    void hapticFeedback.selection()
    indexRef.current = nextIndex
    setIndex(nextIndex)
  }, [])

  const goToSlide = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(last, next))
      const prev = indexRef.current
      if (clamped !== prev) {
        void hapticFeedback.selection()
      }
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
    },
    [activeSV, last, reduceMotion, slideProgress],
  )

  const finish = useCallback(() => {
    if (reduceMotion) {
      outV.value = 1
      onComplete()
      return
    }
    const [sx1, sy1, sx2, sy2] = MOTION_CURVES.std
    outV.value = withTiming(
      1,
      {
        duration: ONBOARDING_OUT_MS,
        easing: Easing.bezier(sx1, sy1, sx2, sy2),
      },
      (finished) => {
        if (finished) {
          scheduleOnRN(onComplete)
        }
      },
    )
  }, [outV, reduceMotion, onComplete])

  const handleNext = useCallback(() => {
    void hapticFeedback.light()
    if (indexRef.current >= last) finish()
    else goToSlide(indexRef.current + 1)
  }, [last, finish, goToSlide])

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
          const w = widthSV.value > 0 ? widthSV.value : 390
          const raw = dragStartProgress.value - e.translationX / w
          slideProgress.value = clampWithRubberBand(raw, 0, last)
        })
        .onEnd((e) => {
          gestureActive.value = false
          const w = widthSV.value > 0 ? widthSV.value : 390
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
            : withSpring(target, {
                ...springs.pagerSnap,
                velocity: -e.velocityX / w,
              })
        })
        .onFinalize(() => {
          if (gestureActive.value) {
            gestureActive.value = false
            slideProgress.value = reduceMotion
              ? activeSV.value
              : withSpring(activeSV.value, springs.pagerSnap)
          }
        }),
    [
      activeSV,
      dragStartIndex,
      dragStartProgress,
      gestureActive,
      last,
      reduceMotion,
      slideCount,
      slideProgress,
      syncSlideIndex,
      widthSV,
    ],
  )

  useEffect(() => {
    skipOpacity.value = withTiming(isLast ? 0 : 1, {
      duration: reduceMotion ? 0 : ONBOARDING_SKIP_FADE_MS,
    })
  }, [isLast, reduceMotion, skipOpacity])

  const rootExitStyle = useAnimatedStyle(() => ({
    opacity: interpolate(outV.value, [0, 1], [1, 0], Extrapolation.CLAMP),
    transform: [
      { scale: interpolate(outV.value, [0, 1], [1, ONBOARDING_OUT_SCALE], Extrapolation.CLAMP) },
    ],
  }))

  const skipAnimStyle = useAnimatedStyle(() => ({
    opacity: skipOpacity.value,
  }))

  const trackAnimStyle = useAnimatedStyle(() => {
    const w = widthSV.value > 0 ? widthSV.value : 390
    return {
      transform: [{ translateX: -slideProgress.value * w }],
    }
  })

  return (
    <Animated.View
      testID="vonb"
      style={[
        styles.root,
        {
          backgroundColor: palette.bg,
          paddingTop: Math.max(insets.top, 12),
          paddingBottom: Math.max(insets.bottom, 16),
        },
        rootExitStyle,
      ]}
    >
      <View style={styles.topbar}>
        <View style={styles.brand}>
          <MascotVectorRig size={36} state="blink" animated={!reduceMotion} />
          <Text style={[styles.brandName, { color: palette.ink }]}>vito</Text>
        </View>

        <Animated.View style={skipAnimStyle} pointerEvents={isLast ? 'none' : 'auto'}>
          <PressableScale
            testID="ob-skip"
            onPress={() => {
              void hapticFeedback.light()
              finish()
            }}
            disabled={isLast}
            accessibilityRole="button"
            accessibilityLabel="Pular introdução"
          >
            <VitoGlassSurface variant="chip" borderRadius={999} style={styles.skipPill}>
              <Text style={[styles.skipText, { color: palette.ink }]}>Pular</Text>
            </VitoGlassSurface>
          </PressableScale>
        </Animated.View>
      </View>

      <GestureDetector gesture={panGesture}>
        <View style={styles.pager}>
          <Animated.View
            style={[
              styles.trackRow,
              { width: width * ONBOARDING_SLIDES.length },
              trackAnimStyle,
            ]}
          >
            {ONBOARDING_SLIDES.map((slide, idx) => (
              <View key={slide.id} style={[styles.slide, { width }]}>
                <View style={styles.artContainer}>
                  <OnboardingSlideArt
                    slideIndex={idx}
                    active={live && idx === index}
                    reduceMotion={reduceMotion}
                    palette={palette}
                  />
                </View>
                <RiseText
                  active={live && idx === index}
                  delay={ONBOARDING_TITLE_DELAY_MS}
                  reduceMotion={reduceMotion}
                  style={[styles.title, { color: palette.ink }]}
                >
                  {slide.title}
                </RiseText>
                <RiseText
                  active={live && idx === index}
                  delay={ONBOARDING_DESC_DELAY_MS}
                  reduceMotion={reduceMotion}
                  style={[styles.description, { color: palette.muted }]}
                >
                  {slide.description}
                </RiseText>
              </View>
            ))}
          </Animated.View>
        </View>
      </GestureDetector>

      <View style={styles.footer}>
        <View style={styles.dotsCenter}>
          <VitoGlassSurface variant="chip" borderRadius={999} style={styles.dotsPill}>
            <View style={styles.dotsRow}>
              {ONBOARDING_SLIDES.map((slide, idx) => {
                const active = idx === index
                return (
                  <TouchableOpacity
                    key={slide.id}
                    onPress={() => goToSlide(idx)}
                    hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Ir para o passo ${idx + 1}`}
                  >
                    <Dot active={active} on={palette.ink} off={palette.line} />
                  </TouchableOpacity>
                )
              })}
            </View>
          </VitoGlassSurface>
        </View>

        <PressableScale
          testID="ob-next"
          onPress={handleNext}
          accessibilityRole="button"
          accessibilityLabel={isLast ? 'Começar' : 'Continuar'}
          style={[styles.ctaBtn, { backgroundColor: palette.ink }]}
        >
          <Text style={[styles.ctaText, { color: palette.bg }]}>
            {isLast ? 'Começar' : 'Continuar'}
          </Text>
        </PressableScale>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 } as ViewStyle,
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 28, paddingRight: 20, paddingTop: 4 } as ViewStyle,
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 } as ViewStyle,
  brandName: { fontFamily: 'Geist_700Bold', fontSize: 20, letterSpacing: -0.8 } as TextStyle,
  skipPill: { height: 36, paddingHorizontal: 14, justifyContent: 'center', alignItems: 'center' } as ViewStyle,
  skipText: { fontFamily: 'Geist_500Medium', fontSize: 13.5 } as TextStyle,
  pager: { flex: 1, overflow: 'hidden' } as ViewStyle,
  trackRow: { flex: 1, flexDirection: 'row' } as ViewStyle,
  slide: { flex: 1, paddingHorizontal: 28, justifyContent: 'flex-end', paddingBottom: 18 } as ViewStyle,
  artContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' } as ViewStyle,
  title: { fontFamily: 'Geist_600SemiBold', fontSize: 28, lineHeight: 32, letterSpacing: -0.98, marginBottom: 10 } as TextStyle,
  description: { fontFamily: 'Geist_400Regular', fontSize: 15.5, lineHeight: 23 } as TextStyle,
  footer: { paddingHorizontal: 28, paddingTop: 6, paddingBottom: 8 } as ViewStyle,
  dotsCenter: { alignItems: 'center', marginBottom: 18 } as ViewStyle,
  dotsPill: { paddingHorizontal: 12, paddingVertical: 8 } as ViewStyle,
  dotsRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 } as ViewStyle,
  dot: { height: 7, borderRadius: 4 } as ViewStyle,
  ctaBtn: { width: '100%', height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' } as ViewStyle,
  ctaText: { fontFamily: 'Geist_600SemiBold', fontSize: 16 } as TextStyle,
})
