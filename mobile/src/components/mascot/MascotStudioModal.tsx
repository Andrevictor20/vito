import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { VitoGlassSurface } from '../glass';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { useTheme } from '../../context/ThemeContext';
import { PressableScale } from '../../theme/vitoMotion';
import { VitoSheet } from '../ui/VitoSheet';
import { MascotVectorRig } from './MascotVectorRig';
import {
  DEFAULT_MASCOT_SKIN,
  MASCOT_PRESETS,
  MascotPart,
  MascotSkin,
  pickRandomMascotPreset,
  presetById,
  resolveSkin,
} from './mascotPalettes';

const COLOR_SWATCHES = [
  '#FFFFFF',
  '#F5F5F5',
  '#171717',
  '#0A0A0A',
  '#FF3B30',
  '#00F5D4',
  '#FF2A85',
  '#0369A1',
  '#F43F5E',
  '#581C87',
  '#D97706',
  '#10B981',
  '#EAB308',
  '#818CF8',
];

const PICKER_FIELDS: { key: keyof Omit<MascotSkin, 'preset'>; label: string }[] = [
  { key: 'fill', label: 'Corpo' },
  { key: 'stroke', label: 'Contorno' },
  { key: 'eyes', label: 'Olhos' },
  { key: 'bowtie', label: 'Gravata' },
  { key: 'hat', label: 'Chapéu' },
  { key: 'band', label: 'Fita chapéu' },
];

export interface MascotStudioModalProps {
  visible: boolean;
  onClose: () => void;
  initialSkin?: MascotSkin;
  onSaveSkin: (skin: MascotSkin) => Promise<void> | void;
}

