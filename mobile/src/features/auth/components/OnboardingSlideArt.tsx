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
import { VitoGlassSurface } from '../../../components/glass'
import { MascotVectorRig } from '../../../components/mascot/MascotVectorRig'
import { EnterItem, Floaty, usePulse } from './onboardingArtParts'
import {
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
 * Artes animadas dos 4 slides do Onboarding (#vonb) em paridade com Vito-telas-atualizadas.html.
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
        <VitoGlassSurface variant="chip" borderRadius={999} style={styles.pill}>
          <Text style={[styles.pillText, { color: palette.ink }]}>{label}</Text>
        </VitoGlassSurface>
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
            style={{ width: 250, height: 250, borderRadius: 125, opacity: 0.28 }}
          />
        </Floaty>
        <MascotVectorRig size={210} state="gentleman" animated={!reduceMotion && active} />
        {pill('Agenda', styles.pillLeft, 0)}
        {pill('Gmail', styles.pillRight, 1.3 / 4)}
        {pill('Chat', styles.pillBottom, 2.4 / 4)}
      </View>
    )
  }

  if (slideIndex === 1) {
    return (
      <View style={styles.stack}>
        <EnterItem {...E(0)}>
          <View style={[styles.eventCard, { backgroundColor: palette.blueBg, borderLeftColor: palette.blue }]}>
            <Text style={[styles.evTime, { color: palette.muted }]}>FONTE 1 · SOMENTE LEITURA</Text>
            <Text style={[styles.evTitle, { color: palette.ink }]}>Google Agenda</Text>
            <Text style={[styles.evMeta, { color: palette.muted }]}>Últimos 7 dias sincronizados</Text>
          </View>
        </EnterItem>
        <EnterItem {...E(1)}>
          <View style={[styles.eventCard, { backgroundColor: palette.purpleBg, borderLeftColor: palette.purple }]}>
            <Text style={[styles.evTime, { color: palette.muted }]}>FONTE 2 · PRIORITÁRIOS</Text>
            <Text style={[styles.evTitle, { color: palette.ink }]}>Gmail</Text>
            <Text style={[styles.evMeta, { color: palette.muted }]}>Apenas e-mails importantes</Text>
          </View>
        </EnterItem>
        <EnterItem {...E(2)}>
          <VitoGlassSurface variant="card" borderRadius={16} style={styles.botRow}>
            <View style={[styles.botIconBox, { backgroundColor: palette.greenBg }]}>
              <Animated.View style={[styles.botDot, { backgroundColor: palette.acc }, pulse]} />
            </View>
            <View style={styles.botBody}>
              <Text style={[styles.botTitle, { color: palette.ink }]} numberOfLines={1}>+45 integrações no chat</Text>
              <Text style={[styles.botSub, { color: palette.muted }]} numberOfLines={1}>Conecte só quando precisar</Text>
            </View>
          </VitoGlassSurface>
        </EnterItem>
        <EnterItem {...E(3)} style={styles.sayWrap}>
          <View style={[styles.sayBubble, { backgroundColor: palette.ink }]}>
            <Text style={[styles.sayText, { color: palette.bg }]}>Pronto em 20s — ou pule e explore</Text>
          </View>
        </EnterItem>
      </View>
    )
  }

  if (slideIndex === 2) {
    const feedCards = [
      {
        tag: 'AGENDA',
        title: 'Preparei seu próximo compromisso',
        meta: 'Resumo dos últimos 7 dias pronto',
        cta: 'Ver resumo',
        accent: palette.blue,
        bg: palette.blueBg,
      },
      {
        tag: 'AÇÃO RÁPIDA',
        title: 'Pendência prioritária detectada',
        meta: 'Resolva em 1 toque direto no Feed',
        cta: 'Resolver',
        accent: palette.acc,
        bg: palette.greenBg,
      },
    ]
    return (
      <View style={styles.stack}>
        {feedCards.map((c, idx) => (
          <EnterItem key={c.tag} {...E(idx)}>
            <VitoGlassSurface variant="card" borderRadius={20} style={styles.finCard}>
              <View style={styles.bankRow}>
                <Animated.View style={[styles.bankDot, { backgroundColor: c.accent }, pulse]} />
                <Text style={[styles.evTime, { color: palette.muted }]}>{c.tag}</Text>
              </View>
              <Text style={[styles.evTitle, { color: palette.ink, marginTop: 6 }]}>{c.title}</Text>
              <Text style={[styles.evMeta, { color: palette.muted, marginBottom: 10 }]}>{c.meta}</Text>
              <View style={[styles.botCta, { backgroundColor: idx === 0 ? palette.ink : c.bg, alignSelf: 'flex-start' }]}>
                <Text style={[styles.botCtaText, { color: idx === 0 ? palette.bg : palette.ink }]}>{c.cta}</Text>
              </View>
            </VitoGlassSurface>
          </EnterItem>
        ))}
        <EnterItem {...E(2)}>
          <View style={[styles.bankRow, { justifyContent: 'center', marginTop: 2 }]}>
            <Animated.View style={[styles.bankDot, { backgroundColor: palette.acc }, pulse]} />
            <Text style={[styles.bankText, { color: palette.ink }]}>2 cards reais prontos antes do 1º comando</Text>
          </View>
        </EnterItem>
      </View>
    )
  }

  const memories = [
    { title: 'Tarefas padrão: Linear', sub: 'Roteamento aprendido', color: palette.blue, bg: palette.blueBg, cta: 'Editar', primary: false },
    { title: 'Pix Alvimar: Família', sub: 'Regra financeira ativa', color: palette.acc, bg: palette.greenBg, cta: 'Esquecer', primary: false },
    { title: 'Evento criado · Desfazer (10s)', sub: 'Ou fale “desfaz isso” na voz', color: palette.orange, bg: palette.orangeBg, cta: 'Desfazer', primary: true },
  ]

  return (
    <View style={styles.stack}>
      {memories.map((b, i) => (
        <EnterItem key={b.title} {...E(i)}>
          <VitoGlassSurface variant="card" borderRadius={18} style={styles.botRow}>
            <View style={[styles.botIconBox, { backgroundColor: b.bg }]}>
              <Animated.View style={[styles.botDot, { backgroundColor: b.color }, pulse]} />
            </View>
            <View style={styles.botBody}>
              <Text style={[styles.botTitle, { color: palette.ink }]} numberOfLines={1}>{b.title}</Text>
              <Text style={[styles.botSub, { color: palette.muted }]} numberOfLines={1}>{b.sub}</Text>
            </View>
            <View style={[styles.botCta, { backgroundColor: b.primary ? palette.ink : palette.btn }]}>
              <Text style={[styles.botCtaText, { color: b.primary ? palette.bg : palette.ink }]}>{b.cta}</Text>
            </View>
          </VitoGlassSurface>
        </EnterItem>
      ))}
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
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 3,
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
})
