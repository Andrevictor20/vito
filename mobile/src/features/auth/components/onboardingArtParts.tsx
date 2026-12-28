import React, { useEffect, useState } from 'react'
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import Reanimated, {
  Easing as ReanimatedEasing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  interpolateColor,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import type { LoginPalette } from '../utils/loginPalette'
import { CheckIcon } from '../../../icons/AppGlyphs'
import { MOTION_CURVES } from '../../../theme/motion'
import {
  ONBOARDING_FADE_DELAY_MS,
  ONBOARDING_FADE_MS,
  ONBOARDING_IN_MS,
} from '../utils/onboardingMotion'

export const EASE_Q = ReanimatedEasing.bezier(...MOTION_CURVES.q)
const EASE_IO = ReanimatedEasing.inOut(ReanimatedEasing.ease)

/** obIn: translateX 26 + scale .96 + fade, visível só no slide ativo. */
export const EnterItem: React.FC<{
  active: boolean
  reduceMotion: boolean
  delay?: number
  style?: StyleProp<ViewStyle>
  children: React.ReactNode
}> = ({ active, reduceMotion, delay = 0, style, children }) => {
  const v = useSharedValue(0)
  useEffect(() => {
    cancelAnimation(v)
    v.value = 0
    if (!active) return
    if (reduceMotion) {
      v.value = 1
      return
    }
    v.value = withDelay(
      delay,
      withTiming(1, { duration: ONBOARDING_IN_MS, easing: EASE_Q }),
    )
    return () => cancelAnimation(v)
  }, [active, reduceMotion, delay, v])
  const animStyle = useAnimatedStyle(() => ({
    opacity: v.value,
    transform: [
      { translateX: interpolate(v.value, [0, 1], [26, 0], Extrapolation.CLAMP) },
      { scale: interpolate(v.value, [0, 1], [0.96, 1], Extrapolation.CLAMP) },
    ],
  }))
  return <Reanimated.View style={[style, animStyle]}>{children}</Reanimated.View>
}

/** obFloat (loop, com fase inicial) + obFade opcional. */
export const Floaty: React.FC<{
  active: boolean
  reduceMotion: boolean
  ms: number
  phase?: number
  fade?: boolean
  style?: StyleProp<ViewStyle>
  children?: React.ReactNode
}> = ({ active, reduceMotion, ms, phase = 0, fade = false, style, children }) => {
  const f = useSharedValue(phase)
  const o = useSharedValue(fade ? 0 : 1)
  useEffect(() => {
    cancelAnimation(f)
    cancelAnimation(o)
    f.value = phase
    if (fade) o.value = 0
    if (!active || reduceMotion) {
      if (fade && active) o.value = 1
      return
    }
    const remMs = Math.max(1, (1 - phase) * ms)
    f.value = withSequence(
      withTiming(1, { duration: remMs, easing: ReanimatedEasing.linear }),
      withRepeat(
        withSequence(
          withTiming(0, { duration: 0 }),
          withTiming(1, { duration: ms, easing: ReanimatedEasing.linear }),
        ),
        -1,
        false,
      ),
    )
    if (fade) {
      o.value = withDelay(
        ONBOARDING_FADE_DELAY_MS,
        withTiming(1, { duration: ONBOARDING_FADE_MS }),
      )
    }
    return () => {
      cancelAnimation(f)
      cancelAnimation(o)
    }
  }, [active, reduceMotion, ms, phase, fade, f, o])
  const animStyle = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [
      { translateY: interpolate(f.value, [0, 0.5, 1], [0, -10, 0], Extrapolation.CLAMP) },
    ],
  }))
  return (
    <Reanimated.View pointerEvents="none" style={[style, animStyle]}>
      {children}
    </Reanimated.View>
  )
}

/** obPulse: scale 1 -> 1.4 e opacity 1 -> .55 em 1.8s (900ms ida + 900ms volta). */
export function usePulse(active: boolean, reduceMotion: boolean) {
  const p = useSharedValue(0)
  useEffect(() => {
    cancelAnimation(p)
    p.value = 0
    if (!active || reduceMotion) return
    p.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 900, easing: EASE_IO }),
        withTiming(0, { duration: 900, easing: EASE_IO }),
      ),
      -1,
      false,
    )
    return () => cancelAnimation(p)
  }, [active, reduceMotion, p])
  return useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 1], [1, 0.55], Extrapolation.CLAMP),
    transform: [
      { scale: interpolate(p.value, [0, 1], [1, 1.4], Extrapolation.CLAMP) },
    ],
  }))
}

