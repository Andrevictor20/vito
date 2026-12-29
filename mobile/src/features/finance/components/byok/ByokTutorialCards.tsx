import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { VitoMascot } from '../../../../components/common/VitoMascot';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../../icons/ProtoUiIcons';
import { PressableScale } from '../../../../theme/vitoMotion';
import { useTheme } from '../../../../context/ThemeContext';
import { hapticFeedback, springs } from '../../../../theme/motion';
import { tabularNumbers } from '../../../../theme/tokens';
import { clampWithRubberBand, resolveSwipeTargetIndex } from '../../../../utils/navigation/pagerNavigation';

interface FinCardStep {
  icon: ProtoUiIconName;
  bubble: string;
  mascotState: 'gentleman' | 'happy' | 'idle';
  title: string;
  text: string;
  bullets: string[];
  tone: 'green' | 'blue' | 'fin';
}

const CARDS: readonly FinCardStep[] = [
  {
    icon: 'lock-outline',
    bubble: 'Só leitura, prometo',
    mascotState: 'gentleman',
    tone: 'green',
    title: 'Privacidade total no seu aparelho',
    text: 'Seus dados bancários vão direto para o seu espaço pessoal, sem intermediários terceiros.',
    bullets: [
      'Acesso somente leitura (nunca movimenta dinheiro)',
      'Suas chaves ficam guardadas com segurança neste aparelho',
    ],
  },
  {
    icon: 'vpn-key',
    bubble: 'Leva menos de 1 min',
    mascotState: 'happy',
    tone: 'blue',
    title: 'Chave gratuita na Pluggy',
    text: 'Você cria suas credenciais gratuitas no painel da Pluggy e o Vito reconhece ao colar.',
    bullets: [
      'Passo a passo guiado na próxima tela',
      'Detecção automática do Client ID e Client Secret',
    ],
  },
  {
    icon: 'account-balance',
    bubble: 'Direto no seu banco',
    mascotState: 'idle',
    tone: 'fin',
    title: 'Autorização no app oficial',
    text: 'Você escolhe seus bancos e autoriza com sua biometria direto no aplicativo de cada instituição.',
    bullets: [
      'Compatível com os principais bancos do Brasil',
      'Revogue o consentimento quando quiser em Bancos',
    ],
  },
];

const FinSegBar: React.FC<{
  idx: number;
  progress: SharedValue<number>;
  trackColor: string;
  fillColor: string;
}> = ({ idx, progress, trackColor, fillColor }) => {
  const fillStyle = useAnimatedStyle(() => {
    const raw = progress.value - idx + 1;
    const ratio = raw < 0 ? 0 : raw > 1 ? 1 : raw;
    return { transform: [{ scaleX: ratio }] };
  });
  return (
    <View style={[styles.segTrack, { backgroundColor: trackColor }]}>
      <Animated.View style={[styles.segFill, { backgroundColor: fillColor }, fillStyle]} />
    </View>
  );
};

interface Props {
  onDone: () => void;
}

/**
 * Onboarding financeiro de conexão — segue exatamente o padrão visual DS v6 / protótipo:
 * barra segmentada com "1 de 3", wash semântico, mascote + balão, tipografia Inter e rodapé circular + CTA.
 */
