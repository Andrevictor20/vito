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
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tabularNumbers } from '../../../theme/tokens';
import { PressableScale } from '../../../theme/vitoMotion';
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
  const stateColor = isMuted ? colors.muted : getPrototypeStateColor(state, isDark);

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
        <PressableScale
          style={[styles.minBtn, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.hairline }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Minimizar conversa por voz"
        >
          <ProtoUiIcon name="keyboard-arrow-down" size={22} color={colors.ink} />
        </PressableScale>

        <View style={styles.vctx}>
          <Text style={[styles.vctxTitle, { color: colors.ink }]}>Conversa por voz</Text>
          <Text style={[styles.vctxSub, { color: colors.muted }]} numberOfLines={1}>
            {screenContext ? `Em ${screenContext}` : 'Ao vivo · Chat'}
          </Text>
        </View>

        <View style={[styles.timePill, { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline }]}>
          <Text style={[styles.vtime, tabularNumbers, { color: colors.muted }]}>
            {formatVoiceDuration(durationSeconds)}
          </Text>
        </View>
      </View>

      {/* Palco Central (.vstage) */}
      <View style={styles.stageSection}>
        <View style={styles.vstage}>
          <Animated.View
            style={[
              styles.haloContainer,
              { opacity: haloOpacity },
              haloStyle,
            ]}
          >
            <View
              style={{
                width: 214,
                height: 214,
                borderRadius: 107,
                backgroundColor: stateColor,
                opacity: isDark ? 0.14 : 0.09,
              }}
            />
          </Animated.View>

          {!isMuted && state !== 'IDLE' && (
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

          {/* Orbe Central DS v6 com VitoMascot */}
          <TouchableOpacity
            activeOpacity={0.92}
            onPress={onTapOrb}
            accessibilityLabel="Tocar no Vito para interromper fala"
          >
            <Animated.View
              style={[
                styles.orb,
                {
                  backgroundColor: colors.surfaceContainerLow,
                  borderColor: colors.line,
                },
                orbStyle,
              ]}
            >
              <VitoMascot
                size={90}
                animated={!isMuted}
                state={voiceStateToMascotAnim(state, isMuted)}
              />
            </Animated.View>
          </TouchableOpacity>
        </View>

        {/* Waveform minimalista */}
        <View style={styles.eq}>
          {eqDelays.map((delay, idx) => {
            const barH = isMuted || state === 'IDLE'
              ? 4
              : state === 'THINKING'
              ? 8 + Math.sin(delay * 10) * 4
              : Math.max(4, Math.min(22, 5 + audioLevel * 17 * (1 - delay * 0.4)));
            return (
              <View
                key={idx}
                style={[
                  styles.eqBar,
                  {
                    height: barH,
                    backgroundColor: stateColor,
                    opacity: isMuted ? 0.3 : 0.9,
                  },
                ]}
              />
            );
          })}
        </View>

        {/* Estado em pílula tonal DS v6 */}
        <View style={[styles.statePill, { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline }]}>
          <View style={[styles.stateDot, { backgroundColor: stateColor }]} />
          <Text style={[styles.vstate, { color: colors.ink }]}>
            {isMuted ? 'Microfone mudo' : getStateLabel(state)}
          </Text>
        </View>

        {/* Dica de uso */}
        <Text style={[styles.vhint, { color: colors.muted }]}>
          {getPrototypeHint(state, isMuted)}
        </Text>
      </View>

      {/* Cartão editorial de legenda/transcrição (.vcap) */}
      <View style={styles.vcapWrap}>
        <View
          style={[
            styles.vcap,
            { backgroundColor: colors.surfaceContainerLow, borderColor: colors.hairline },
          ]}
        >
          <View style={styles.vcapHead}>
            <View style={[styles.vcapDot, { backgroundColor: stateColor }]} />
            <Text style={[styles.vcapWho, { color: colors.muted }]}>
              {getPrototypeSpeakerLabel(state)}
            </Text>
          </View>
          <Text
            style={[styles.vcapText, { color: colors.ink }]}
            numberOfLines={4}
            ellipsizeMode="tail"
          >
            {cleanVoiceText(transcript)}
          </Text>
        </View>

        {whatsappCard && (
          <View style={[styles.whatsAppCard, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.hairline }]}>
            <View style={styles.whatsAppLeft}>
              <ProtoUiIcon name="chat" size={18} color={colors.acc} />
              <Text style={[styles.whatsAppText, { color: colors.ink }]} numberOfLines={1}>
                {whatsappCard.recipient_name || whatsappCard.recipient_phone || 'WhatsApp'}
              </Text>
            </View>
            <TouchableOpacity
              style={[
                styles.whatsAppBtn,
                { backgroundColor: colors.ink },
                (isSendingWhatsApp || whatsAppSent) && { opacity: 0.6 },
              ]}
              onPress={onConfirmWhatsApp}
              disabled={isSendingWhatsApp || whatsAppSent}
              activeOpacity={0.8}
            >
              {isSendingWhatsApp ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Text style={[styles.whatsAppBtnText, { color: colors.onPrimary }]}>
                  {whatsAppSent ? 'Enviado' : 'Confirmar'}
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
