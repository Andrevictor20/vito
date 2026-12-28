import React, { useEffect, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { SubScreenHeader } from '../../../components/common/Header';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import { VitoSwitch } from '../../../components/ui/VitoSwitch';
import { useTheme } from '../../../context/ThemeContext';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { navigateToScreen } from '../../../navigation/screensNav';
import { api } from '../../../services/api';
import { hapticFeedback } from '../../../theme/motion';
import { v6Radii } from '../../../theme/tokens';
import { PressableScale } from '../../../theme/vitoMotion';
import type { AutonomyMode } from '../../../types';

const PERSONAS = [
  { id: 'balanced', label: 'Equilibrado', sub: 'Claro, cordial e objetivo (padrão)' },
  { id: 'direct', label: 'Direto', sub: 'Respostas concisas sem saudações redundantes' },
  { id: 'warm', label: 'Caloroso', sub: 'Empático, acolhedor e atencioso' },
  { id: 'professional', label: 'Profissional', sub: 'Formal, executivo e estruturado' },
  { id: 'relaxed', label: 'Descontraído', sub: 'Casual, bem-humorado e flexível' },
];

export const BehaviorScreen: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const navigation = useNavigation();
  const [autMode, setAutMode] = useState<'assisted' | 'balanced' | 'autonomous'>('assisted');
  const [focusBlocks, setFocusBlocks] = useState(true);
  const [personaStyle, setPersonaStyle] = useState('balanced');
  const [voiceLabel, setVoiceLabel] = useState('Feminina');
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((p) => (p === msg ? '' : p)), 2200);
  };

  useEffect(() => {
    api
      .getAISettings()
      .then((s) => {
        if (s?.autonomy_mode === 'autonomous') setAutMode('autonomous');
        else if (s?.autonomy_mode === 'proactive') setAutMode('balanced');
        else if (s?.autonomy_mode) setAutMode('assisted');
        if (typeof s?.auto_focus_blocks === 'boolean') setFocusBlocks(s.auto_focus_blocks);
        if (s?.persona_style) setPersonaStyle(s.persona_style);
        if (s?.preferred_voice) {
          setVoiceLabel(s.preferred_voice.toLowerCase().includes('kore') ? 'Feminina' : 'Masculina');
        }
      })
      .catch(() => {
        showToast('Não foi possível carregar preferências');
      });
  }, []);

  const handleAutonomy = async (next: 'assisted' | 'balanced' | 'autonomous') => {
    const prev = autMode;
    hapticFeedback.selection();
    setAutMode(next);
    const mode: AutonomyMode =
      next === 'autonomous' ? 'autonomous' : next === 'balanced' ? 'proactive' : 'assisted';
    try {
      await api.updateAISettings({ autonomy_mode: mode });
      const labels = {
        assisted: 'Modo Assistido ativado',
        balanced: 'Modo Equilibrado ativado',
        autonomous: 'Modo Autônomo ativado',
      };
      showToast(labels[next]);
    } catch {
      setAutMode(prev);
      showToast('Falha ao salvar modo de autonomia');
    }
  };

  const handleFocusToggle = async (val: boolean) => {
    const prev = focusBlocks;
    hapticFeedback.selection();
    setFocusBlocks(val);
    try {
      await api.updateAISettings({ auto_focus_blocks: val });
      showToast(val ? 'Blocos de foco ativados' : 'Blocos de foco desativados');
    } catch {
      setFocusBlocks(prev);
      showToast('Falha ao salvar blocos de foco');
    }
  };

  const handlePersona = async (id: string) => {
    const prev = personaStyle;
    hapticFeedback.selection();
    setPersonaStyle(id);
    try {
      await api.updateAISettings({ persona_style: id });
      const p = PERSONAS.find((x) => x.id === id);
      if (p) showToast(`Estilo: ${p.label}`);
    } catch {
      setPersonaStyle(prev);
      showToast('Falha ao salvar estilo');
    }
  };

  const currentPersona = PERSONAS.find((p) => p.id === personaStyle) || PERSONAS[0];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <SubScreenHeader
        title="Autonomia do Vito"
        subtitle="Controle a iniciativa e o comportamento"
        onPressBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={[styles.content, getCenteredContentStyle(layout)]}>
        <VitoOrgControl<'assisted' | 'balanced' | 'autonomous'>
          variant="segmented"
          options={[
            { key: 'assisted', label: 'Assistido' },
            { key: 'balanced', label: 'Equilibrado' },
            { key: 'autonomous', label: 'Autônomo' },
          ]}
          value={autMode}
          onChange={handleAutonomy}
        />
        <Text style={[styles.desc, { color: colors.muted }]}>
          {autMode === 'assisted'
            ? 'O Vito sugere e espera seu OK antes de agir.'
            : autMode === 'balanced'
              ? 'O Vito resolve rotinas simples e confirma ações importantes.'
              : 'O Vito resolve conflitos e reorganiza a agenda sozinho.'}
        </Text>

        <View style={styles.listCard}>
          <View style={styles.row}>
            <View style={styles.iconSlot}>
              <ProtoUiIcon name="timer" size={19} color={colors.muted} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>Blocos de foco</Text>
              <Text style={[styles.rowSub, { color: colors.muted }]}>
                Reserva janelas livres para trabalho profundo
              </Text>
            </View>
            <VitoSwitch
              value={focusBlocks}
              onValueChange={handleFocusToggle}
            />
          </View>
        </View>

        <Text style={[styles.sectionLabel, { color: colors.muted }]}>Tom das respostas</Text>
        <View style={styles.chipsWrap}>
          {PERSONAS.map((p) => {
            const active = p.id === currentPersona.id;
            return (
              <PressableScale
                key={p.id}
                onPress={() => handlePersona(p.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Estilo ${p.label}`}
              >
                <View
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.ink : 'transparent',
                      borderColor: active ? colors.ink : colors.hairline,
                      borderWidth: StyleSheet.hairlineWidth,
                    },
                  ]}
                >
                  <Text style={[styles.chipText, { color: active ? colors.bg : colors.ink }]}>
                    {p.label}
                  </Text>
                </View>
              </PressableScale>
            );
          })}
        </View>
        <Text style={[styles.desc, { color: colors.muted }]}>{currentPersona.sub}</Text>

        <View style={[styles.listCard, { marginTop: 12 }]}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => navigateToScreen('voiceSettings')}
            accessibilityRole="button"
            accessibilityLabel={`Voz: ${voiceLabel}`}
            activeOpacity={0.7}
          >
            <View style={styles.iconSlot}>
              <ProtoUiIcon name="record-voice-over" size={19} color={colors.muted} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>Voz</Text>
              <Text style={[styles.rowSub, { color: colors.muted }]}>{voiceLabel}</Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

          <TouchableOpacity
            style={styles.row}
            onPress={() => navigateToScreen('memory', { from: 'behavior' })}
            accessibilityRole="button"
            accessibilityLabel="Memória: O que o Vito sabe sobre mim"
            activeOpacity={0.7}
          >
            <View style={styles.iconSlot}>
              <ProtoUiIcon name="psychology" size={19} color={colors.muted} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>Memória</Text>
              <Text style={[styles.rowSub, { color: colors.muted }]}>O que o Vito sabe sobre mim</Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </TouchableOpacity>
        </View>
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
  desc: { fontFamily: 'Geist', fontSize: 13, marginTop: 10, marginBottom: 16, lineHeight: 19, paddingHorizontal: 4 },
  listCard: {},
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 0, paddingVertical: 14, minHeight: 60 },
  iconSlot: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1 },
  rowTitle: { fontFamily: 'Geist_500Medium', fontSize: 15, fontWeight: '500' },
  rowSub: { fontFamily: 'Geist', fontSize: 13, marginTop: 1 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 38 },
  sectionLabel: { fontFamily: 'Geist_500Medium', fontSize: 12.5, fontWeight: '500', letterSpacing: 0.1, marginTop: 26, marginBottom: 8, marginHorizontal: 4 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: v6Radii.pill, justifyContent: 'center' },
  chipText: { fontFamily: 'Geist_500Medium', fontSize: 13, fontWeight: '500' },
  toast: { position: 'absolute', bottom: 24, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: v6Radii.pill },
  toastText: { fontFamily: 'Geist_500Medium', fontSize: 13 },
});
