import React, { useEffect } from 'react'
import {
  StyleSheet,
  Text,
  View,
  type ViewStyle,
  type TextStyle,
} from 'react-native'
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { useTheme } from '../../../context/ThemeContext'
import { loginPalette } from '../utils/loginPalette'

export interface DemoVitoResponseProps {
  text: string
  visible: boolean
  dots: boolean
  reduceMotion?: boolean
}

/**
 * Resposta fluida do Vito à esquerda (sem balão, sem avatar) em paridade com login-vito.html:
 * .vito{position:relative;font-size:15px;line-height:1.45}
 * .vito .body{visibility:hidden}
 * .vito.on .body{visibility:visible;animation:rise .4s ease both}
 * .vito .dots{position:absolute;left:0;top:6px;display:none;gap:4px}
 * O texto permanece sempre no fluxo (com opacity 0 quando !visible) para reservar a altura exata.
 */
export const DemoVitoResponse: React.FC<DemoVitoResponseProps> = ({
  text,
  visible,
  dots,
  reduceMotion = false,
}) => {
  const { isDark } = useTheme()
  const palette = loginPalette(isDark)

  const opacity = useSharedValue(visible ? 1 : 0)
  const translateY = useSharedValue(visible ? 0 : 10)

  const dot1 = useSharedValue(0)
  const dot2 = useSharedValue(0)
  const dot3 = useSharedValue(0)

  const dot1Opacity = useSharedValue(0.3)
  const dot2Opacity = useSharedValue(0.3)
  const dot3Opacity = useSharedValue(0.3)

  useEffect(() => {
    cancelAnimation(opacity)
    cancelAnimation(translateY)
    if (!visible) {
      opacity.value = 0
      translateY.value = 10
      return
    }
    if (reduceMotion) {
      opacity.value = 1
      translateY.value = 0
      return
    }
    opacity.value = withTiming(1, { duration: 400 })
    translateY.value = withTiming(0, { duration: 400 })
  }, [visible, reduceMotion, opacity, translateY])

  useEffect(() => {
    const resetDots = () => {
      cancelAnimation(dot1)
      cancelAnimation(dot2)
      cancelAnimation(dot3)
      cancelAnimation(dot1Opacity)
      cancelAnimation(dot2Opacity)
      cancelAnimation(dot3Opacity)
      dot1.value = 0
      dot2.value = 0
      dot3.value = 0
      dot1Opacity.value = 0.3
      dot2Opacity.value = 0.3
      dot3Opacity.value = 0.3
    }
    if (!dots) {
      resetDots()
      return
    }
    const bounceY = () =>
      withRepeat(withSequence(withTiming(-3, { duration: 300 }), withTiming(0, { duration: 700 })), -1, false)
    const bounceOp = () =>
      withRepeat(withSequence(withTiming(1, { duration: 300 }), withTiming(0.3, { duration: 700 })), -1, false)

    dot1.value = bounceY()
    dot1Opacity.value = bounceOp()
    dot2.value = withDelay(150, bounceY())
    dot2Opacity.value = withDelay(150, bounceOp())
    dot3.value = withDelay(300, bounceY())
    dot3Opacity.value = withDelay(300, bounceOp())

    return resetDots
  }, [dots, dot1, dot2, dot3, dot1Opacity, dot2Opacity, dot3Opacity])

  const dot1Style = useAnimatedStyle(() => ({
    opacity: dot1Opacity.value,
    transform: [{ translateY: dot1.value }],
  }))
  const dot2Style = useAnimatedStyle(() => ({
    opacity: dot2Opacity.value,
    transform: [{ translateY: dot2.value }],
  }))
  const dot3Style = useAnimatedStyle(() => ({
    opacity: dot3Opacity.value,
    transform: [{ translateY: dot3.value }],
  }))
  const containerStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }))

  return (
    <View style={styles.wrapper}>
      {dots && (
        <View style={styles.dotsContainer}>
          <Animated.View style={[styles.dot, { backgroundColor: palette.muted }, dot1Style]} />
          <Animated.View style={[styles.dot, { backgroundColor: palette.muted }, dot2Style]} />
          <Animated.View style={[styles.dot, { backgroundColor: palette.muted }, dot3Style]} />
        </View>
      )}

      <Animated.View style={[styles.vitoContainer, containerStyle]}>
        <Text style={[styles.vitoText, { color: palette.ink }]}>
          {text}
        </Text>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    width: '100%',
  } as ViewStyle,
  vitoContainer: {
    alignSelf: 'flex-start',
    width: '100%',
  } as ViewStyle,
  vitoText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    lineHeight: 21.75,
  } as TextStyle,
  dotsContainer: {
    position: 'absolute',
    left: 0,
    top: 6,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    zIndex: 2,
  } as ViewStyle,
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  } as ViewStyle,
})
