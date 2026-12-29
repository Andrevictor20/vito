import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { tokens } from '../../../theme/tokens';
import { PressableScale } from '../../../theme/vitoMotion';
import {
  VOICE_OPTIONS,
  normalizeVoiceChoice,
  VoiceOption,
} from '../services/voice/voiceSelectorHelpers';

export { VOICE_OPTIONS, VoiceOption };

interface VoiceSelectorProps {
  value?: string;
  onChange: (voiceId: 'puck' | 'kore') => void;
  disabled?: boolean;
}

export const VoiceSelector: React.FC<VoiceSelectorProps> = ({
  value = 'puck',
  onChange,
  disabled = false,
}) => {
  const { colors } = useTheme();
  const normalizedValue = normalizeVoiceChoice(value);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>
          Voz do assistente
        </Text>
        <Text style={[styles.neuralBadgeText, { color: colors.muted }]}>
          Voz natural
        </Text>
      </View>

      <View style={styles.list}>
        {VOICE_OPTIONS.map((opt, idx) => {
          const isSelected = normalizedValue === opt.id;
          return (
            <PressableScale
              key={opt.id}
              onPress={() => !disabled && onChange(opt.id)}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityState={{ checked: isSelected, disabled }}
              accessibilityLabel={`${opt.label}: ${opt.sub}`}
            >
              <View
                style={[
                  styles.card,
                  idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                  disabled && { opacity: 0.6 },
                ]}
              >
                <View style={styles.row}>
                  <View style={[styles.iconBox, { backgroundColor: 'transparent' }]}>
                    <ProtoUiIcon
                      name={opt.id === 'kore' ? 'record-voice-over' : 'mic'}
                      size={20}
                      color={isSelected ? colors.acc : colors.muted}
                    />
                  </View>
                  <View style={styles.textContainer}>
                    <View style={styles.titleRow}>
                      <Text style={[styles.title, { color: colors.ink }]}>
                        {opt.label}
                      </Text>
                      <Text style={[styles.subBadge, { color: colors.acc }]}>
                        {opt.badge}
                      </Text>
                    </View>
                    <Text style={[styles.sub, { color: colors.muted }]}>
                      {opt.sub}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.radioOuter,
                      { borderColor: isSelected ? colors.ink : colors.line },
                    ]}
                  >
                    {isSelected ? (
                      <View style={[styles.radioInner, { backgroundColor: colors.ink }]} />
                    ) : null}
                  </View>
                </View>
              </View>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginTop: 8,
    gap: tokens.spacing.xs,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 6,
  },
  sectionTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0,
  },
  neuralBadgeText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
  },
  list: {},
  card: {
    paddingHorizontal: 2,
    paddingVertical: 14,
    minHeight: 64,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textContainer: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    fontWeight: '600',
  },
  subBadge: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
  },
  sub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
});
