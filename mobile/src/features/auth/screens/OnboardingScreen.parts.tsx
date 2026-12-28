import React, { useEffect } from 'react'
import { Platform, StyleSheet, type TextStyle, type ViewStyle } from 'react-native'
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
import { springs } from '../../../theme/motion'

/** obUp: translateY 14 -> 0 + escala sutil + fade na UI thread (só quando o slide está ativo). */
export const RiseText: React.FC<{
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
    v.value = Platform.OS === 'android' ? 0.85 : 0
    v.value = withDelay(
      Platform.OS === 'android' ? Math.min(delay, 60) : delay,
      Platform.OS === 'android'
        ? withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) })
        : withSpring(1, springs.entrance),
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

/** .ob-dots button: escala horizontal na GPU (sem reflow de layout em Android fraco). */
export const Dot: React.FC<{ active: boolean; on: string; off: string }> = ({ active, on, off }) => {
  const s = useSharedValue(active ? 1 : 0.3)
  useEffect(() => {
    cancelAnimation(s)
    s.value =
      Platform.OS === 'android'
        ? withTiming(active ? 1 : 0.3, { duration: 160, easing: Easing.out(Easing.cubic) })
        : withSpring(active ? 1 : 0.3, springs.liquidTab)
    return () => cancelAnimation(s)
  }, [active, s])
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: s.value }],
    opacity: interpolate(s.value, [0.3, 1], [0.55, 1], Extrapolation.CLAMP),
  }))
  return (
    <Animated.View
      style={[
        onboardingStyles.dot,
        { width: active ? 22 : 10, backgroundColor: active ? on : off },
        animStyle,
      ]}
    />
  )
}

export const onboardingStyles = StyleSheet.create({
  root: { flex: 1 } as ViewStyle,
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 28, paddingRight: 20, paddingTop: 4 } as ViewStyle,
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 } as ViewStyle,
  brandName: { fontFamily: 'Geist_700Bold', fontSize: 20, letterSpacing: -0.8 } as TextStyle,
  skipPill: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    alignItems: 'center',
  } as ViewStyle,
  skipText: { fontFamily: 'Geist_500Medium', fontSize: 13.5 } as TextStyle,
  pager: { flex: 1, overflow: 'hidden' } as ViewStyle,
  trackRow: { flex: 1, flexDirection: 'row' } as ViewStyle,
  slide: { flex: 1, paddingHorizontal: 28, justifyContent: 'flex-end', paddingBottom: 18 } as ViewStyle,
  artContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' } as ViewStyle,
  title: { fontFamily: 'Geist_600SemiBold', fontSize: 28, lineHeight: 32, letterSpacing: -0.98, marginBottom: 10 } as TextStyle,
  description: { fontFamily: 'Geist_400Regular', fontSize: 15.5, lineHeight: 23 } as TextStyle,
  footer: { paddingHorizontal: 28, paddingTop: 6, paddingBottom: 8 } as ViewStyle,
  dotsCenter: { alignItems: 'center', marginBottom: 18 } as ViewStyle,
  dotsPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  } as ViewStyle,
  dotsRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 } as ViewStyle,
  dot: { height: 7, borderRadius: 4 } as ViewStyle,
  ctaBtn: { flex: 1, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' } as ViewStyle,
  ctaText: { fontFamily: 'Geist_600SemiBold', fontSize: 16 } as TextStyle,
  segRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 24, marginBottom: 8 } as ViewStyle,
  segTrack: { flex: 1, height: 3, borderRadius: 2, overflow: 'hidden' } as ViewStyle,
  segFill: { height: '100%', borderRadius: 2 } as ViewStyle,
  washWrap: { position: 'absolute', top: 0, left: 0, right: 0, height: 280, overflow: 'hidden' } as ViewStyle,
  heroRow: { alignItems: 'center', justifyContent: 'center', paddingTop: 6, paddingBottom: 4, gap: 8 } as ViewStyle,
  mascotBubble: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth } as ViewStyle,
  mascotBubbleText: { fontFamily: 'Geist_500Medium', fontSize: 13 } as TextStyle,
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 } as ViewStyle,
  backBtn: { width: 54, height: 54, borderRadius: 27, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' } as ViewStyle,
  backText: { fontFamily: 'Geist_600SemiBold', fontSize: 20 } as TextStyle,
  footerHint: { fontFamily: 'Geist_400Regular', fontSize: 12, textAlign: 'center', marginTop: 10 } as TextStyle,
})
