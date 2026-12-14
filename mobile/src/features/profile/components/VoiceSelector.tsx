import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { VitoGlassSurface } from '../../../components/glass';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { tokens } from '../../../theme/tokens';
import { PressableScale } from '../../../theme/vitoMotion';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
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
        <VitoGlassSurface variant="chip" borderRadius={12} style={styles.neuralBadge}>
          <Text style={[styles.neuralBadgeText, { color: colors.ink }]}>
            Voz natural
          </Text>
        </VitoGlassSurface>
      </View>

      <View style={styles.list}>
        {VOICE_OPTIONS.map((opt) => {
          const isSelected = normalizedValue === opt.id;
          return (
            <PressableScale
              key={opt.id}
              onPress={() => !disabled && onChange(opt.id)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`${opt.label}: ${opt.sub}`}
            >
              <VitoGlassSurface
                variant="card"
                borderRadius={20}
                style={[
                  styles.card,
                  isSelected && { borderColor: colors.ink, borderWidth: 1.5 },
                  disabled && { opacity: 0.6 },
                ]}
              >
                <View style={styles.row}>
                  <View
                    style={[
                      styles.iconBox,
                      {
                        backgroundColor: isSelected
                          ? withHexAlpha(colors.ink, 0.12)
                          : withHexAlpha(colors.ink, 0.06),
                      },
                    ]}
                  >
                    <ProtoUiIcon
                      name={opt.id === 'kore' ? 'record-voice-over' : 'mic'}
                      size={20}
                      color={isSelected ? colors.ink : colors.muted}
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
              </VitoGlassSurface>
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
    fontFamily: 'Geist_500Medium',
    fontSize: 13,
  },
  neuralBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  neuralBadgeText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 11,
  },
  list: {
    gap: 10,
  },
  card: {
    padding: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
    fontFamily: 'Geist_600SemiBold',
    fontSize: 14.5,
  },
  subBadge: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 11,
  },
  sub: {
    fontFamily: 'Geist',
    fontSize: 12.5,
    lineHeight: 17,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
});