/** Estúdio global de aparência do mascote Vito (presets + 6 pickers de cor). */
export const MascotStudioModal: React.FC<MascotStudioModalProps> = ({
  visible,
  onClose,
  initialSkin,
  onSaveSkin,
}) => {
  const { colors, isDark } = useTheme();
  const [skin, setSkin] = useState<MascotSkin>(initialSkin ?? DEFAULT_MASCOT_SKIN);
  const [activeField, setActiveField] = useState<keyof Omit<MascotSkin, 'preset'>>('fill');
  const [darkStage, setDarkStage] = useState(false);
  const [reaction, setReaction] = useState<MascotPart | null>(null);
  const [lastRandomName, setLastRandomName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const base = initialSkin ?? DEFAULT_MASCOT_SKIN;
    setSkin(base);
    setDarkStage(presetById(base.preset).darkStage);
    setLastRandomName(null);
  }, [visible, initialSkin]);

  const resolved = resolveSkin(skin, isDark);
  const activePreset = MASCOT_PRESETS.find((p) => p.id === skin.preset);
  const badgeLabel = lastRandomName ?? activePreset?.name ?? 'Personalizado';

  const handleRandomize = () => {
    const pick = pickRandomMascotPreset(skin.preset);
    setSkin({
      preset: pick.preset,
      fill: pick.fill,
      stroke: pick.stroke,
      eyes: pick.eyes,
      bowtie: pick.bowtie,
      hat: pick.hat,
      band: pick.band,
    });
    setLastRandomName(pick.preset === 'custom' ? pick.name : null);
    setDarkStage(pick.darkStage);
  };

  const handleTestReaction = () => {
    const options: MascotPart[] = ['hat', 'bowtie', 'eyes'];
    const next = options[Math.floor(Math.random() * options.length)];
    setReaction(null);
    setTimeout(() => setReaction(next), 10);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSaveSkin(skin);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const stageBg = darkStage ? '#0F1318' : colors.surf;
  const stageInk = darkStage ? '#F5F5F5' : colors.ink;
  const stageBadgeBg = darkStage ? 'rgba(255,255,255,0.12)' : colors.bg;

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Personalizar meu Vito"
      subtitle="Escolha um estilo pronto ou personalize as 6 cores"
    >
      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={[styles.stageBox, { backgroundColor: stageBg, borderColor: colors.glassStroke }]}>
          <View style={styles.stageTop}>
            <View style={[styles.stagePill, { backgroundColor: stageBadgeBg }]}>
              <Text style={[styles.stagePillText, { color: stageInk }]}>{badgeLabel}</Text>
            </View>
            <View style={styles.stageTopRight}>
              <PressableScale
                style={[styles.stagePill, { backgroundColor: stageBadgeBg }]}
                onPress={handleRandomize}
                accessibilityLabel="Sortear estilo"
              >
                <ProtoUiIcon name="shuffle" size={13} color={stageInk} />
                <Text style={[styles.stagePillText, { color: stageInk }]}>Sortear</Text>
              </PressableScale>
              <PressableScale
                style={[styles.stagePill, { backgroundColor: stageBadgeBg }]}
                onPress={() => setDarkStage((v) => !v)}
              >
                <ProtoUiIcon
                  name={darkStage ? 'dark-mode' : 'light-mode'}
                  size={13}
                  color={stageInk}
                />
                <Text style={[styles.stagePillText, { color: stageInk }]}>
                  {darkStage ? 'Fundo escuro' : 'Fundo claro'}
                </Text>
              </PressableScale>
            </View>
          </View>

          <View style={styles.rigWrap}>
            <MascotVectorRig
              size={152}
              skin={skin}
              state="idle"
              animated={true}
              darkStage={darkStage}
              reaction={reaction}
              interactiveParts={true}
            />
          </View>

          <PressableScale
            style={[styles.reactBtn, { backgroundColor: stageBadgeBg }]}
            onPress={handleTestReaction}
          >
            <Text style={[styles.reactBtnText, { color: stageInk }]}>Testar reação</Text>
          </PressableScale>
        </View>

        <Text style={[styles.label, { color: colors.muted }]}>Estilos de cores</Text>
        <View style={styles.presetsGrid}>
          {MASCOT_PRESETS.map((preset) => {
            const selected = skin.preset === preset.id;
            const handleSelectPreset = () => {
              setSkin({
                preset: preset.id,
                fill: preset.fill,
                stroke: preset.stroke,
                eyes: preset.eyes,
                bowtie: preset.bowtie,
                hat: preset.hat,
                band: preset.band,
              });
              setLastRandomName(null);
              setDarkStage(preset.darkStage);
            };
            const cardInner = (
              <>
                <View
                  style={[
                    styles.swatchThumb,
                    { backgroundColor: selected ? 'rgba(255,255,255,0.14)' : colors.bg },
                  ]}
                >
                  <MascotVectorRig size={28} skin={preset} state="idle" animated={false} />
                </View>
                <View style={styles.presetMeta}>
                  <Text
                    style={[styles.presetName, { color: selected ? colors.bg : colors.ink }]}
                    numberOfLines={1}
                  >
                    {preset.name}
                  </Text>
                  <Text
                    style={[styles.presetTag, { color: selected ? colors.line : colors.muted }]}
                    numberOfLines={1}
                  >
                    {preset.tag}
                  </Text>
                </View>
              </>
            );

            return (
              <PressableScale
                key={preset.id}
                containerStyle={styles.presetWrap}
                onPress={handleSelectPreset}
                accessibilityRole="button"
              >
                {selected ? (
                  <View
                    style={[
                      styles.presetBtn,
                      { backgroundColor: colors.ink, borderColor: colors.ink, borderWidth: 1 },
                    ]}
                  >
                    {cardInner}
                  </View>
                ) : (
                  <VitoGlassSurface variant="card" borderRadius={18} style={styles.presetBtn}>
                    {cardInner}
                  </VitoGlassSurface>
                )}
              </PressableScale>
            );
          })}
        </View>

        <Text style={[styles.label, { color: colors.muted }]}>Cores gerais, chapéu e gravata</Text>
        <View style={styles.fieldsWrap}>
          {PICKER_FIELDS.map((f) => {
            const selected = activeField === f.key;
            const currentHex = resolved[f.key];
            return (
              <PressableScale
                key={f.key}
                onPress={() => setActiveField(f.key)}
                accessibilityRole="button"
              >
                {selected ? (
                  <View
                    style={[
                      styles.fieldChip,
                      { backgroundColor: colors.ink, borderColor: colors.ink, borderWidth: 1 },
                    ]}
                  >
                    <View style={[styles.colorDot, { backgroundColor: currentHex }]} />
                    <Text style={[styles.fieldChipText, { color: colors.bg }]}>
                      {f.label}{' '}
                      <Text style={styles.hexMono}>{currentHex.toUpperCase()}</Text>
                    </Text>
                  </View>
                ) : (
                  <VitoGlassSurface variant="chip" borderRadius={999} style={styles.fieldChip}>
                    <View style={[styles.colorDot, { backgroundColor: currentHex }]} />
                    <Text style={[styles.fieldChipText, { color: colors.ink }]}>
                      {f.label}{' '}
                      <Text style={styles.hexMono}>{currentHex.toUpperCase()}</Text>
                    </Text>
                  </VitoGlassSurface>
                )}
              </PressableScale>
            );
          })}
        </View>

        <View style={styles.swatchesRow}>
          {COLOR_SWATCHES.map((hex) => {
            const isCurrent = resolved[activeField].toLowerCase() === hex.toLowerCase();
            return (
              <TouchableOpacity
                key={hex}
                style={[
                  styles.swatch,
                  {
                    backgroundColor: hex,
                    borderColor: isCurrent ? colors.ink : colors.line,
                    borderWidth: isCurrent ? 2.5 : 1,
                  },
                ]}
                onPress={() => {
                  setLastRandomName(null);
                  setSkin((prev) => ({ ...prev, preset: 'custom', [activeField]: hex }));
                }}
              >
                {isCurrent && (
                  <ProtoUiIcon
                    name="check"
                    size={14}
                    color={hex === '#FFFFFF' || hex === '#F5F5F5' ? '#0A0A0A' : '#FFFFFF'}
                  />
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        <PressableScale
          style={[styles.saveBtn, { backgroundColor: colors.ink }]}
          onPress={handleSave}
          disabled={saving}
          accessibilityRole="button"
        >
          <Text style={[styles.saveBtnText, { color: colors.bg }]}>
            {saving ? 'Salvando...' : 'Salvar aparência'}
          </Text>
        </PressableScale>
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  scroll: { maxHeight: 540 },
  stageBox: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
    alignItems: 'center',
  },
  stageTop: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stageTopRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  stagePillText: { fontSize: 11, fontWeight: '600' },
  rigWrap: { paddingVertical: 10 },
  reactBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  reactBtnText: { fontSize: 12, fontWeight: '600' },
  label: { fontFamily: 'Geist_500Medium', fontSize: 13, fontWeight: '500', marginBottom: 6 },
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
    padding: 10,
    borderRadius: 18,
    width: '100%',
    gap: 8,
  },
  swatchThumb: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetMeta: { flex: 1, minWidth: 0 },
  presetName: { fontFamily: 'Geist_500Medium', fontSize: 13, fontWeight: '500' },
  presetTag: { fontFamily: 'Geist', fontSize: 11, marginTop: 1 },
  fieldsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  fieldChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.18)',
  },
  fieldChipText: { fontFamily: 'Geist_500Medium', fontSize: 12, fontWeight: '500' },
  hexMono: { fontFamily: 'Geist Mono', fontSize: 11 },
  swatchesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  swatch: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    paddingVertical: 13,
    borderRadius: 999,
    alignItems: 'center',
    marginBottom: 8,
  },
  saveBtnText: { fontSize: 14, fontWeight: '700' },
});
