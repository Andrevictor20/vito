import React, { useEffect } from 'react'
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
import type { DemoScene } from './demoScenes'
import { useTheme } from '../../../context/ThemeContext'
import { loginPalette, type LoginPalette } from '../utils/loginPalette'
import {
  CalIcon,
  CarIcon,
  MailIcon,
  RadarIcon,
  CheckCircleIcon,
} from '../../../icons/AppGlyphs'

export interface DemoActionCardProps {
  scene: DemoScene
  visible?: boolean
  reduceMotion?: boolean
}

export const DemoActionCard: React.FC<DemoActionCardProps> = ({
  scene,
  visible = true,
  reduceMotion = false,
}) => {
  const { colors, isDark } = useTheme()
  const palette = loginPalette(isDark)
  const card = scene.card

  const opacity = useSharedValue(visible && reduceMotion ? 1 : 0)
  const translateY = useSharedValue(visible && reduceMotion ? 0 : 10)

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
    opacity.value = withTiming(1, { duration: 420 })
    translateY.value = withTiming(0, { duration: 420 })
  }, [visible, reduceMotion, opacity, translateY])

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }))

  if (card.isCol) {
    return (
      <Animated.View style={[styles.cardWrap, cardAnimStyle]}>
        <View
          style={[
            styles.card,
            styles.cardCol,
            { backgroundColor: 'transparent', borderTopColor: colors.line, borderBottomColor: colors.line },
          ]}
        >
          <Text style={[styles.colHeader, { color: palette.muted }]}>
            {card.title}
          </Text>

          <View
            style={[
              styles.waBubble,
              {
                backgroundColor:
                  card.bubbleTone === 'red' ? palette.redBg : palette.greenBg,
              },
            ]}
          >
            {card.bubbleTitle ? (
              <Text style={[styles.bubbleTitle, { color: palette.ink }]}>
                {card.bubbleTitle}
              </Text>
            ) : null}
            <Text style={[styles.bubbleText, { color: palette.ink }]}>
              {card.bubbleText}
            </Text>
          </View>
        </View>
      </Animated.View>
    )
  }

  return (
    <Animated.View style={[styles.cardWrap, cardAnimStyle]}>
      <View
        style={[
          styles.card,
          { backgroundColor: 'transparent', borderTopColor: colors.line, borderBottomColor: colors.line },
        ]}
      >
        <View
          style={[
            styles.chip,
            { backgroundColor: getChipBg(card.kind, palette) },
          ]}
        >
          {renderChipIcon(card.kind, palette)}
        </View>

        <View style={styles.body}>
          <Text
            style={[styles.title, { color: palette.ink }]}
            numberOfLines={1}
          >
            {card.title}
          </Text>
          {card.subtitle ? (
            <Text
              style={[styles.subtitle, { color: palette.muted }]}
              numberOfLines={1}
            >
              {card.subtitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.trailing}>
          {renderTrailing(card, palette)}
        </View>
      </View>
    </Animated.View>
  )
}

function getChipBg(kind: string, palette: LoginPalette): string {
  switch (kind) {
    case 'agenda':
      return palette.blueBg
    case 'finance':
      return palette.finBg
    case 'email':
      return palette.redBg
    case 'radar':
      return palette.orangeBg
    case 'boleto':
    case 'tarefa':
    default:
      return palette.purpleBg
  }
}

function renderChipIcon(kind: string, palette: LoginPalette) {
  switch (kind) {
    case 'agenda':
      return <CalIcon color={palette.blue} size={20} />
    case 'finance':
      return <CarIcon color={palette.fin} size={20} />
    case 'email':
      return <MailIcon color={palette.red} size={20} />
    case 'radar':
      return <RadarIcon color={palette.orange} size={20} />
    case 'boleto':
    case 'tarefa':
    default:
      return <CheckCircleIcon color={palette.purple} size={20} />
  }
}

function renderTrailing(card: DemoScene['card'], palette: LoginPalette) {
  switch (card.trailing) {
    case 'check': {
      const checkColor = card.kind === 'boleto' || card.kind === 'tarefa'
        ? palette.purple
        : palette.acc
      return <CheckCircleIcon color={checkColor} size={20} />
    }
    case 'value':
      return (
        <Text style={[styles.trailingValue, { color: palette.ink }]}>
          {card.trailingValue}
        </Text>
      )
    case 'status':
      return (
        <View style={[styles.statusPill, { backgroundColor: palette.greenBg }]}>
          <Text style={[styles.statusText, { color: palette.acc }]}>
            {card.tagLabel || 'Ativo'}
          </Text>
        </View>
      )
    case 'tag': {
      const bg =
        card.tagTone === 'red'
          ? palette.redBg
          : card.tagTone === 'purple'
          ? palette.purpleBg
          : palette.greenBg
      const fg =
        card.tagTone === 'red'
          ? palette.red
          : card.tagTone === 'purple'
          ? palette.purple
          : palette.acc
      return (
        <View style={[styles.tag, { backgroundColor: bg }]}>
          <Text style={[styles.tagText, { color: fg }]}>
            {card.tagLabel || 'Urgente'}
          </Text>
        </View>
      )
    }
    default:
      return null
  }
}

const styles = StyleSheet.create({
  cardWrap: {
    marginTop: 9,
    width: '100%',
  } as ViewStyle,
  card: {
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
    backgroundColor: 'transparent',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  } as ViewStyle,
  cardCol: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 8,
  } as ViewStyle,
  colHeader: {
    fontSize: 12.5,
    fontFamily: 'Geist_600SemiBold',
  } as TextStyle,
  waBubble: {
    borderRadius: 12,
    borderBottomLeftRadius: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignSelf: 'flex-start',
  } as ViewStyle,
  bubbleTitle: {
    fontSize: 13,
    fontFamily: 'Geist_600SemiBold',
    marginBottom: 2,
  } as TextStyle,
  bubbleText: {
    fontSize: 13.5,
    fontFamily: 'Geist_400Regular',
    lineHeight: 19,
  } as TextStyle,
  chip: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  } as ViewStyle,
  body: {
    flex: 1,
    minWidth: 0,
  } as ViewStyle,
  title: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 14,
    lineHeight: 19,
    letterSpacing: -0.14,
  } as TextStyle,
  subtitle: {
    fontFamily: 'Geist_400Regular',
    fontSize: 12.5,
    marginTop: 2,
  } as TextStyle,
  trailing: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  } as ViewStyle,
  trailingValue: {
    fontFamily: 'Geist_700Bold',
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  } as ViewStyle,
  statusText: {
    fontSize: 11.5,
    fontFamily: 'Geist_600SemiBold',
  } as TextStyle,
  tag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  tagText: {
    fontSize: 11.5,
    fontFamily: 'Geist_600SemiBold',
  } as TextStyle,
})