/** obCk / obCkI / obStr: ciclo de 4.2s com atraso inicial de 1.6s (Reanimated 4 UI thread). */
export const TaskRow: React.FC<{ active: boolean; reduceMotion: boolean; palette: LoginPalette }> = ({
  active,
  reduceMotion,
  palette,
}) => {
  const p = useSharedValue(0)
  const [done, setDone] = useState(false)

  useAnimatedReaction(
    () => p.value >= 0.45 && p.value < 0.85,
    (curr, prev) => {
      if (curr !== prev) {
        scheduleOnRN(setDone, curr)
      }
    },
  )

  useEffect(() => {
    cancelAnimation(p)
    p.value = 0
    if (!active || reduceMotion) {
      setDone(false)
      return
    }
    p.value = withDelay(
      1600,
      withRepeat(withTiming(1, { duration: 4200, easing: ReanimatedEasing.linear }), -1, false),
    )
    return () => cancelAnimation(p)
  }, [active, reduceMotion, p])

  const checkBoxStyle = useAnimatedStyle(() => {
    const v = p.value
    const range = [0, 0.25, 0.45, 0.85, 1]
    return {
      borderColor: interpolateColor(v, range, [
        palette.muted,
        palette.muted,
        palette.purple,
        palette.purple,
        palette.muted,
      ]),
      backgroundColor: interpolateColor(v, range, [
        `${palette.purple}00`,
        `${palette.purple}00`,
        palette.purple,
        palette.purple,
        `${palette.purple}00`,
      ]),
      transform: [
        {
          scale: interpolate(
            v,
            [0, 0.25, 0.35, 0.45, 1],
            [1, 1, 1.2, 1, 1],
            Extrapolation.CLAMP,
          ),
        },
      ],
    }
  }, [palette.muted, palette.purple])

  const checkIconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 0.3, 0.45, 0.85, 1], [0, 0, 1, 1, 0], Extrapolation.CLAMP),
  }))

  return (
    <View style={[styles.taskRow, { backgroundColor: palette.surf }]}>
      <Reanimated.View style={[styles.taskCheck, checkBoxStyle]}>
        <Reanimated.View style={checkIconStyle}>
          <CheckIcon color="#ffffff" size={12} />
        </Reanimated.View>
      </Reanimated.View>
      <Text
        style={[
          styles.taskLabel,
          {
            color: done ? palette.muted : palette.ink,
            textDecorationLine: done ? 'line-through' : 'none',
          },
        ]}
      >
        Enviar pauta da sprint
      </Text>
    </View>
  )
}

/** obBar: cada barra cresce de baixo (700ms, atraso .35s + i*70ms). */
export const Bar: React.FC<{ active: boolean; reduceMotion: boolean; idx: number; pct: number; color: string }> = ({
  active,
  reduceMotion,
  idx,
  pct,
  color,
}) => {
  const target = (84 * pct) / 100
  const k = useSharedValue(0)
  useEffect(() => {
    cancelAnimation(k)
    k.value = 0
    if (!active) return
    if (reduceMotion) {
      k.value = 1
      return
    }
    k.value = withDelay(
      350 + idx * 70,
      withTiming(1, { duration: 700, easing: EASE_Q }),
    )
    return () => cancelAnimation(k)
  }, [active, reduceMotion, idx, k])
  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(k.value, [0, 1], [target / 2, 0], Extrapolation.CLAMP) },
      { scaleY: k.value },
    ],
  }))
  return (
    <Reanimated.View
      style={[
        styles.barItem,
        { height: target, backgroundColor: color },
        animStyle,
      ]}
    />
  )
}

export function formatBrlCurrency(value: number): string {
  const fixed = value.toFixed(2)
  const [intPart, decPart] = fixed.split('.')
  const withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `R$ ${withDots},${decPart}`
}

/** CountUp animado em Reanimated para o saldo do slide 4 (R$ 2.847,30). */
export const CountUpText: React.FC<{
  active: boolean
  reduceMotion: boolean
  target: number
  durationMs: number
  style?: StyleProp<TextStyle>
}> = ({ active, reduceMotion, target, durationMs, style }) => {
  const progress = useSharedValue(reduceMotion ? 1 : 0)
  const [display, setDisplay] = useState(formatBrlCurrency(reduceMotion ? target : target))

  useAnimatedReaction(
    () => Math.round(progress.value * target * 100) / 100,
    (curr, prev) => {
      if (curr !== prev) {
        scheduleOnRN(setDisplay, formatBrlCurrency(curr))
      }
    },
    [target],
  )

  useEffect(() => {
    cancelAnimation(progress)
    if (!active) {
      progress.value = 0
      setDisplay(formatBrlCurrency(target))
      return
    }
    if (reduceMotion) {
      progress.value = 1
      setDisplay(formatBrlCurrency(target))
      return
    }
    progress.value = 0
    progress.value = withDelay(
      180,
      withTiming(1, { duration: durationMs, easing: EASE_Q }),
    )
    return () => cancelAnimation(progress)
  }, [active, reduceMotion, target, durationMs, progress])

  return <Text style={style}>{display}</Text>
}

/** Switch visual compacto para o slide 3 (rotinas). */
export const MiniSwitch: React.FC<{ on: boolean; onColor: string; offColor: string }> = ({
  on,
  onColor,
  offColor,
}) => (
  <View
    style={[
      styles.switchTrack,
      { backgroundColor: on ? onColor : offColor },
    ]}
  >
    <View
      style={[
        styles.switchThumb,
        { transform: [{ translateX: on ? 14 : 2 }] },
      ]}
    />
  </View>
)

const styles = StyleSheet.create({
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 16,
  } as ViewStyle,
  taskCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  taskLabel: {
    fontFamily: 'Geist_500Medium',
    fontSize: 15,
  } as TextStyle,
  barItem: {
    flex: 1,
    borderRadius: 6,
  } as ViewStyle,
  switchTrack: {
    width: 34,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
  } as ViewStyle,
  switchThumb: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  } as ViewStyle,
})
