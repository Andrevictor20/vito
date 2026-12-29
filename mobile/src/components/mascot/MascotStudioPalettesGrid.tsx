import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { PressableScale } from '../../theme/vitoMotion';
import { MascotVectorRig } from './MascotVectorRig';
import { MASCOT_PRESETS, type MascotSkin } from './mascotPalettes';

const STUDIO_PALETTES = MASCOT_PRESETS.slice(0, 8);

interface MascotStudioPalettesGridProps {
  selectedPreset: MascotSkin['preset'];
  onSelectPreset: (skin: MascotSkin, darkStage: boolean) => void;
}

/** Grade de estilos canônicos do Vito com mini-mascote dentro de cada card. */
export const MascotStudioPalettesGrid: React.FC<MascotStudioPalettesGridProps> = ({
  selectedPreset,
  onSelectPreset,
}) => {
  const { colors } = useTheme();

  return (
    <View style={styles.presetsGrid}>
      {STUDIO_PALETTES.map((preset) => {
        const selected = selectedPreset === preset.id;
        const previewSkin: MascotSkin = {
          preset: preset.id,
          fill: preset.fill,
          stroke: preset.stroke,
          eyes: preset.eyes,
          bowtie: preset.bowtie,
          hat: preset.hat,
          band: preset.band,
        };
        return (
          <PressableScale
            key={preset.id}
            containerStyle={styles.presetWrap}
            onPress={() => onSelectPreset(previewSkin, preset.darkStage)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <View
              style={[
                styles.presetBtn,
                {
                  backgroundColor: selected ? colors.ink : 'transparent',
                  borderColor: selected ? 'transparent' : colors.hairline,
                },
              ]}
            >
              <View style={styles.miniStage}>
                <MascotVectorRig
                  size={40}
                  skin={previewSkin}
                  state="idle"
                  animated={false}
                  darkStage={preset.darkStage}
                />
              </View>
              <View style={styles.presetMeta}>
                <Text style={[styles.presetName, { color: selected ? colors.bg : colors.ink }]} numberOfLines={1}>
                  {preset.name}
                </Text>
                <Text style={[styles.presetTag, { color: selected ? colors.bg : colors.muted, opacity: selected ? 0.72 : 1 }]} numberOfLines={1}>
                  {preset.tag}
                </Text>
              </View>
            </View>
          </PressableScale>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  presetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  presetWrap: { width: '48.3%' },
  presetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    minHeight: 68,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    width: '100%',
    gap: 10,
  },
  miniStage: {
    width: 42,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetMeta: { flex: 1, minWidth: 0 },
  presetName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  presetTag: { fontFamily: 'Inter_500Medium', fontSize: 12, marginTop: 1 },
});
