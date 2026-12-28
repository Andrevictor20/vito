import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Text,
  TouchableOpacity,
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
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { scheduleOnRN } from 'react-native-worklets'
import { LinearGradient } from 'expo-linear-gradient'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../../context/ThemeContext'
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
  ONBOARDING_DESC_DELAY_MS,
  ONBOARDING_LIVE_DELAY_MS,
  ONBOARDING_OUT_MS,
  ONBOARDING_OUT_SCALE,
  ONBOARDING_SWIPE_THRESHOLD,
  ONBOARDING_TEXT_MS,
  ONBOARDING_TITLE_DELAY_MS,
  ONBOARDING_TRACK_MS,
} from '../utils/onboardingMotion'
import { OnboardingSlideArt } from '../components/OnboardingSlideArt'
import { ONBOARDING_SLIDES } from '../utils/onboardingSlides'
import { plano05Api } from '../../../services/plano05Api'
import { RiseText, onboardingStyles as styles } from './OnboardingScreen.parts'

export { ONBOARDING_SLIDES, type OnboardingSlide } from '../utils/onboardingSlides'

export interface OnboardingScreenProps {
  onComplete: () => void
}

/**
 * Onboarding v5 (#vonb):
 * - 4 slides com trilho contínuo Reanimated 4 + Gesture.Pan e resistência nas bordas
 * - Topbar com mascote blink + "vito" + cápsula flat hairline "Pular" (oculta no slide 4)
 * - Dots expansiveis em cápsula flat hairline + CTA tátil "Continuar" / "Começar" -> #s-login
 */

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({ onComplete }) => {
  const { isDark } = useTheme()
  const palette = loginPalette(isDark)
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const layout = useResponsiveLayout()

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
  const currentSlide = ONBOARDING_SLIDES[index] ?? ONBOARDING_SLIDES[0]
  const washColors: [string, string, string] = useMemo(() => {
    const map: Record<string, [string, string, string]> = {
      conversa: [palette.blueBg, palette.purpleBg, 'transparent'],
      planos: [palette.orangeBg, palette.blueBg, 'transparent'],
      rotinas: [palette.greenBg, palette.orangeBg, 'transparent'],
      financas: [palette.blueBg, palette.greenBg, 'transparent'],
      colaboracao: [palette.purpleBg, palette.blueBg, 'transparent'],
    }
    return map[currentSlide.id] ?? [palette.blueBg, palette.purpleBg, 'transparent']
  }, [currentSlide.id, palette])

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
    void plano05Api.runOnboardingBootstrapScan().catch(() => {})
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

  const rootExitStyle = useAnimatedStyle(() => ({
    opacity: interpolate(outV.value, [0, 1], [1, 0], Extrapolation.CLAMP),
    transform: [
      { scale: interpolate(outV.value, [0, 1], [1, ONBOARDING_OUT_SCALE], Extrapolation.CLAMP) },
    ],
  }))

  const mascotParallaxStyle = useAnimatedStyle(() => {
    const tilt = interpolate(slideProgress.value, [0, 1, 2, 3, 4], [-5, 4, -4, 5, -3], Extrapolation.CLAMP)
    const tx = interpolate(slideProgress.value, [0, last], [0, -10], Extrapolation.CLAMP)
    const flyY = interpolate(outV.value, [0, 1], [0, -140], Extrapolation.CLAMP)
    const flyScale = interpolate(outV.value, [0, 1], [1, 0.55], Extrapolation.CLAMP)
    return {
      transform: [
        { translateX: tx },
        { translateY: flyY },
        { rotate: `${tilt}deg` },
        { scale: flyScale },
      ],
    }
  })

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
      <View style={styles.washWrap} pointerEvents="none">
        <LinearGradient
          colors={washColors}
          locations={[0, 0.55, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={{ flex: 1, opacity: isDark ? 0.25 : 0.72 }}
        />
      </View>

      <View style={[styles.segRow, layout.isTablet && { maxWidth: 560, width: '100%', alignSelf: 'center' }]}>
        {ONBOARDING_SLIDES.map((slide, idx) => (
          <View key={slide.id} style={[styles.segTrack, { backgroundColor: palette.line }]}>
            <View
              style={[
                styles.segFill,
                {
                  backgroundColor: palette.ink,
                  width: idx <= index ? '100%' : '0%',
                },
              ]}
            />
          </View>
        ))}
      </View>

      <View style={[styles.topbar, { paddingHorizontal: layout.gutter, width: '100%', maxWidth: layout.isTablet ? 560 : undefined, alignSelf: 'center' }]}>
        <View style={styles.brand}>
          <MascotVectorRig size={34} state="blink" animated={!reduceMotion} />
          <Text style={[styles.brandName, { color: palette.ink }]}>vito</Text>
        </View>

        <PressableScale
          testID="ob-skip"
          onPress={() => {
            void hapticFeedback.light()
            finish()
          }}
          accessibilityRole="button"
          accessibilityLabel={isLast ? 'Entrar' : 'Pular introdução'}
        >
          <View
            style={[
              styles.skipPill,
              { backgroundColor: palette.bg, borderColor: palette.line },
            ]}
          >
            <Text style={[styles.skipText, { color: palette.ink }]}>
              {isLast ? 'Entrar' : 'Pular'}
            </Text>
          </View>
        </PressableScale>
      </View>

      <Animated.View style={[styles.heroRow, mascotParallaxStyle]} pointerEvents="none">
        <View style={[styles.mascotBubble, { backgroundColor: palette.bg, borderColor: palette.line }]}>
          <Text style={[styles.mascotBubbleText, { color: palette.ink }]}>
            {currentSlide.bubble}
          </Text>
        </View>
        <MascotVectorRig
          size={92}
          state={currentSlide.mascotState}
          animated={!reduceMotion}
        />
      </Animated.View>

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
              <View key={slide.id} style={[styles.slide, { width, paddingHorizontal: layout.gutter }]}>
                <View style={[styles.artContainer, layout.isTablet && { maxWidth: 460, alignSelf: 'center', width: '100%' }]}>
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
                  style={[
                    styles.title,
                    layout.isCompact ? { fontSize: 26, lineHeight: 30 } : {},
                    layout.isTablet ? { maxWidth: 460, alignSelf: 'center' } : {},
                    { color: palette.ink },
                  ]}
                >
                  {slide.title}
                </RiseText>
                <RiseText
                  active={live && idx === index}
                  delay={ONBOARDING_DESC_DELAY_MS}
                  reduceMotion={reduceMotion}
                  style={[
                    styles.description,
                    layout.isTablet ? { maxWidth: 440, alignSelf: 'center' } : {},
                    { color: palette.muted },
                  ]}
                >
                  {slide.description}
                </RiseText>
              </View>
            ))}
          </Animated.View>
        </View>
      </GestureDetector>

      <View style={[styles.footer, { paddingHorizontal: layout.gutter, width: '100%', maxWidth: layout.isTablet ? 520 : undefined, alignSelf: 'center' }]}>
        <View style={styles.footerRow}>
          {index > 0 ? (
            <TouchableOpacity
              testID="ob-back"
              onPress={() => goToSlide(index - 1)}
              accessibilityRole="button"
              accessibilityLabel="Voltar para o passo anterior"
              style={[styles.backBtn, { backgroundColor: palette.bg, borderColor: palette.line }]}
            >
              <Text style={[styles.backText, { color: palette.ink }]}>←</Text>
            </TouchableOpacity>
          ) : null}

          <PressableScale
            testID="ob-next"
            onPress={handleNext}
            accessibilityRole="button"
            accessibilityLabel={isLast ? 'Começar agora' : 'Continuar'}
            style={[styles.ctaBtn, { backgroundColor: palette.ink }]}
          >
            <Text style={[styles.ctaText, { color: palette.bg }]}>
              {isLast ? 'Começar agora →' : 'Continuar →'}
            </Text>
          </PressableScale>
        </View>

        <Text style={[styles.footerHint, { color: palette.muted }]}>
          Arraste para o lado ou toque em Continuar
        </Text>
      </View>
    </Animated.View>
  )
}
