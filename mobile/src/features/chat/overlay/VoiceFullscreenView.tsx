import React, { useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../../context/ThemeContext';
import { VitoMascot } from '../../../components/common/VitoMascot';
import { voiceStateToMascotAnim } from '../../../components/mascot/mascotPalettes';
import { VoiceFullscreenControls } from './VoiceFullscreenControls';
import {
  ConversationState,
  formatVoiceDuration,
  getPrototypeStateColor,
  getPrototypeSpeakerLabel,
  getPrototypeHint,
  getStateLabel,
  cleanVoiceText,
} from './voiceOverlayHelpers';
import { voiceFullscreenStyles as styles } from './voiceFullscreenStyles';
import type { ChatWhatsAppMessage } from '../../../types';

export interface VoiceFullscreenViewProps {
  state: ConversationState;
  transcript: string;
  audioLevel: number;
  durationSeconds: number;
  isMuted: boolean;
  onToggleMute: () => void;
  onClose: () => void;
  onSwitchToText: () => void;
  onTapOrb: () => void;
  whatsappCard?: ChatWhatsAppMessage | null;
  isSendingWhatsApp?: boolean;
  whatsAppSent?: boolean;
  onConfirmWhatsApp?: () => void;
  screenContext?: string;
  voice?: 'puck' | 'kore';
}

export const VoiceFullscreenView: React.FC<VoiceFullscreenViewProps> = ({
  state,
  transcript,
  audioLevel,
  durationSeconds,
  isMuted,
  onToggleMute,
  onClose,
  onSwitchToText,
  onTapOrb,
  whatsappCard,
  isSendingWhatsApp = false,
  whatsAppSent = false,
  onConfirmWhatsApp,
  screenContext,
  voice = 'puck',
}) => {
  const { colors, isDark } = useTheme();
  const stateColor = isMuted ? colors.muted : getPrototypeStateColor(state);

  const spinAnim = useSharedValue(0);
  const bobAnim = useSharedValue(1);
  const ring1Anim = useSharedValue(0);
  const ring2Anim = useSharedValue(0);

  useEffect(() => {
    spinAnim.value = 0;
    spinAnim.value = withRepeat(
      withTiming(1, {
        duration: state === 'THINKING' ? 2200 : 9000,
        easing: Easing.linear,
      }),
      -1,
      false
    );

    ring1Anim.value = 0;
    ring1Anim.value = withRepeat(
      withSequence(
        withTiming(1, {
          duration: 2200,
          easing: Easing.out(Easing.quad),
        }),
        withTiming(0, { duration: 0 })
      ),
      -1,
      false
    );

    ring2Anim.value = 0;
    ring2Anim.value = withDelay(
      900,
      withRepeat(
        withSequence(
          withTiming(1, {
            duration: 2200,
            easing: Easing.out(Easing.quad),
          }),
          withTiming(0, { duration: 0 })
        ),
        -1,
        false
      )
    );

    if (state === 'SPEAKING') {
      bobAnim.value = withRepeat(
        withSequence(
          withTiming(1.05, {
            duration: 550,
            easing: Easing.inOut(Easing.quad),
          }),
          withTiming(1.0, {
            duration: 550,
            easing: Easing.inOut(Easing.quad),
          })
        ),
        -1,
        false
      );
    } else {
      cancelAnimation(bobAnim);
      bobAnim.value = withTiming(1, { duration: 150 });
    }

    return () => {
      cancelAnimation(spinAnim);
      cancelAnimation(ring1Anim);
      cancelAnimation(ring2Anim);
      cancelAnimation(bobAnim);
    };
  }, [state, spinAnim, ring1Anim, ring2Anim, bobAnim]);

  const haloScale = 0.82 + Math.min(Math.max(audioLevel, 0), 1) * 0.35;
  const haloOpacity = isMuted ? 0.2 : state === 'THINKING' ? 0.85 : 0.65;

  const haloStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: haloScale },
      { rotate: `${spinAnim.value * 360}deg` },
    ],
  }));

  const ring1Style = useAnimatedStyle(() => ({
    opacity: interpolate(ring1Anim.value, [0, 0.4, 1], [0.55, 0.35, 0]),
    transform: [{ scale: interpolate(ring1Anim.value, [0, 1], [0.9, 1.65]) }],
  }));

  const ring2Style = useAnimatedStyle(() => ({
    opacity: interpolate(ring2Anim.value, [0, 0.4, 1], [0.55, 0.35, 0]),
    transform: [{ scale: interpolate(ring2Anim.value, [0, 1], [0.9, 1.65]) }],
  }));

  const orbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bobAnim.value }],
  }));

  const eqDelays = [0.1, 0.45, 0.25, 0.6, 0.3, 0.7, 0.15];

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {/* Top Bar (.vtop) */}
      <View style={styles.vtop}>
        <TouchableOpacity
          style={[styles.minBtn, { backgroundColor: colors.surf, borderColor: colors.line }]}
          onPress={onClose}
          activeOpacity={0.7}
          accessibilityLabel="Minimizar conversa por voz"
        >
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
            <Path
              d="M6 9l6 6 6-6"
              stroke={colors.ink}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </TouchableOpacity>

        <View style={styles.vctx}>
          <Text style={[styles.vctxTitle, { color: colors.ink }]}>Conversa por voz</Text>
          <Text style={[styles.vctxSub, { color: colors.muted }]}>
            {screenContext ? `Você está em ${screenContext}` : 'Você está no Chat'}
          </Text>
        </View>

        <View style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
          <Text style={[styles.vtime, { color: colors.muted }]}>
            {formatVoiceDuration(durationSeconds)}
          </Text>
        </View>
      </View>

      {/* Palco Central (.vstage) */}
      <View style={styles.stageSection}>
        <View style={styles.vstage}>
          {/* Halo Gradiente Dinâmico */}
          <Animated.View
            style={[
              styles.haloContainer,
              { opacity: haloOpacity },
              haloStyle,
            ]}
          >
            <View
              style={{
                width: 210,
                height: 210,
                borderRadius: 105,
                backgroundColor: stateColor,
                opacity: 0.24,
              }}
            />
          </Animated.View>

          {/* Anéis pulsantes */}
          {!isMuted && (
            <>
              <Animated.View
                style={[
                  styles.pulseRing,
                  { borderColor: stateColor },
                  ring1Style,
                ]}
              />
              <Animated.View
                style={[
                  styles.pulseRing,
                  { borderColor: stateColor },
                  ring2Style,
                ]}
              />
            </>
          )}

          {/* Orbe Central (.orb) com VitoMascot */}
          <TouchableOpacity
            activeOpacity={0.92}
            onPress={onTapOrb}
            accessibilityLabel="Tocar no Vito para interromper fala"
          >
            <Animated.View
              style={[
                styles.orb,
                {
                  backgroundColor: colors.bg,
                  borderColor: stateColor,
                  shadowColor: stateColor,
                },
                orbStyle,
              ]}
            >
              <VitoMascot
                size={84}
                animated={!isMuted}
                state={voiceStateToMascotAnim(state, isMuted)}
              />
            </Animated.View>
          </TouchableOpacity>
        </View>

        {/* Equalizador Harmônico de 7 Barras (.eq) */}
        <View style={styles.eq}>
          {eqDelays.map((delay, idx) => {
            const barH = isMuted
              ? 5
              : state === 'THINKING'
              ? 8 + Math.sin(delay * 10) * 4
              : Math.max(5, Math.min(22, 5 + audioLevel * 17 * (1 - delay * 0.4)));
            return (
              <View
                key={idx}
                style={[
                  styles.eqBar,
                  {
                    height: barH,
                    backgroundColor: stateColor,
                    opacity: isMuted ? 0.35 : 0.9,
                  },
                ]}
              />
            );
          })}
        </View>

        {/* Estado da Conversa (.vstate) */}
        <Text style={[styles.vstate, { color: stateColor }]}>
          {isMuted ? 'Microfone mudo' : getStateLabel(state)}
        </Text>

        {/* Dica de Uso (.vhint) */}
        <Text style={[styles.vhint, { color: colors.muted }]}>
          {getPrototypeHint(state, isMuted)}
        </Text>
      </View>

      {/* Legenda e Transcrição (.vcap) */}
      <View style={styles.vcap}>
        <Text style={[styles.vcapWho, { color: colors.muted }]}>
          {getPrototypeSpeakerLabel(state)}
        </Text>
        <Text
          style={[styles.vcapText, { color: colors.ink }]}
          numberOfLines={4}
          ellipsizeMode="tail"
        >
          {cleanVoiceText(transcript)}
        </Text>

        {whatsappCard && (
          <View style={[styles.whatsAppCard, { backgroundColor: colors.surf, borderColor: colors.line }]}>
            <View style={styles.whatsAppLeft}>
              <Text style={styles.whatsAppIcon}>💬</Text>
              <Text style={[styles.whatsAppText, { color: colors.ink }]} numberOfLines={1}>
                {whatsappCard.recipient_name || whatsappCard.recipient_phone || 'WhatsApp'}
              </Text>
            </View>
            <TouchableOpacity
              style={[
                styles.whatsAppBtn,
                (isSendingWhatsApp || whatsAppSent) && { opacity: 0.6 },
              ]}
              onPress={onConfirmWhatsApp}
              disabled={isSendingWhatsApp || whatsAppSent}
              activeOpacity={0.8}
            >
              {isSendingWhatsApp ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Text style={styles.whatsAppBtnText}>
                  {whatsAppSent ? 'Enviado ✓' : 'Confirmar Envio'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Controles Inferiores (.vctl) */}
      <VoiceFullscreenControls
        isMuted={isMuted}
        onToggleMute={onToggleMute}
        onClose={onClose}
        onSwitchToText={onSwitchToText}
      />
    </View>
  );
};