export const ByokTutorialCards: React.FC<Props> = ({ onDone }) => {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [stageWidth, setStageWidth] = useState(Math.max(260, width - 44));
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const progress = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const widthSV = useSharedValue(stageWidth);

  const count = CARDS.length;
  const last = count - 1;
  const isLast = index === last;
  const activeCard = CARDS[index];

  const syncIndex = (nextIdx: number) => {
    if (nextIdx === indexRef.current) return;
    hapticFeedback.selection();
    indexRef.current = nextIdx;
    setIndex(nextIdx);
  };

  const goTo = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(last, nextIdx));
    syncIndex(clamped);
    progress.value = withSpring(clamped, springs.pagerSnap);
  };

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-14, 14])
        .failOffsetY([-12, 12])
        .onStart(() => {
          dragStart.value = progress.value;
        })
        .onUpdate((e) => {
          const w = widthSV.value > 0 ? widthSV.value : 320;
          progress.value = clampWithRubberBand(dragStart.value - e.translationX / w, 0, last);
        })
        .onEnd((e) => {
          const w = widthSV.value > 0 ? widthSV.value : 320;
          const target = resolveSwipeTargetIndex({
            startIndex: indexRef.current,
            currentProgress: progress.value,
            velocityX: e.velocityX,
            pageWidth: w,
            count,
            distanceThreshold: 0.2,
            velocityThreshold: 450,
          });
          scheduleOnRN(syncIndex, target);
          progress.value = withSpring(target, springs.pagerSnap);
        }),
    [count, dragStart, last, progress, widthSV],
  );

  const tonePalette = (tone: FinCardStep['tone']) => {
    if (tone === 'blue') return { fg: colors.blue, bg: colors.blueBg };
    if (tone === 'fin') return { fg: colors.fin, bg: colors.finBg };
    return { fg: colors.acc, bg: colors.greenBg };
  };

  const trackStyle = useAnimatedStyle(() => {
    const w = widthSV.value > 0 ? widthSV.value : 320;
    return { transform: [{ translateX: -progress.value * w }] };
  });

  return (
    <View style={styles.root}>
      <View style={styles.topRow}>
        <Text style={[styles.eyebrowTitle, { color: colors.ink }]}>Pluggy · Open Finance</Text>
        <PressableScale onPress={onDone} accessibilityRole="button" accessibilityLabel="Pular introdução">
          <View style={[styles.skipPill, { backgroundColor: colors.surfaceContainer, borderColor: colors.line }]}>
            <Text style={[styles.skipText, { color: colors.ink }]}>{isLast ? 'Configurar' : 'Pular'}</Text>
          </View>
        </PressableScale>
      </View>

      <View style={styles.progRow}>
        <View style={styles.segRow}>
          {CARDS.map((c, idx) => (
            <FinSegBar
              key={c.title}
              idx={idx}
              progress={progress}
              trackColor={colors.line}
              fillColor={colors.ink}
            />
          ))}
        </View>
        <Text style={[styles.stepCounter, tabularNumbers, { color: colors.muted }]}>
          {`${index + 1} de ${count}`}
        </Text>
      </View>

      <View style={styles.mascotStage}>
        <VitoMascot size={74} state={activeCard.mascotState} animated />
        <View style={[styles.speechPill, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}>
          <Text style={[styles.speechText, { color: colors.ink }]}>{activeCard.bubble}</Text>
        </View>
      </View>

      <GestureDetector gesture={pan}>
        <View
          style={styles.pagerWrap}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (w > 0 && Math.abs(w - stageWidth) > 1) {
              setStageWidth(w);
              widthSV.value = w;
            }
          }}
        >
          <Animated.View style={[styles.trackRow, { width: stageWidth * count }, trackStyle]}>
            {CARDS.map((item) => {
              const tp = tonePalette(item.tone);
              return (
                <View key={item.title} style={[styles.slideSlot, { width: stageWidth }]}>
                  <View style={[styles.card, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}>
                    <View style={[styles.iconBadge, { backgroundColor: tp.bg }]}>
                      <ProtoUiIcon name={item.icon} size={24} color={tp.fg} />
                    </View>

                    <Text style={[styles.title, { color: colors.ink }]}>{item.title}</Text>
                    <Text style={[styles.bodyText, { color: colors.muted }]}>{item.text}</Text>

                    <View style={[styles.bulletsBox, { borderTopColor: colors.hairline }]}>
                      {item.bullets.map((b) => (
                        <View key={b} style={styles.bulletRow}>
                          <ProtoUiIcon name="check-circle" size={18} color={colors.acc} />
                          <Text style={[styles.bulletText, { color: colors.ink }]}>{b}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                </View>
              );
            })}
          </Animated.View>
        </View>
      </GestureDetector>

      <View style={styles.footer}>
        <View style={styles.footerRow}>
          <Pressable
            disabled={index === 0}
            onPress={() => goTo(index - 1)}
            accessibilityRole="button"
            accessibilityLabel="Voltar um passo"
            style={[
              styles.backBtn,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: colors.line,
                opacity: index === 0 ? 0.35 : 1,
                transform: [{ scale: index === 0 ? 0.92 : 1 }],
              },
            ]}
          >
            <ProtoUiIcon name="arrow-back" size={20} color={colors.ink} />
          </Pressable>

          <PressableScale
            containerStyle={styles.ctaContainer}
            style={[styles.ctaBtn, { backgroundColor: colors.ink }]}
            onPress={() => (isLast ? onDone() : goTo(index + 1))}
            accessibilityRole="button"
            accessibilityLabel={isLast ? 'Começar conexão' : 'Continuar'}
          >
            <Text style={[styles.ctaText, { color: colors.onPrimary }]}>
              {isLast ? 'Começar conexão' : 'Continuar'}
            </Text>
            <ProtoUiIcon name="arrow-forward" size={18} color={colors.onPrimary} />
          </PressableScale>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'space-between', paddingTop: 4, position: 'relative' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  eyebrowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 18, letterSpacing: -0.2 },
  skipPill: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipText: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5 },
  progRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  segRow: { flex: 1, flexDirection: 'row', gap: 6 },
  segTrack: { flex: 1, height: 4, borderRadius: 999, overflow: 'hidden' },
  segFill: { width: '100%', height: '100%', borderRadius: 999, transformOrigin: 'left center' },
  stepCounter: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  mascotStage: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18, marginBottom: 8 },
  speechPill: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  speechText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  pagerWrap: { flex: 1, overflow: 'hidden', justifyContent: 'center', minHeight: 280 },
  trackRow: { flexDirection: 'row', alignItems: 'stretch' },
  slideSlot: { paddingHorizontal: 2, justifyContent: 'center' },
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
    gap: 12,
  },
  iconBadge: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Inter_500Medium', fontSize: 26, lineHeight: 31, letterSpacing: -0.5, marginTop: 2 },
  bodyText: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22 },
  bulletsBox: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14, marginTop: 4, gap: 10 },
  bulletRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bulletText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  footer: { paddingTop: 14, paddingBottom: 6 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaContainer: {
    flex: 1,
  },
  ctaBtn: {
    width: '100%',
    height: 54,
    paddingHorizontal: 22,
    borderRadius: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: { fontFamily: 'Inter_600SemiBold', fontSize: 15.5 },
});
