import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HeaderRoundButton, SubScreenHeader } from '../../../components/common/Header';
import { useTheme } from '../../../context/ThemeContext';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { navigateToTab } from '../../../navigation/screensNav';
import { api } from '../../../services/api';
import { hapticFeedback } from '../../../theme/motion';
import { v6Radii } from '../../../theme/tokens';
import { PressableScale } from '../../../theme/vitoMotion';
import { VoiceSelector } from '../components/VoiceSelector';
import { voiceActivationService } from '../services/voice/voiceActivationService';
import {
  GEMINI_PRESET_VOICES,
  resolveGeminiVoiceId,
} from '../services/voice/voiceSelectorHelpers';

export const VoiceSettingsScreen: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const navigation = useNavigation();
  const [selectedVoice, setSelectedVoice] = useState<string>('Puck');
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((p) => (p === msg ? '' : p)), 2400);
  };

  const checkStatus = async () => {
    const def = await voiceActivationService.isVitoDefaultAssistant().catch(() => false);
    setIsDefault(def);
  };

  useEffect(() => {
    checkStatus();
    api
      .getAISettings()
      .then((s) => {
        if (s?.preferred_voice) {
          setSelectedVoice(resolveGeminiVoiceId(s.preferred_voice));
        }
      })
      .catch(() => {});
  }, []);

  const handleVoiceChange = async (voice: string) => {
    hapticFeedback.selection();
    const resolved = resolveGeminiVoiceId(voice);
    setSelectedVoice(resolved);
    await api.updateAISettings({ preferred_voice: resolved }).catch(() => {});
    showToast(`Voz atualizada: ${resolved}`);
  };

  const handlePreviewVoice = async () => {
    if (previewingVoice) return;
    setPreviewingVoice(true);
    try {
      const res = await api.voiceTTS('Olá! Eu sou o Vito, pronto para ajudar você.', selectedVoice);
      if (res?.audio_b64) {
        const { NativeModules } = require('react-native');
        if (NativeModules?.VitoDuplexAudioModule?.playTtsAudio) {
          await NativeModules.VitoDuplexAudioModule.playTtsAudio(res.audio_b64);
        } else {
          const ExpoAudio = require('expo-audio');
          const mime = res.mime || 'audio/wav';
          const player = ExpoAudio?.createAudioPlayer?.({ uri: `data:${mime};base64,${res.audio_b64}` });
          player?.play?.();
        }
      }
    } catch {
      showToast('Não foi possível gerar a prévia agora');
    } finally {
      setPreviewingVoice(false);
    }
  };

  const handleRequestRole = async () => {
    setLoading(true);
    try {
      await voiceActivationService.requestDefaultAssistantRole();
      await checkStatus();
      showToast('Assistente padrão verificado');
    } catch {
      showToast('Selecione o Vito nas configurações do Android');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenSettings = async () => {
    setLoading(true);
    try {
      await voiceActivationService.openAssistantSettings();
    } catch {
      showToast('Abrindo configurações de Assistente do Android');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <SubScreenHeader
        title="Voz e ativação"
        subtitle="Como o Vito fala e escuta"
        onPressBack={() => navigation.goBack()}
        rightAction={
          <HeaderRoundButton
            icon="mic"
            onPress={() => {
              navigation.goBack();
              navigateToTab('chat');
            }}
            accessibilityLabel="Testar conversa por voz"
            variant="default"
            size={20}
          />
        }
      />

      <ScrollView contentContainerStyle={[styles.content, getCenteredContentStyle(layout)]}>
        <VoiceSelector value={selectedVoice} onChange={handleVoiceChange} />

        <View style={styles.presetHeaderRow}>
          <Text style={[styles.sectionLabel, { color: colors.muted, marginTop: 14 }]}>Timbre Gemini</Text>
          <PressableScale onPress={handlePreviewVoice} disabled={previewingVoice} accessibilityRole="button">
            <Text style={[styles.previewLink, { color: colors.acc }]}>
              {previewingVoice ? 'Gerando prévia...' : 'Ouvir prévia'}
            </Text>
          </PressableScale>
        </View>
        <View style={styles.presetRow}>
          {GEMINI_PRESET_VOICES.map((preset) => {
            const active = selectedVoice.toLowerCase() === preset.id.toLowerCase();
            return (
              <PressableScale
                key={preset.id}
                onPress={() => handleVoiceChange(preset.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Timbre ${preset.label}, ${preset.tone}`}
              >
                <View
                  style={[
                    styles.presetChip,
                    {
                      backgroundColor: active ? colors.ink : 'transparent',
                      borderColor: active ? colors.ink : colors.line,
                      borderWidth: StyleSheet.hairlineWidth,
                    },
                  ]}
                >
                  <Text style={[styles.presetLabel, { color: active ? colors.bg : colors.ink }]}>{preset.label}</Text>
                  <Text style={[styles.presetTone, { color: active ? colors.bg : colors.muted }]}>{preset.tone}</Text>
                </View>
              </PressableScale>
            );
          })}
        </View>

        {Platform.OS !== 'web' && (
          <>
            <Text style={[styles.sectionLabel, { color: colors.muted }]}>Atalho no aparelho</Text>
            <View style={[styles.statusCard, { borderBottomColor: colors.hairline }]}>
              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusIcon,
                    { backgroundColor: 'transparent' },
                  ]}
                >
                  <ProtoUiIcon
                    name={isDefault ? 'check-circle' : 'mic'}
                    size={20}
                    color={isDefault ? colors.acc : colors.muted}
                  />
                </View>
                <View style={styles.statusInfo}>
                  <View style={styles.titleRow}>
                    <Text style={[styles.statusTitle, { color: colors.ink }]}>
                      {isDefault ? 'Assistente padrão' : 'Assistente não configurado'}
                    </Text>
                    {isDefault && (
                      <View style={[styles.okBadge, { backgroundColor: colors.greenBg }]}>
                        <Text style={[styles.okBadgeText, { color: colors.acc }]}>Ativo</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.statusDesc, { color: colors.muted }]}>
                    {isDefault
                      ? 'Segure o botão Liga/Desliga de qualquer tela para falar com o Vito. Sem microfone em segundo plano.'
                      : 'Ative o Vito nas configurações do aparelho para chamá-lo de qualquer tela.'}
                  </Text>
                </View>
              </View>
            </View>

            {loading && <ActivityIndicator style={{ marginVertical: 12 }} color={colors.ink} />}

            {!isDefault && (
              <PressableScale
                style={[styles.priBtn, { backgroundColor: colors.ink }]}
                onPress={handleRequestRole}
                disabled={loading}
                accessibilityRole="button"
              >
                <ProtoUiIcon name="sync" size={18} color={colors.bg} />
                <Text style={[styles.priBtnText, { color: colors.bg }]}>
                  Ativar como assistente padrão
                </Text>
              </PressableScale>
            )}

            <PressableScale
              style={styles.secBtnWrap}
              onPress={handleOpenSettings}
              disabled={loading}
              accessibilityRole="button"
            >
              <View style={[styles.secBtn, { borderColor: colors.hairline }]}>
                <Text style={[styles.secBtnText, { color: colors.ink }]}>Configurações do aparelho</Text>
              </View>
            </PressableScale>
          </>
        )}
      </ScrollView>

      {!!toast && (
        <View style={[styles.toast, { backgroundColor: colors.ink }]}>
          <Text style={[styles.toastText, { color: colors.bg }]}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, position: 'relative' },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 60 },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600', letterSpacing: 0, marginTop: 28, marginBottom: 8, paddingHorizontal: 2 },
  statusCard: { paddingHorizontal: 2, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  statusRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 13 },
  statusIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  statusInfo: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600' },
  okBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: v6Radii.pill },
  okBadgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  statusDesc: { fontFamily: 'Inter_400Regular', fontSize: 14, marginTop: 4, lineHeight: 20 },
  priBtn: {
    height: 46,
    borderRadius: v6Radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
  },
  priBtnText: { fontFamily: 'Inter_500Medium', fontSize: 14.5 },
  secBtnWrap: { marginTop: 10, width: '100%' },
  secBtn: {
    height: 46,
    width: '100%',
    borderRadius: v6Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: 'transparent',
  },
  secBtnText: { fontFamily: 'Inter_500Medium', fontSize: 14 },
  toast: { position: 'absolute', bottom: 24, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: v6Radii.pill },
  toastText: { fontFamily: 'Inter_500Medium', fontSize: 13 },
  presetHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 4 },
  previewLink: { fontFamily: 'Inter_500Medium', fontSize: 13, marginTop: 14 },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 4 },
  presetChip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: v6Radii.md, alignItems: 'flex-start' },
  presetLabel: { fontFamily: 'Inter_500Medium', fontSize: 13 },
  presetTone: { fontFamily: 'Inter_400Regular', fontSize: 11 },
});
