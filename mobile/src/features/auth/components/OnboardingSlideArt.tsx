import React from 'react'
import {
  StyleSheet,
  Text,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import Animated from 'react-native-reanimated'
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons'
import { withHexAlpha } from '../../finance/utils/financeHelpers'
import type { LoginPalette } from '../utils/loginPalette'
import { Bar, CountUpText, EnterItem, MiniSwitch, TypingDots, usePulse } from './onboardingArtParts'
import {
  ONBOARDING_COUNT_UP_MS,
  ONBOARDING_FIN_TARGET,
} from '../utils/onboardingMotion'

export interface OnboardingSlideArtProps {
  slideIndex: number
  active: boolean
  reduceMotion: boolean
  palette: LoginPalette
}

/**
 * Artes vivas das 5 cenas do Onboarding em paridade 1:1 com o protótipo Vito reorganizado (.ob-s0..ob-s4).
 */
export const OnboardingSlideArt: React.FC<OnboardingSlideArtProps> = ({
  slideIndex,
  active,
  reduceMotion,
  palette,
}) => {
  const pulse = usePulse(active, reduceMotion)
  const delays = [60, 200, 300]

  if (slideIndex === 0) {
    return (
      <View style={styles.sceneBox}>
        <EnterItem active={active} reduceMotion={reduceMotion} delay={delays[0]} style={styles.s0BubblePos}>
          <View
            style={[
              styles.obBubble,
              {
                backgroundColor: palette.surf,
                borderColor: palette.line,
                transform: [{ rotate: '1.5deg' }],
              },
            ]}
          >
            <Text style={[styles.obBubbleText, { color: palette.ink }]}>
              Me lembra de pagar o boleto sexta e resume meus e-mails
            </Text>
          </View>
        </EnterItem>

        <EnterItem active={active} reduceMotion={reduceMotion} delay={delays[2]} style={styles.s0CardPos}>
          <View
            style={[
              styles.obCard,
              {
                backgroundColor: palette.bg,
                borderColor: palette.line,
                transform: [{ rotate: '-1deg' }],
              },
            ]}
          >
            <View style={styles.obRow}>
              <View style={[styles.tile, { backgroundColor: palette.purpleBg }]}>
                <ProtoUiIcon name="auto-awesome" size={20} color={palette.purple} />
              </View>
              <View style={styles.grow}>
                <Text style={[styles.rowTitle, { color: palette.ink }]} numberOfLines={1}>
                  Pronto, organizado
                </Text>
                <Text style={[styles.rowSub, { color: palette.muted }]} numberOfLines={1}>
                  Lembrete criado · resumo a caminho
                </Text>
              </View>
              <TypingDots active={active} reduceMotion={reduceMotion} color={palette.purple} />
            </View>
          </View>
        </EnterItem>
      </View>
    )
  }

  if (slideIndex === 1) {
    const rows = [
      { title: 'Reunião com a equipe', sub: 'Hoje · 10h', done: true },
      { title: 'Pagar o boleto', sub: 'Sexta · 9h · prioridade alta', done: true },
      { title: 'Treino', sub: 'Hoje · 18h', done: false },
    ]
    return (
      <View style={styles.sceneBox}>
        <EnterItem active={active} reduceMotion={reduceMotion} delay={delays[0]} style={styles.s1ChipPos}>
          <View
            style={[
              styles.obChip,
              {
                backgroundColor: palette.bg,
                borderColor: palette.line,
                transform: [{ rotate: '-2deg' }],
              },
            ]}
          >
            <ProtoUiIcon name="calendar-today" size={16} color={palette.blue} />
            <Text style={[styles.chipText, { color: palette.ink }]}>Sexta · 3 planos</Text>
          </View>
        </EnterItem>

        <EnterItem active={active} reduceMotion={reduceMotion} delay={delays[1]} style={styles.s1CardPos}>
          <View
            style={[
              styles.obCard,
              {
                backgroundColor: palette.bg,
                borderColor: palette.line,
                transform: [{ rotate: '-1.2deg' }],
              },
            ]}
          >
            {rows.map((r, i) => (
              <View
                key={r.title}
                style={[
                  styles.obRow,
                  i > 0 && { marginTop: 11, paddingTop: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.hairline },
                ]}
              >
                <View
                  style={[
                    styles.obCheck,
                    r.done
                      ? { backgroundColor: palette.acc, borderColor: palette.acc }
                      : { borderColor: palette.muted, backgroundColor: 'transparent' },
                  ]}
                >
                  {r.done ? <ProtoUiIcon name="check" size={15} color={palette.bg} /> : null}
                </View>
                <View style={styles.grow}>
                  <Text style={[styles.rowTitle, { color: palette.ink }]} numberOfLines={1}>
                    {r.title}
                  </Text>
                  <Text style={[styles.rowSub, { color: palette.muted }]} numberOfLines={1}>
                    {r.sub}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </EnterItem>
      </View>
    )
  }

  if (slideIndex === 2) {
    return (
      <View style={styles.sceneBox}>
        <EnterItem active={active} reduceMotion={reduceMotion} delay={80} style={styles.s2CardPos}>
          <View
            style={[
              styles.obCard,
              {
                backgroundColor: palette.bg,
                borderColor: palette.line,
                transform: [{ rotate: '1.2deg' }],
              },
            ]}
          >
            <View style={styles.obRow}>
              <View style={[styles.tile, { backgroundColor: palette.finBg }]}>
                <ProtoUiIcon name="schedule" size={20} color={palette.fin} />
              </View>
              <View style={styles.grow}>
                <Text style={[styles.rowTitle, { color: palette.ink }]} numberOfLines={1}>
                  Resumo da manhã
                </Text>
                <Text style={[styles.rowSub, { color: palette.muted }]} numberOfLines={1}>
                  Todo dia · 7h30
                </Text>
              </View>
              <MiniSwitch on onColor={palette.ink} offColor={palette.line} thumbColor={palette.bg} />
            </View>

            <View
              style={[
                styles.obRow,
                { marginTop: 11, paddingTop: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.hairline },
              ]}
            >
              <View style={[styles.tile, { backgroundColor: palette.greenBg }]}>
                <ProtoUiIcon name="trending-up" size={20} color={palette.acc} />
              </View>
              <View style={styles.grow}>
                <Text style={[styles.rowTitle, { color: palette.ink }]} numberOfLines={1}>
                  Monitor de preços
                </Text>
                <Text style={[styles.rowSub, { color: palette.muted }]} numberOfLines={1}>
                  Menor preço R$ 3.289,90
                </Text>
              </View>
              <MiniSwitch on onColor={palette.ink} offColor={palette.line} thumbColor={palette.bg} />
            </View>
          </View>
        </EnterItem>

        <EnterItem active={active} reduceMotion={reduceMotion} delay={260} style={styles.s2Card2Pos}>
          <View
            style={[
              styles.obCardCompact,
              {
                backgroundColor: palette.bg,
                borderColor: palette.line,
                transform: [{ rotate: '-1.5deg' }],
              },
            ]}
          >
            <View style={styles.obRow}>
              <View style={[styles.obRing, { borderColor: palette.line }]}>
                <View style={[styles.obRingArc, { borderTopColor: palette.acc, borderRightColor: palette.acc }]} />
                <Text style={[styles.obRingText, { color: palette.ink }]}>2/4</Text>
              </View>
              <View style={styles.grow}>
                <Text style={[styles.rowTitle, { color: palette.ink }]} numberOfLines={1}>
                  Rotinas de hoje
                </Text>
                <Text style={[styles.rowSub, { color: palette.muted }]} numberOfLines={1}>
                  2 de 4 feitas · sem esforço
                </Text>
              </View>
            </View>
          </View>
        </EnterItem>
      </View>
    )
  }

  if (slideIndex === 3) {
    const bars = [
      { pct: 34, hot: false },
      { pct: 52, hot: false },
      { pct: 26, hot: false },
      { pct: 68, hot: false },
      { pct: 100, hot: true },
      { pct: 44, hot: false },
      { pct: 20, hot: false },
    ]
    const softGreen = withHexAlpha(palette.acc, 0.45)

    return (
      <View style={styles.sceneBox}>
        <EnterItem active={active} reduceMotion={reduceMotion} delay={60} style={styles.s3ChipPos}>
          <View
            style={[
              styles.obChip,
              {
                backgroundColor: palette.bg,
                borderColor: palette.line,
                transform: [{ rotate: '-2deg' }],
              },
            ]}
          >
            <ProtoUiIcon name="credit-card" size={16} color={palette.ink} />
            <Text style={[styles.chipText, { color: palette.ink }]}>Fatura fecha amanhã</Text>
          </View>
        </EnterItem>

        <EnterItem active={active} reduceMotion={reduceMotion} delay={200} style={styles.s3CardPos}>
          <View
            style={[
              styles.obCard,
              {
                backgroundColor: palette.bg,
                borderColor: palette.line,
                transform: [{ rotate: '-1deg' }],
              },
            ]}
          >
            <View style={styles.obRow}>
              <View style={styles.grow}>
                <Text style={[styles.rowSub, { color: palette.muted, marginTop: 0 }]}>Saldo livre estimado</Text>
                <CountUpText
                  active={active}
                  reduceMotion={reduceMotion}
                  target={ONBOARDING_FIN_TARGET}
                  durationMs={ONBOARDING_COUNT_UP_MS}
                  style={[styles.obNum, { color: palette.ink }]}
                />
                <Text style={[styles.rowSub, { color: palette.muted }]}>Depois das contas do mês</Text>
              </View>
              <View style={[styles.tile, { backgroundColor: palette.greenBg }]}>
                <ProtoUiIcon name="wallet" size={20} color={palette.acc} />
              </View>
            </View>

            <View style={styles.obBarsRow}>
              {bars.map((b, idx) => (
                <View key={idx} style={styles.obBarSlot}>
                  <Bar
                    active={active}
                    reduceMotion={reduceMotion}
                    idx={idx}
                    pct={b.pct}
                    maxHeight={46}
                    color={b.hot ? palette.acc : softGreen}
                  />
                </View>
              ))}
            </View>
          </View>
        </EnterItem>
      </View>
    )
  }

  const avatars = ['MC', 'DR', 'PN']
  const softPink = withHexAlpha(palette.purple, 0.36)

  return (
    <View style={styles.sceneBox}>
      <EnterItem active={active} reduceMotion={reduceMotion} delay={60} style={styles.s4ChipPos}>
        <View
          style={[
            styles.obChip,
            {
              backgroundColor: palette.bg,
              borderColor: palette.line,
              transform: [{ rotate: '-2deg' }],
            },
          ]}
        >
          <Animated.View style={[styles.presenceDot, { backgroundColor: palette.acc }, pulse]} />
          <Text style={[styles.chipText, { color: palette.ink }]}>3 online agora</Text>
        </View>
      </EnterItem>

      <EnterItem active={active} reduceMotion={reduceMotion} delay={200} style={styles.s4CardPos}>
        <View
          style={[
            styles.obCard,
            {
              backgroundColor: palette.bg,
              borderColor: palette.line,
              transform: [{ rotate: '0.6deg' }],
            },
          ]}
        >
          <View style={styles.obRow}>
            <View style={[styles.tile, { backgroundColor: palette.purpleBg }]}>
              <ProtoUiIcon name="flight" size={20} color={palette.purple} />
            </View>
            <View style={styles.grow}>
              <Text style={[styles.rowTitle, { color: palette.ink }]} numberOfLines={1}>
                Viagem em grupo
              </Text>
              <Text style={[styles.rowSub, { color: palette.muted }]} numberOfLines={1}>
                Para onde a gente vai?
              </Text>
            </View>
            <View style={styles.avatarsRow}>
              {avatars.map((initials, idx) => (
                <View
                  key={initials}
                  style={[
                    styles.avatarBadge,
                    { backgroundColor: palette.surf, borderColor: palette.bg, marginLeft: idx === 0 ? 0 : -8 },
                  ]}
                >
                  <Text style={[styles.avatarBadgeText, { color: palette.ink }]}>{initials}</Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.obVote}>
            <View style={styles.vRow}>
              <Text style={[styles.vLabel, { color: palette.ink }]}>Praia</Text>
              <View style={[styles.vTrack, { backgroundColor: palette.surf }]}>
                <View style={[styles.vFill, { width: '68%', backgroundColor: palette.purple }]} />
              </View>
              <Text style={[styles.vPct, { color: palette.ink }]}>68%</Text>
            </View>
            <View style={[styles.vRow, { marginTop: 10 }]}>
              <Text style={[styles.vLabel, { color: palette.ink }]}>Serra</Text>
              <View style={[styles.vTrack, { backgroundColor: palette.surf }]}>
                <View style={[styles.vFill, { width: '32%', backgroundColor: softPink }]} />
              </View>
              <Text style={[styles.vPct, { color: palette.ink }]}>32%</Text>
            </View>
          </View>
        </View>
      </EnterItem>
    </View>
  )
}

const styles = StyleSheet.create({
  sceneBox: { flex: 1, width: '100%', position: 'relative' } as ViewStyle,
  s0BubblePos: { position: 'absolute', right: 0, top: 6, maxWidth: '64%' } as ViewStyle,
  s0CardPos: { position: 'absolute', left: 0, bottom: '4%', width: '88%', maxWidth: 308 } as ViewStyle,
  s1ChipPos: { position: 'absolute', left: 0, top: '24%' } as ViewStyle,
  s1CardPos: { position: 'absolute', left: 0, bottom: '3%', width: '86%', maxWidth: 300 } as ViewStyle,
  s2CardPos: { position: 'absolute', right: 0, bottom: '18%', width: '84%', maxWidth: 296 } as ViewStyle,
  s2Card2Pos: { position: 'absolute', left: 0, bottom: '2%', width: '76%', maxWidth: 264 } as ViewStyle,
  s3ChipPos: { position: 'absolute', left: 0, top: '24%' } as ViewStyle,
  s3CardPos: { position: 'absolute', left: 0, bottom: '3%', width: '90%', maxWidth: 316 } as ViewStyle,
  s4ChipPos: { position: 'absolute', left: 0, top: '4%' } as ViewStyle,
  s4CardPos: { position: 'absolute', left: 0, right: 0, bottom: '3%' } as ViewStyle,
  obBubble: {
    borderRadius: 18,
    borderBottomRightRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    paddingHorizontal: 15,
  } as ViewStyle,
  obBubbleText: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 21 } as TextStyle,
  obCard: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 14, paddingHorizontal: 16 } as ViewStyle,
  obCardCompact: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 11, paddingHorizontal: 14 } as ViewStyle,
  obChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  } as ViewStyle,
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 } as TextStyle,
  obRow: { flexDirection: 'row', alignItems: 'center', gap: 11, minWidth: 0 } as ViewStyle,
  grow: { flex: 1, minWidth: 0 } as ViewStyle,
  tile: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' } as ViewStyle,
  rowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20 } as TextStyle,
  rowSub: { fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, marginTop: 1 } as TextStyle,
  obCheck: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' } as ViewStyle,
  obRing: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  } as ViewStyle,
  obRingArc: {
    position: 'absolute',
    top: -5,
    left: -5,
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 5,
    borderColor: 'transparent',
    transform: [{ rotate: '45deg' }],
  } as ViewStyle,
  obRingText: { fontFamily: 'Inter_700Bold', fontSize: 13.5, fontVariant: ['tabular-nums'] } as TextStyle,
  obNum: { fontFamily: 'Inter_500Medium', fontSize: 32, lineHeight: 35, letterSpacing: -0.9, fontVariant: ['tabular-nums'], marginTop: 2 } as TextStyle,
  obBarsRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 46, marginTop: 12 } as ViewStyle,
  obBarSlot: { flex: 1, height: 46, justifyContent: 'flex-end' } as ViewStyle,
  presenceDot: { width: 8, height: 8, borderRadius: 4 } as ViewStyle,
  avatarsRow: { flexDirection: 'row', alignItems: 'center' } as ViewStyle,
  avatarBadge: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' } as ViewStyle,
  avatarBadgeText: { fontFamily: 'Inter_700Bold', fontSize: 11.5 } as TextStyle,
  obVote: { marginTop: 12 } as ViewStyle,
  vRow: { flexDirection: 'row', alignItems: 'center', gap: 10 } as ViewStyle,
  vLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 14, width: 44 } as TextStyle,
  vTrack: { flex: 1, height: 9, borderRadius: 999, overflow: 'hidden' } as ViewStyle,
  vFill: { height: '100%', borderRadius: 999 } as ViewStyle,
  vPct: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontVariant: ['tabular-nums'] } as TextStyle,
})
