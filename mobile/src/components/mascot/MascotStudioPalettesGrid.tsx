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
                  backgroundColor: selected ? colors.ink : colors.surfaceContainerLow,
                  borderColor: selected ? colors.ink : colors.line,
                },
              ]}
            >
              <View
                style={[
                  styles.miniStage,
                  {
                    backgroundColor: preset.darkStage ? '#0F1318' : colors.bg,
                    borderColor: selected ? 'rgba(255,255,255,0.22)' : colors.line,
                  },
                ]}
              >
                <MascotVectorRig
                  size={28}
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
                <Text style={[styles.presetTag, { color: selected ? colors.line : colors.muted }]} numberOfLines={1}>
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
    gap: 8,
    marginBottom: 14,
  },
  presetWrap: { width: '48.5%' },
  presetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    width: '100%',
    gap: 8,
  },
  miniStage: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  presetMeta: { flex: 1, minWidth: 0 },
  presetName: { fontFamily: 'Geist_500Medium', fontSize: 13, fontWeight: '500' },
  presetTag: { fontFamily: 'Geist', fontSize: 11, marginTop: 1 },
});
