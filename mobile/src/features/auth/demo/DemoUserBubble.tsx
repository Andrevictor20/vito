import React, { useEffect, useState } from 'react'
import {
  StyleSheet,
  View,
  Text,
  type ViewStyle,
  type TextStyle,
} from 'react-native'
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useTheme } from '../../../context/ThemeContext'
import { loginPalette } from '../utils/loginPalette'

export interface DemoUserBubbleProps {
  text: string
  typed: string
  complete: boolean
  photo?: boolean
  visible?: boolean
  reduceMotion?: boolean
}

/**
 * Bolha do usuário alinhada à direita em paridade com login-vito.html:
 * .user{
 *   opacity:0; align-self:flex-end; max-width:82%; background:var(--ink); color:var(--bg);
 *   padding:10px 14px; border-radius:20px 20px 5px 20px; font-size:15px; line-height:1.35;
 * }
 * .user.show{opacity:1; animation:rise .35s ease both}
 * Permanece no fluxo com opacity:0 antes de `.show` para reservar a altura exata da cena desde o início.
 */
export const DemoUserBubble: React.FC<DemoUserBubbleProps> = ({
  text,
  typed,
  complete,
  photo = false,
  visible = true,
  reduceMotion = false,
}) => {
  const { isDark } = useTheme()
  const palette = loginPalette(isDark)

  const opacity = useSharedValue(reduceMotion && visible ? 1 : 0)
  const translateY = useSharedValue(reduceMotion && visible ? 0 : 10)
  const [caretVisible, setCaretVisible] = useState(true)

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
    opacity.value = withTiming(1, { duration: 350 })
    translateY.value = withTiming(0, { duration: 350 })
  }, [visible, reduceMotion, opacity, translateY])

  const bubbleAnimStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }))

  // Caret piscando enquanto digita
  useEffect(() => {
    if (!visible || complete) {
      setCaretVisible(false)
      return
    }
    setCaretVisible(true)
    const interval = setInterval(() => {
      setCaretVisible((v) => !v)
    }, 400)
    return () => clearInterval(interval)
  }, [visible, complete])

  return (
    <Animated.View
      style={[
        styles.userBubble,
        { backgroundColor: palette.ink },
        bubbleAnimStyle,
      ]}
    >
      {photo && (
        <View
          style={[
            styles.photoCard,
            { backgroundColor: palette.photoPaper },
          ]}
        >
          <View
            style={[
              styles.photoLine,
              styles.photoLine1,
              { backgroundColor: palette.photoLine },
            ]}
          />
          <View
            style={[
              styles.photoLine,
              styles.photoLine2,
              { backgroundColor: palette.photoLine },
            ]}
          />
          <View
            style={[
              styles.photoLine,
              styles.photoLine3,
              { backgroundColor: palette.photoLine },
            ]}
          />
        </View>
      )}

      {/* Container com texto: o fantasma transparente reserva largura e altura exatas */}
      <View style={styles.textStack}>
        <Text
          style={[styles.ghostText, { color: palette.bg }]}
          accessible={false}
        >
          {text}
        </Text>

        <View style={styles.liveContainer}>
          <Text style={[styles.bubbleText, { color: palette.bg }]}>
            {typed}
            {visible && !complete && (
              <Text
                style={[
                  styles.caret,
                  { color: palette.bg, opacity: caretVisible ? 1 : 0 },
                ]}
              >
                |
              </Text>
            )}
          </Text>
        </View>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '82%',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderBottomRightRadius: 5,
  } as ViewStyle,
  photoCard: {
    width: 92,
    height: 58,
    borderRadius: 9,
    marginBottom: 8,
    padding: 10,
    position: 'relative',
    justifyContent: 'space-between',
  } as ViewStyle,
  photoLine: {
    height: 4,
    borderRadius: 2,
  } as ViewStyle,
  photoLine1: {
    width: 44,
  } as ViewStyle,
  photoLine2: {
    width: 62,
  } as ViewStyle,
  photoLine3: {
    width: 62,
  } as ViewStyle,
  textStack: {
    position: 'relative',
  } as ViewStyle,
  ghostText: {
    fontFamily: 'Geist_400Regular',
    fontSize: 15,
    lineHeight: 20.25,
    opacity: 0,
  } as TextStyle,
  liveContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  } as ViewStyle,
  bubbleText: {
    fontFamily: 'Geist_400Regular',
    fontSize: 15,
    lineHeight: 20.25,
  } as TextStyle,
  caret: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 15,
  } as TextStyle,
})
