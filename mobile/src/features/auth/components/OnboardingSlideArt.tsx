import React from 'react'
import {
  StyleSheet,
  Text,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import Animated from 'react-native-reanimated'
import { LinearGradient } from 'expo-linear-gradient'
import type { LoginPalette } from '../utils/loginPalette'
import { Bar, CountUpText, EnterItem, Floaty, MiniSwitch, usePulse } from './onboardingArtParts'
import {
  ONBOARDING_COUNT_UP_MS,
  ONBOARDING_FIN_TARGET,
  ONBOARDING_FLOAT_MS,
  ONBOARDING_GLOW_FLOAT_MS,
  ONBOARDING_IN_DELAYS,
} from '../utils/onboardingMotion'

export interface OnboardingSlideArtProps {
  slideIndex: number
  active: boolean
  reduceMotion: boolean
  palette: LoginPalette
}

/**
 * Artes animadas dos 5 slides do Onboarding em paridade com o protótipo canônico e DS v6 flat hairline.
 */
export const OnboardingSlideArt: React.FC<OnboardingSlideArtProps> = ({
  slideIndex,
  active,
  reduceMotion,
  palette,
}) => {
  const pulse = usePulse(active, reduceMotion)
  const E = (i: number) => ({ active, reduceMotion, delay: ONBOARDING_IN_DELAYS[i] })

  if (slideIndex === 0) {
    const pill = (label: string, pos: ViewStyle, phase: number) => (
      <Floaty
        key={label}
        active={active}
        reduceMotion={reduceMotion}
        ms={ONBOARDING_FLOAT_MS}
        phase={phase}
        fade
        style={[styles.pillFloat, pos]}
      >
        <View style={[styles.pill, { backgroundColor: palette.bg, borderColor: palette.line }]}>
          <Text style={[styles.pillText, { color: palette.ink }]}>{label}</Text>
        </View>
      </Floaty>
    )
    return (
      <View style={styles.artWrap}>
        <Floaty active={active} reduceMotion={reduceMotion} ms={ONBOARDING_GLOW_FLOAT_MS} style={styles.glowOrb}>
          <LinearGradient
            colors={[palette.blue, palette.purple, 'transparent']}
            locations={[0, 0.5, 1]}
            start={{ x: 0.2, y: 0.15 }}
            end={{ x: 0.85, y: 0.9 }}
            style={{ width: 250, height: 250, borderRadius: 125, opacity: 0.22 }}
          />
        </Floaty>
        <EnterItem {...E(0)} style={styles.convCardWrap}>
          <View style={[styles.convBubbleUser, { backgroundColor: palette.surf }]}>
            <Text style={[styles.convText, { color: palette.ink }]}>
              “Marca reunião sexta às 9h e me lembra do boleto”
            </Text>
          </View>
        </EnterItem>
        {pill('Plano', styles.pillLeft, 0)}
        {pill('Lembrete', styles.pillRight, 1.3 / 4)}
        {pill('Pronto, organizado', styles.pillBottom, 2.4 / 4)}
      </View>
    )
  }

  if (slideIndex === 1) {
    return (
      <View style={styles.stack}>
        <EnterItem {...E(0)}>
          <View style={[styles.eventCard, { backgroundColor: palette.blueBg, borderLeftColor: palette.blue }]}>
            <Text style={[styles.evTime, { color: palette.muted }]}>HOJE · 10H</Text>
            <Text style={[styles.evTitle, { color: palette.ink }]}>Reunião com a equipe</Text>
            <Text style={[styles.evMeta, { color: palette.muted }]}>Agenda organizada</Text>
          </View>
        </EnterItem>
        <EnterItem {...E(1)}>
          <View style={[styles.eventCard, { backgroundColor: palette.orangeBg, borderLeftColor: palette.orange }]}>
            <Text style={[styles.evTime, { color: palette.muted }]}>SEXTA · 9H · PRIORIDADE ALTA</Text>
            <Text style={[styles.evTitle, { color: palette.ink }]}>Pagar o boleto</Text>
            <Text style={[styles.evMeta, { color: palette.muted }]}>Lembrete confirmado</Text>
          </View>
        </EnterItem>
        <EnterItem {...E(2)}>
          <View style={[styles.eventCard, { backgroundColor: palette.greenBg, borderLeftColor: palette.acc }]}>
            <Text style={[styles.evTime, { color: palette.muted }]}>HOJE · 18H</Text>
            <Text style={[styles.evTitle, { color: palette.ink }]}>Treino</Text>
            <Text style={[styles.evMeta, { color: palette.muted }]}>Horário reservado</Text>
          </View>
        </EnterItem>
        <EnterItem {...E(3)} style={styles.sayWrap}>
          <View style={[styles.sayBubble, { backgroundColor: palette.ink }]}>
            <Text style={[styles.sayText, { color: palette.bg }]}>Pronto, organizado para hoje</Text>
          </View>
        </EnterItem>
      </View>
    )
  }

  if (slideIndex === 2) {
    const routines = [
      { title: 'Resumo da manhã', sub: 'Todo dia · 7h30', color: palette.orange, bg: palette.orangeBg, on: true },
      { title: 'Monitor de preços', sub: 'Menor preço R$ 3.289,90', color: palette.acc, bg: palette.greenBg, on: true },
      { title: 'Fatura chegando', sub: 'Avisa 3 dias antes', color: palette.blue, bg: palette.blueBg, on: false },
    ]
    return (
      <View style={styles.stack}>
        <EnterItem {...E(0)}>
          <View style={[styles.ringHeader, styles.flatCard, { backgroundColor: palette.bg, borderColor: palette.line }]}>
            <View style={[styles.ringOuter, { borderColor: palette.line }]}>
              <View style={[styles.ringArc, { borderTopColor: palette.acc, borderRightColor: palette.acc }]} />
              <Text style={[styles.ringCount, { color: palette.ink }]}>2/4</Text>
            </View>
            <View style={styles.botBody}>
              <Text style={[styles.botTitle, { color: palette.ink }]}>Rotinas de hoje</Text>
              <Text style={[styles.botSub, { color: palette.muted }]}>2 ativas vigiando agora</Text>
            </View>
          </View>
        </EnterItem>
        {routines.map((r, i) => (
          <EnterItem key={r.title} {...E(i + 1)}>
            <View style={[styles.botRow, styles.flatCard, { backgroundColor: palette.bg, borderColor: palette.line }]}>
              <View style={[styles.botIconBox, { backgroundColor: r.bg }]}>
                <Animated.View style={[styles.botDot, { backgroundColor: r.color }, pulse]} />
              </View>
              <View style={styles.botBody}>
                <Text style={[styles.botTitle, { color: palette.ink }]} numberOfLines={1}>{r.title}</Text>
                <Text style={[styles.botSub, { color: palette.muted }]} numberOfLines={1}>{r.sub}</Text>
              </View>
              <MiniSwitch on={r.on} onColor={palette.acc} offColor={palette.line} />
            </View>
          </EnterItem>
        ))}
      </View>
    )
  }

  if (slideIndex === 3) {
    const bars = [
      { label: 'S', pct: 38, color: palette.blue },
      { label: 'T', pct: 62, color: palette.purple },
      { label: 'Q', pct: 44, color: palette.acc },
      { label: 'Q', pct: 86, color: palette.orange },
      { label: 'S', pct: 58, color: palette.blue },
      { label: 'S', pct: 72, color: palette.purple },
      { label: 'D', pct: 40, color: palette.acc },
    ]
    return (
      <View style={styles.finWrap}>
        <EnterItem {...E(0)}>
          <View style={[styles.finCard, styles.flatCard, { backgroundColor: palette.bg, borderColor: palette.line }]}>
            <Text style={[styles.finLabel, { color: palette.muted }]}>Saldo livre do mês</Text>
            <CountUpText
              active={active}
              reduceMotion={reduceMotion}
              target={ONBOARDING_FIN_TARGET}
              durationMs={ONBOARDING_COUNT_UP_MS}
              style={[styles.finBal, { color: palette.ink }]}
            />
            <View style={styles.barsRow}>
              {bars.map((b, idx) => (
                <View key={`${b.label}-${idx}`} style={styles.barCol}>
                  <View style={styles.barTrack}>
                    <Bar active={active} reduceMotion={reduceMotion} idx={idx} pct={b.pct} color={b.color} />
                  </View>
                  <Text style={[styles.evMeta, { color: palette.muted, marginTop: 0 }]}>{b.label}</Text>
                </View>
              ))}
            </View>
            <View style={styles.bankRow}>
              <Animated.View style={[styles.bankDot, { backgroundColor: palette.acc }, pulse]} />
              <Text style={[styles.bankText, { color: palette.ink }]}>Categorias e faturas atualizadas sem susto</Text>
            </View>
          </View>
        </EnterItem>
      </View>
    )
  }

  const avatars = [
    { initials: 'MC', bg: palette.blueBg, color: palette.blue },
    { initials: 'DR', bg: palette.purpleBg, color: palette.purple },
    { initials: 'PN', bg: palette.greenBg, color: palette.acc },
  ]

  return (
    <View style={styles.stack}>
      <EnterItem {...E(0)}>
        <View style={[styles.finCard, styles.flatCard, { backgroundColor: palette.bg, borderColor: palette.line }]}>
          <Text style={[styles.botTitle, { color: palette.ink }]}>Votação: destino do feriado</Text>
          <Text style={[styles.botSub, { color: palette.muted, marginBottom: 12 }]}>
            Praia ou serra? Quem ainda não tem Vito vota pelo link.
          </Text>
          <View style={styles.voteMetaRow}>
            <Text style={[styles.voteLabel, { color: palette.ink }]}>Praia · 68%</Text>
            <Text style={[styles.voteLabel, { color: palette.muted }]}>Serra · 32%</Text>
          </View>
          <View style={[styles.voteTrack, { backgroundColor: palette.surf }]}>
            <View style={[styles.voteFillA, { backgroundColor: palette.purple }]} />
            <View style={[styles.voteFillB, { backgroundColor: palette.line }]} />
          </View>
          <View style={styles.avatarRow}>
            <View style={styles.avatarGroup}>
              {avatars.map((a, idx) => (
                <View
                  key={a.initials}
                  style={[
                    styles.avatar,
                    { backgroundColor: a.bg, borderColor: palette.bg, marginLeft: idx === 0 ? 0 : -8 },
                  ]}
                >
                  <Text style={[styles.avatarText, { color: a.color }]}>{a.initials}</Text>
                </View>
              ))}
            </View>
            <View style={styles.onlineWrap}>
              <Animated.View style={[styles.bankDot, { backgroundColor: palette.acc }, pulse]} />
              <Text style={[styles.onlineText, { color: palette.muted }]}>3 online agora</Text>
            </View>
          </View>
        </View>
      </EnterItem>
    </View>
  )
}

const styles = StyleSheet.create({
  artWrap: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  } as ViewStyle,
  glowOrb: {
    position: 'absolute',
    width: 270,
    height: 270,
    borderRadius: 135,
    overflow: 'hidden',
  } as ViewStyle,
  pillFloat: {
    position: 'absolute',
    alignSelf: 'flex-start',
  } as ViewStyle,
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  } as ViewStyle,
  flatCard: {
    borderWidth: StyleSheet.hairlineWidth,
  } as ViewStyle,
  pillLeft: { left: '2%', top: '20%' } as ViewStyle,
  pillRight: { right: 0, top: '34%' } as ViewStyle,
  pillBottom: { left: '10%', bottom: '14%' } as ViewStyle,
  pillText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 13,
  } as TextStyle,
  stack: {
    width: '100%',
    maxWidth: 310,
    gap: 10,
  } as ViewStyle,
  eventCard: {
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderLeftWidth: 4,
  } as ViewStyle,
  evTime: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  evTitle: {
    fontFamily: 'Geist_500Medium',
    fontSize: 15.5,
    marginTop: 2,
  } as TextStyle,
  evMeta: {
    fontFamily: 'Geist_400Regular',
    fontSize: 12,
    marginTop: 2,
  } as TextStyle,
  sayBubble: {
    alignSelf: 'flex-end',
    maxWidth: '90%',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderBottomRightRadius: 4,
  } as ViewStyle,
  sayText: {
    fontFamily: 'Geist_400Regular',
    fontSize: 13.5,
  } as TextStyle,
  sayWrap: {
    alignItems: 'flex-end',
  } as ViewStyle,
  finWrap: {
    width: '100%',
    alignItems: 'center',
  } as ViewStyle,
  finCard: {
    width: '100%',
    maxWidth: 310,
    padding: 18,
    borderRadius: 22,
  } as ViewStyle,
  finLabel: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
  } as TextStyle,
  finBal: {
    fontFamily: 'Geist_500Medium',
    fontSize: 36,
    lineHeight: 40,
    letterSpacing: -1.08,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    height: 84,
    marginTop: 16,
    marginBottom: 14,
  } as ViewStyle,
  bankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  } as ViewStyle,
  bankDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  } as ViewStyle,
  bankText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
  } as TextStyle,
  botRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 18,
  } as ViewStyle,
  botIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  botDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  } as ViewStyle,
  botBody: {
    flex: 1,
    minWidth: 0,
  } as ViewStyle,
  botTitle: {
    fontFamily: 'Geist_500Medium',
    fontSize: 14.5,
  } as TextStyle,
  botSub: {
    fontFamily: 'Geist_400Regular',
    fontSize: 12,
    marginTop: 1,
  } as TextStyle,
  botCta: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 14,
  } as ViewStyle,
  botCtaText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
  } as TextStyle,
  convCardWrap: { width: '100%', maxWidth: 290, alignItems: 'center' } as ViewStyle,
  convBubbleUser: { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18 } as ViewStyle,
  convText: { fontFamily: 'Geist_500Medium', fontSize: 15, lineHeight: 21, textAlign: 'center' } as TextStyle,
  ringHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18 } as ViewStyle,
  ringOuter: { width: 48, height: 48, borderRadius: 24, borderWidth: 3, alignItems: 'center', justifyContent: 'center', position: 'relative' } as ViewStyle,
  ringArc: { position: 'absolute', top: -3, left: -3, width: 48, height: 48, borderRadius: 24, borderWidth: 3, borderColor: 'transparent', transform: [{ rotate: '45deg' }] } as ViewStyle,
  ringCount: { fontFamily: 'Geist_600SemiBold', fontSize: 13, fontVariant: ['tabular-nums'] } as TextStyle,
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', gap: 4 } as ViewStyle,
  barTrack: { width: '100%', height: 84, justifyContent: 'flex-end' } as ViewStyle,
  voteMetaRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 } as ViewStyle,
  voteLabel: { fontFamily: 'Geist_600SemiBold', fontSize: 12.5, fontVariant: ['tabular-nums'] } as TextStyle,
  voteTrack: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', marginBottom: 14 } as ViewStyle,
  voteFillA: { flex: 68 } as ViewStyle,
  voteFillB: { flex: 32 } as ViewStyle,
  avatarRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' } as ViewStyle,
  avatarGroup: { flexDirection: 'row', alignItems: 'center' } as ViewStyle,
  avatar: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' } as ViewStyle,
  avatarText: { fontFamily: 'Geist_600SemiBold', fontSize: 11 } as TextStyle,
  onlineWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 } as ViewStyle,
  onlineText: { fontFamily: 'Geist_500Medium', fontSize: 12 } as TextStyle,
})
