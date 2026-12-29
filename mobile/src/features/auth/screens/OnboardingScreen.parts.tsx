import React from 'react'
import { StyleSheet, Text, View, type TextStyle, type ViewStyle } from 'react-native'
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated'
import { LinearGradient } from 'expo-linear-gradient'
import { OnboardingSlideArt } from '../components/OnboardingSlideArt'
import type { LoginPalette } from '../utils/loginPalette'
import type { OnboardingSlide } from '../utils/onboardingSlides'

export const OB_ANCHOR = [
  { x: 0.25, y: 90, s: 1.08, r: -3 },
  { x: 0.76, y: 26, s: 0.84, r: 4 },
  { x: 0.23, y: 22, s: 0.88, r: -4 },
  { x: 0.78, y: 20, s: 0.82, r: 3 },
  { x: 0.50, y: 12, s: 0.94, r: 0 },
] as const

export const OnboardingWashLayer: React.FC<{
  idx: number
  pair: readonly [string, string]
  isDark: boolean
  slideProgress: SharedValue<number>
}> = ({ idx, pair, isDark, slideProgress }) => {
  const animStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, 1 - Math.abs(idx - slideProgress.value))) * (isDark ? 0.35 : 0.78),
  }))
  return (
    <Animated.View style={[StyleSheet.absoluteFill, animStyle]}>
      <LinearGradient
        colors={pair}
        locations={[0, 0.75]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  )
}

export const OnboardingProgressSeg: React.FC<{
  idx: number
  slideProgress: SharedValue<number>
  trackColor: string
  fillColor: string
}> = ({ idx, slideProgress, trackColor, fillColor }) => {
  const fillStyle = useAnimatedStyle(() => {
    const raw = slideProgress.value - idx + 1
    const ratio = raw < 0 ? 0 : raw > 1 ? 1 : raw
    return { transform: [{ scaleX: ratio }] }
  })
  return (
    <View style={[onboardingStyles.segTrack, { backgroundColor: trackColor }]}>
      <Animated.View style={[onboardingStyles.segFill, { backgroundColor: fillColor }, fillStyle]} />
    </View>
  )
}

export const OnboardingSlideSlot: React.FC<{
  slide: OnboardingSlide
  idx: number
  active: boolean
  reduceMotion: boolean
  compact: boolean
  maxCopyWidth?: number
  stageWidthSV: SharedValue<number>
  slideProgress: SharedValue<number>
  palette: LoginPalette
}> = ({
  slide,
  idx,
  active,
  reduceMotion,
  compact,
  maxCopyWidth,
  stageWidthSV,
  slideProgress,
  palette,
}) => {
  const slideStyle = useAnimatedStyle(() => {
    const w = stageWidthSV.value > 0 ? stageWidthSV.value : 320
    const d = idx - slideProgress.value
    return { transform: [{ translateX: d * w }], opacity: Math.abs(d) > 1.15 ? 0 : 1 }
  })
  const sceneParallax = useAnimatedStyle(() => {
    const d = idx - slideProgress.value
    const ad = Math.min(1, Math.abs(d))
    return { transform: [{ translateX: -d * 26 }, { scale: 1 - ad * 0.04 }] }
  })
  const copyParallax = useAnimatedStyle(() => {
    const d = idx - slideProgress.value
    const op = Math.max(0, Math.min(1, 1 - Math.abs(d) * 0.92))
    return { opacity: op, transform: [{ translateX: d * 18 }] }
  })

  return (
    <Animated.View pointerEvents={active ? 'auto' : 'none'} style={[onboardingStyles.slide, slideStyle]}>
      <Animated.View style={[onboardingStyles.sceneWrap, sceneParallax]}>
        <OnboardingSlideArt slideIndex={idx} active={active} reduceMotion={reduceMotion} palette={palette} />
      </Animated.View>
      <Animated.View style={[onboardingStyles.copyWrap, copyParallax]}>
        <Text
          style={[
            onboardingStyles.title,
            compact ? { fontSize: 27, lineHeight: 31 } : {},
            maxCopyWidth ? { maxWidth: maxCopyWidth } : {},
            { color: palette.ink },
          ]}
        >
          {slide.title}
        </Text>
        <Text
          style={[
            onboardingStyles.description,
            maxCopyWidth ? { maxWidth: maxCopyWidth } : {},
            { color: palette.muted },
          ]}
        >
          {slide.description}
        </Text>
      </Animated.View>
    </Animated.View>
  )
}

export const onboardingStyles = StyleSheet.create({
  root: { flex: 1 } as ViewStyle,
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 } as ViewStyle,
  brandName: { fontFamily: 'Inter_600SemiBold', fontSize: 22, letterSpacing: -0.44 } as TextStyle,
  skipPill: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    alignItems: 'center',
  } as ViewStyle,
  skipText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 } as TextStyle,
  progRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 } as ViewStyle,
  segRow: { flex: 1, flexDirection: 'row', gap: 6 } as ViewStyle,
  segTrack: { flex: 1, height: 4, borderRadius: 999, overflow: 'hidden' } as ViewStyle,
  segFill: { width: '100%', height: '100%', borderRadius: 999, transformOrigin: 'left center' } as ViewStyle,
  stepLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontVariant: ['tabular-nums'] } as TextStyle,
  stage: { flex: 1, minHeight: 0, marginTop: 4, position: 'relative', overflow: 'hidden' } as ViewStyle,
  slide: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' } as ViewStyle,
  sceneWrap: { flex: 1, minHeight: 0 } as ViewStyle,
  copyWrap: { paddingTop: 12, paddingBottom: 2, minHeight: 184 } as ViewStyle,
  title: { fontFamily: 'Inter_500Medium', fontSize: 30, lineHeight: 35, letterSpacing: -0.6, maxWidth: 340 } as TextStyle,
  description: { fontFamily: 'Inter_500Medium', fontSize: 16, lineHeight: 24, marginTop: 9, maxWidth: 350 } as TextStyle,
  mascotHero: { position: 'absolute', left: 0, top: 0, zIndex: 8 } as ViewStyle,
  mascotShadow: {
    position: 'absolute',
    left: '16%',
    right: '16%',
    bottom: -6,
    height: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(0, 0, 0, 0.20)',
  } as ViewStyle,
  speechBubble: {
    position: 'absolute',
    top: -4,
    paddingVertical: 8,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  } as ViewStyle,
  speechRight: { left: '78%' } as ViewStyle,
  speechLeft: { right: '78%' } as ViewStyle,
  speechText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 } as TextStyle,
  footer: { paddingTop: 8, paddingBottom: 4 } as ViewStyle,
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 } as ViewStyle,
  backBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  ctaContainer: { flex: 1 } as ViewStyle,
  ctaBtn: { width: '100%', height: 54, paddingHorizontal: 22, borderRadius: 27, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' } as ViewStyle,
  ctaText: { fontFamily: 'Inter_600SemiBold', fontSize: 16 } as TextStyle,
  footerHint: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
    minHeight: 16,
  } as TextStyle,
  washWrap: { position: 'absolute', top: 0, left: 0, right: 0, height: 320, overflow: 'hidden' } as ViewStyle,
})
