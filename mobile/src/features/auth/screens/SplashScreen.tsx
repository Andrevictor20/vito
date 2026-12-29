import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useTheme } from '../../../context/ThemeContext'
import { MOTION_CURVES } from '../../../theme/motion'
import { MascotVectorRig } from '../../../components/mascot/MascotVectorRig'
import {
  SPLASH_BAR_FILL_RATIO,
  SPLASH_BAR_HEIGHT,
  SPLASH_BAR_IN_DELAY_MS,
  SPLASH_BAR_LOOP_MS,
  SPLASH_BAR_WIDTH,
  SPLASH_IN_MS,
  SPLASH_MASCOT_SIZE,
  SPLASH_OUT_DELAY_MS,
  SPLASH_OUT_MS,
  SPLASH_OUT_SCALE,
  SPLASH_POP_MS,
  SPLASH_WORD_DELAY_MS,
  SPLASH_WORD_SIZE,
} from '../utils/splashMotion'

export interface SplashScreenProps {
  /** Chamado quando a animacao de entrada/saida do splash conclui (se autoDismiss=true). */
  onFinish?: () => void
  /** Quando true, encerra o splash automaticamente apos a janela de exibicao. */
  autoDismiss?: boolean
  durationMs?: number
}

const PROGRESS_WIDTH = SPLASH_BAR_WIDTH
const BAR_WIDTH = SPLASH_BAR_WIDTH * SPLASH_BAR_FILL_RATIO

