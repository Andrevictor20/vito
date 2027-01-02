import React, { useCallback, useEffect, useState } from 'react';
import {
  DeviceEventEmitter,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { api } from '../../services/api';
import {
  clearCustomAvatar,
  loadProfileAvatarOverride,
  resolveEffectiveAvatarUrl,
  saveCustomAvatar,
} from '../../features/profile/services/profileAvatarStorage';
import { PressableScale } from '../../theme/vitoMotion';
import { VitoOrgControl } from '../ui/VitoOrgControl';
import { VitoSheet } from '../ui/VitoSheet';
import { MascotVectorRig } from './MascotVectorRig';
import { MascotStudioPalettesGrid } from './MascotStudioPalettesGrid';
import {
  type CanonicalMascotPose,
  DEFAULT_MASCOT_SKIN,
  type MascotPart,
  type MascotSkin,
  pickRandomMascotPreset,
  presetById,
} from './mascotPalettes';

const POSE_CHIPS: readonly { id: CanonicalMascotPose; label: string }[] = [
  { id: 'idle', label: 'Vivo' },
  { id: 'greet', label: 'Saudação' },
  { id: 'voice', label: 'Ouvindo' },
  { id: 'speak', label: 'Falando' },
  { id: 'think', label: 'Pensando' },
  { id: 'work', label: 'Trabalhando' },
  { id: 'celebrate', label: 'Celebrando' },
  { id: 'wink', label: 'Piscadinha' },
  { id: 'sleep', label: 'Dormindo' },
  { id: 'alert', label: 'Atenção' },
  { id: 'doubt', label: 'Dúvida' },
  { id: 'privacy', label: 'Privacidade' },
  { id: 'error', label: 'Erro' },
  { id: 'fly', label: 'Voando' },
  { id: 'search', label: 'Buscando' },
] as const;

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
  const { colors, isDark, themeMode, setThemeMode } = useTheme();
  const { user, updateUserAvatar } = useAuth();
  const [skin, setSkin] = useState<MascotSkin>(initialSkin ?? DEFAULT_MASCOT_SKIN);
  const [activePose, setActivePose] = useState<CanonicalMascotPose>('idle');
  const [darkStage, setDarkStage] = useState(false);
  const [reaction, setReaction] = useState<MascotPart | null>(null);
  const [saving, setSaving] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [hasCustomAvatar, setHasCustomAvatar] = useState(false);

  const userWithAvatar = user as (typeof user & { avatar_url?: string | null; picture?: string | null }) | null;
  const googleAvatar = userWithAvatar?.avatar_url ?? userWithAvatar?.picture ?? null;

  const refreshAvatar = useCallback(async () => {
    const override = await loadProfileAvatarOverride(user?.id);
    setHasCustomAvatar(Boolean(override.customUri));
    setAvatarUrl(
      resolveEffectiveAvatarUrl(
        googleAvatar,
        override.customUri,
        override.hideGoogle,
        api.getBaseUrl()
      )
    );
  }, [googleAvatar, user?.id]);

  useEffect(() => {
    if (!visible) return;
    const base = initialSkin ?? DEFAULT_MASCOT_SKIN;
    setSkin(base);
    const usesAutoTheme = !base.fill || base.fill === 'auto' || base.preset === 'vito';
    setDarkStage(usesAutoTheme ? isDark : presetById(base.preset).darkStage);
    setActivePose('idle');
    void refreshAvatar();
  }, [visible, initialSkin, isDark, refreshAvatar]);

  const activePoseMeta = POSE_CHIPS.find((p) => p.id === activePose) ?? POSE_CHIPS[0];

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
    setDarkStage(pick.darkStage);
  };

  const handleTriggerReaction = () => {
    const idx = POSE_CHIPS.findIndex((p) => p.id === activePose);
    const nextPose = POSE_CHIPS[(idx + 1) % POSE_CHIPS.length].id;
    setActivePose(nextPose);
    const parts: MascotPart[] = ['hat', 'bowtie', 'eyes'];
    const nextPart = parts[idx % parts.length];
    setReaction(null);
    setTimeout(() => setReaction(nextPart), 10);
  };

  const handlePickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    const uri = asset.base64
      ? `data:image/jpeg;base64,${asset.base64}`
      : asset.uri;
    if (!uri) return;
    setAvatarUrl(uri);
    setHasCustomAvatar(true);
    try {
      const uploaded = await api.uploadAvatar(uri);
      await saveCustomAvatar(user?.id, uploaded.avatar_url);
      await updateUserAvatar(uploaded.avatar_url);
      setAvatarUrl(resolveEffectiveAvatarUrl(googleAvatar, uploaded.avatar_url, false, api.getBaseUrl()));
    } catch {
      await saveCustomAvatar(user?.id, uri);
      DeviceEventEmitter.emit('vito:avatar-updated');
    }
  };

  const handleRemovePhoto = async () => {
    await api.deleteAvatar().catch(() => {});
    await clearCustomAvatar(user?.id);
    await updateUserAvatar(null);
    setAvatarUrl(null);
    setHasCustomAvatar(false);
    DeviceEventEmitter.emit('vito:avatar-updated');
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
      subtitle="Escolha o tema, a paleta de cores e teste reações"
    >
      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={[styles.stageBox, { backgroundColor: stageBg, borderColor: colors.line }]}>
          <View style={styles.stageTop}>
            <View style={[styles.stagePill, { backgroundColor: stageBadgeBg }]}>
              <Text style={[styles.stagePillText, { color: stageInk }]}>{activePoseMeta.label}</Text>
              <Text style={[styles.poseMono, { color: stageInk }]}>{activePoseMeta.id}</Text>
            </View>
            <View style={styles.stageTopRight}>
              <PressableScale
                style={[styles.stagePill, { backgroundColor: stageBadgeBg }]}
                onPress={handleRandomize}
                accessibilityLabel="Sortear paleta"
              >
                <ProtoUiIcon name="shuffle" size={13} color={stageInk} />
                <Text style={[styles.stagePillText, { color: stageInk }]}>Sortear</Text>
              </PressableScale>
              <PressableScale
                style={[styles.stagePill, { backgroundColor: stageBadgeBg }]}
                onPress={() => setDarkStage((v) => !v)}
                accessibilityLabel="Alternar fundo do palco"
              >
                <ProtoUiIcon name={darkStage ? 'dark-mode' : 'light-mode'} size={13} color={stageInk} />
              </PressableScale>
            </View>
          </View>

          <View style={styles.rigWrap}>
            <MascotVectorRig
              size={152}
              skin={skin}
              state={activePose}
              animated={true}
              darkStage={darkStage}
              reaction={reaction}
              interactiveParts={true}
            />
          </View>

          <PressableScale
            style={[styles.reactBtn, { backgroundColor: stageBadgeBg }]}
            onPress={handleTriggerReaction}
            accessibilityRole="button"
          >
            <Text style={[styles.reactBtnText, { color: stageInk }]}>Disparar reação</Text>
          </PressableScale>
        </View>

        <Text style={[styles.label, { color: colors.muted }]}>Tema</Text>
        <View style={styles.themeWrap}>
          <VitoOrgControl<'light' | 'dark' | 'graphite' | 'system'>
            variant="segmented"
            value={themeMode}
            onChange={(nextMode) => setThemeMode(nextMode)}
            options={[
              { key: 'light', label: 'Claro' },
              { key: 'dark', label: 'Escuro' },
              { key: 'graphite', label: 'Cinza' },
              { key: 'system', label: 'Sistema' },
            ]}
          />
        </View>

        <Text style={[styles.label, { color: colors.muted }]}>Estilos de cores</Text>
        <MascotStudioPalettesGrid
          selectedPreset={skin.preset}
          onSelectPreset={(nextSkin, nextDarkStage) => {
            setSkin(nextSkin);
            setDarkStage(nextDarkStage);
          }}
        />

        <Text style={[styles.label, { color: colors.muted }]}>15 reações do Vito</Text>
        <View style={styles.chipsWrap}>
          {POSE_CHIPS.map((pose) => {
            const selected = activePose === pose.id;
            return (
              <PressableScale
                key={pose.id}
                onPress={() => setActivePose(pose.id)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <View
                  style={[
                    styles.poseChip,
                    {
                      backgroundColor: selected ? colors.ink : colors.surfaceContainerLow,
                      borderColor: selected ? colors.ink : colors.hairline,
                    },
                  ]}
                >
                  <Text style={[styles.poseChipText, { color: selected ? colors.bg : colors.ink }]}>
                    {pose.label}
                  </Text>
                </View>
              </PressableScale>
            );
          })}
        </View>

        <View style={[styles.photoRow, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}>
          <View style={styles.photoInfo}>
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={[styles.avatarPreview, { borderColor: colors.line }]} />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: colors.bg, borderColor: colors.line }]}>
                <ProtoUiIcon name="person" size={16} color={colors.muted} />
              </View>
            )}
            <View style={styles.presetMeta}>
              <Text style={[styles.presetName, { color: colors.ink }]}>Foto de perfil</Text>
              <Text style={[styles.presetTag, { color: colors.muted }]} numberOfLines={1}>
                {hasCustomAvatar ? 'Foto personalizada' : avatarUrl ? 'Foto da conta' : 'Sem foto'}
              </Text>
            </View>
          </View>
          <View style={styles.photoActions}>
            <PressableScale
              style={[styles.photoBtn, { backgroundColor: colors.bg, borderColor: colors.line }]}
              onPress={() => void handlePickPhoto()}
              accessibilityRole="button"
            >
              <Text style={[styles.photoBtnText, { color: colors.ink }]}>Escolher</Text>
            </PressableScale>
            {avatarUrl ? (
              <PressableScale
                style={[styles.photoBtn, { backgroundColor: colors.bg, borderColor: colors.line }]}
                onPress={() => void handleRemovePhoto()}
                accessibilityRole="button"
              >
                <Text style={[styles.photoBtnText, { color: colors.muted }]}>Remover</Text>
              </PressableScale>
            ) : null}
          </View>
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
  stagePillText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, fontWeight: '600' },
  poseMono: { fontFamily: 'Geist Mono', fontSize: 10, opacity: 0.65 },
  rigWrap: { paddingVertical: 10 },
  reactBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  reactBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600', marginBottom: 8 },
  themeWrap: { marginBottom: 18 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  poseChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  poseChipText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  presetMeta: { flex: 1, minWidth: 0 },
  presetName: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500' },
  presetTag: { fontFamily: 'Inter_400Regular', fontSize: 11, marginTop: 1 },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 16,
    gap: 8,
  },
  photoInfo: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  avatarPreview: { width: 34, height: 34, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth },
  avatarFallback: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  photoBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  photoBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, fontWeight: '600' },
  saveBtn: {
    paddingVertical: 13,
    borderRadius: 999,
    alignItems: 'center',
    marginBottom: 8,
  },
  saveBtnText: { fontFamily: 'Inter_700Bold', fontSize: 14, fontWeight: '700' },
});