/**
 * Splash v5 (#vsplash):
 * - Superficie --bg
 * - Mascote gentleman (140x140, velocidade 1.5x)
 * - Wordmark "Vito" 46px com entrada blur-to-sharp
 * - Barra de progresso indeterminada (46x3px)
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({
  onFinish,
  autoDismiss = false,
  durationMs = SPLASH_OUT_DELAY_MS,
}) => {
  const { colors } = useTheme()
  const palette = {
    bg: colors.bg,
    ink: colors.ink,
    line: colors.line,
  }
  const isWebOAuthCallback =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.location.pathname.includes('/oauth/callback')
  const effectiveDurationMs = isWebOAuthCallback ? Math.min(durationMs, 180) : durationMs
  const effectiveOutMs = isWebOAuthCallback ? 150 : SPLASH_OUT_MS
  const [reduceMotion, setReduceMotion] = useState(false)
  const onFinishRef = useRef(onFinish)
  onFinishRef.current = onFinish
  const emitFinish = useCallback(() => {
    onFinishRef.current?.()
  }, [])

  const mascotOpacity = useSharedValue(0)
  const mascotScale = useSharedValue(0.7)
  const mascotY = useSharedValue(16)

  const wordOpacity = useSharedValue(0)
  const wordScale = useSharedValue(0.88)

  const barOpacity = useSharedValue(0)
  const barX = useSharedValue(-PROGRESS_WIDTH)

  const containerOpacity = useSharedValue(1)
  const containerScale = useSharedValue(1)

  useEffect(() => {
    let alive = true
    AccessibilityInfo.isReduceMotionEnabled()
      .then((rm) => {
        if (!alive) return
        setReduceMotion(rm)
        if (rm) {
          mascotOpacity.value = 1
          mascotScale.value = 1
          mascotY.value = 0
          wordOpacity.value = 1
          wordScale.value = 1
          barOpacity.value = 1
          if (autoDismiss) {
            emitFinish()
          }
        }
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [autoDismiss, emitFinish, mascotOpacity, mascotScale, mascotY, wordOpacity, wordScale, barOpacity])

  useEffect(() => {
    if (reduceMotion) return

    const easeQ = Easing.bezier(...MOTION_CURVES.q)

    mascotOpacity.value = withTiming(1, { duration: SPLASH_POP_MS, easing: easeQ })
    mascotScale.value = withTiming(1, { duration: SPLASH_POP_MS, easing: easeQ })
    mascotY.value = withTiming(0, { duration: SPLASH_POP_MS, easing: easeQ })

    wordOpacity.value = withDelay(
      SPLASH_WORD_DELAY_MS,
      withTiming(1, { duration: SPLASH_IN_MS, easing: easeQ }),
    )
    wordScale.value = withDelay(
      SPLASH_WORD_DELAY_MS,
      withTiming(1, { duration: SPLASH_IN_MS, easing: easeQ }),
    )
    barOpacity.value = withDelay(
      SPLASH_BAR_IN_DELAY_MS,
      withTiming(1, { duration: SPLASH_IN_MS, easing: easeQ }),
    )
    barX.value = withRepeat(
      withTiming(PROGRESS_WIDTH * 2, {
        duration: SPLASH_BAR_LOOP_MS,
        easing: Easing.bezier(...MOTION_CURVES.std),
      }),
      -1,
      false,
    )

    let dismissTimer: ReturnType<typeof setTimeout> | undefined
    if (autoDismiss && onFinishRef.current) {
      dismissTimer = setTimeout(() => {
        containerOpacity.value = withTiming(0, {
          duration: effectiveOutMs,
          easing: Easing.in(Easing.cubic),
        })
        containerScale.value = withTiming(
          SPLASH_OUT_SCALE,
          {
            duration: effectiveOutMs,
            easing: Easing.in(Easing.cubic),
          },
          (finished) => {
            if (finished) scheduleOnRN(emitFinish)
          },
        )
      }, Math.max(0, effectiveDurationMs))
    }

    return () => {
      cancelAnimation(mascotOpacity)
      cancelAnimation(mascotScale)
      cancelAnimation(mascotY)
      cancelAnimation(wordOpacity)
      cancelAnimation(wordScale)
      cancelAnimation(barOpacity)
      cancelAnimation(barX)
      cancelAnimation(containerOpacity)
      cancelAnimation(containerScale)
      if (dismissTimer) clearTimeout(dismissTimer)
    }
  }, [
    reduceMotion,
    autoDismiss,
    effectiveDurationMs,
    effectiveOutMs,
    emitFinish,
    mascotOpacity,
    mascotScale,
    mascotY,
    wordOpacity,
    wordScale,
    barOpacity,
    barX,
    containerOpacity,
    containerScale,
  ])

  const containerAnimStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
    transform: [{ scale: containerScale.value }],
  }))
  const mascotAnimStyle = useAnimatedStyle(() => ({
    opacity: mascotOpacity.value,
    transform: [{ translateY: mascotY.value }, { scale: mascotScale.value }],
  }))
  const wordAnimStyle = useAnimatedStyle(() => ({
    opacity: wordOpacity.value,
    transform: [{ scale: wordScale.value }],
  }))
  const barOpacityStyle = useAnimatedStyle(() => ({
    opacity: barOpacity.value,
  }))
  const barXStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: barX.value }],
  }))

  return (
    <Animated.View
      testID="vsplash"
      style={[
        styles.root,
        { backgroundColor: palette.bg },
        containerAnimStyle,
      ]}
    >
      <View style={styles.inner}>
        <Animated.View style={[styles.mascotBox, mascotAnimStyle]}>
          <MascotVectorRig
            size={SPLASH_MASCOT_SIZE}
            state="gentleman"
            speed={1.45}
            repeat={false}
            animated={!reduceMotion}
          />
        </Animated.View>

        <Animated.Text
          style={[
            styles.wordmark,
            { color: palette.ink },
            wordAnimStyle,
          ]}
        >
          Vito
        </Animated.Text>

        <Animated.View
          style={[
            styles.progressTrack,
            { backgroundColor: palette.line },
            barOpacityStyle,
          ]}
        >
          <Animated.View
            style={[
              styles.progressFill,
              { backgroundColor: palette.ink },
              barXStyle,
            ]}
          />
        </Animated.View>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  mascotBox: {
    width: 140,
    height: 140,
    marginBottom: 4,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  wordmark: {
    fontFamily: 'Inter_500Medium',
    fontSize: SPLASH_WORD_SIZE,
    lineHeight: SPLASH_WORD_SIZE + 6,
    letterSpacing: -0.5,
    minWidth: 140,
    paddingHorizontal: 16,
    textAlign: 'center',
  } as TextStyle,
  progressTrack: {
    width: PROGRESS_WIDTH,
    height: SPLASH_BAR_HEIGHT,
    borderRadius: 2,
    marginTop: 20,
    overflow: 'hidden',
    position: 'relative',
  } as ViewStyle,
  progressFill: {
    width: BAR_WIDTH,
    height: SPLASH_BAR_HEIGHT,
    borderRadius: 2,
  } as ViewStyle,
})
