import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { tokens } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { VitoMascot } from '../../../components/common/VitoMascot';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { formatPhoneNumber } from '../../../utils/formatting/phoneFormat';

interface ProfileUserCardProps {
  name: string;
  email: string;
  phone?: string;
  avatarUrl?: string | null;
  googleAvatarUrl?: string | null;
  onSelectCustomAvatar?: (uri: string) => void;
  onUseGoogleAvatar?: () => void;
  onRemoveAvatar?: () => void;
  onPressAvatar?: () => void;
  onEditPhone?: () => void;
  onEditProfile?: () => void;
  quotaPercentage?: number;
}

export const ProfileUserCard: React.FC<ProfileUserCardProps> = ({
  name,
  email,
  phone,
  avatarUrl,
  googleAvatarUrl,
  onSelectCustomAvatar,
  onUseGoogleAvatar,
  onRemoveAvatar,
  onPressAvatar,
  onEditPhone,
  onEditProfile,
}) => {
  const { colors } = useTheme();
  const [imgFailed, setImgFailed] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const initials = (name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase() || 'U';

  const hasPhone = Boolean(phone && phone.trim());
  const canEditAvatar = Boolean(
    onPressAvatar || onSelectCustomAvatar || onUseGoogleAvatar || onRemoveAvatar
  );
  const showImage = Boolean(avatarUrl && !imgFailed);

  const handleAvatarPress = () => {
    if (onPressAvatar) {
      onPressAvatar();
      return;
    }
    if (canEditAvatar) {
      setSheetOpen(true);
    }
  };

  const handlePickFromGallery = async () => {
    setSheetOpen(false);
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert(
            'Permissão necessária',
            'Permita acesso à galeria para escolher sua foto de perfil.'
          );
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
        base64: Platform.OS === 'web',
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const nextUri =
        Platform.OS === 'web' && asset.base64
          ? `data:image/jpeg;base64,${asset.base64}`
          : asset.uri;
      if (nextUri) onSelectCustomAvatar?.(nextUri);
    } catch {
      Alert.alert('Foto de perfil', 'Não foi possível selecionar a imagem agora.');
    }
  };

  return (
    <View style={[styles.pf, { borderBottomColor: colors.hairline }]}>
      <TouchableOpacity
        style={[styles.av, { backgroundColor: colors.ink }]}
        onPress={handleAvatarPress}
        disabled={!canEditAvatar}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="Trocar foto de perfil"
      >
        {showImage ? (
          <Image
            source={{ uri: avatarUrl as string }}
            style={styles.avImg}
            onError={() => setImgFailed(true)}
          />
        ) : (
          <Text style={[styles.avText, { color: colors.bg }]}>{initials}</Text>
        )}
      </TouchableOpacity>

      <View style={styles.infoCol}>
        <Text style={[styles.name, { color: colors.ink }]} numberOfLines={1}>
          {name}
        </Text>

        <Text
          style={[styles.email, { color: colors.muted }]}
          numberOfLines={1}
          ellipsizeMode="middle"
        >
          {email}
        </Text>

        {onEditPhone ? (
          <TouchableOpacity
            style={styles.phn}
            onPress={onEditPhone}
            activeOpacity={0.7}
            accessibilityLabel="Editar ou confirmar telefone"
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: hasPhone ? colors.acc : colors.muted },
              ]}
            />
            <Text style={[styles.phnText, { color: hasPhone ? colors.acc : colors.muted }]}>
              {hasPhone ? formatPhoneNumber(phone ?? '') : 'Confirmar telefone'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <TouchableOpacity
        style={styles.iconBtn}
        onPress={onEditProfile || onEditPhone}
        disabled={!(onEditProfile || onEditPhone)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Editar perfil"
      >
        <ProtoUiIcon name="edit" size={19} color={colors.muted} />
      </TouchableOpacity>

      <View style={styles.mascotSlot}>
        <VitoMascot size={38} animated={false} state="idle" />
      </View>

      <VitoSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Foto de perfil"
        subtitle="Escolha uma imagem da galeria ou use a foto da sua conta."
      >
        <View style={styles.sheetBody}>
          <TouchableOpacity
            style={[styles.sheetBtn, { borderColor: colors.hairline }]}
            onPress={handlePickFromGallery}
            activeOpacity={0.7}
          >
            <ProtoUiIcon name="photo-library" size={19} color={colors.ink} />
            <Text style={[styles.sheetBtnText, { color: colors.ink }]}>
              Escolher foto da galeria
            </Text>
          </TouchableOpacity>

          {googleAvatarUrl ? (
            <TouchableOpacity
              style={[styles.sheetBtn, { borderColor: colors.hairline }]}
              onPress={() => {
                setSheetOpen(false);
                onUseGoogleAvatar?.();
              }}
              activeOpacity={0.7}
            >
              <ProtoUiIcon name="account-circle" size={19} color={colors.ink} />
              <Text style={[styles.sheetBtnText, { color: colors.ink }]}>
                Usar foto do Google
              </Text>
            </TouchableOpacity>
          ) : null}

          {avatarUrl ? (
            <TouchableOpacity
              style={[styles.sheetBtn, { borderColor: colors.hairline }]}
              onPress={() => {
                setSheetOpen(false);
                onRemoveAvatar?.();
              }}
              activeOpacity={0.7}
            >
              <ProtoUiIcon name="delete" size={19} color={colors.red} />
              <Text style={[styles.sheetBtnText, { color: colors.red }]}>
                Remover foto
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </VitoSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  pf: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  av: {
    width: 38,
    height: 38,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avImg: {
    width: 38,
    height: 38,
    borderRadius: 999,
  },
  avText: {
    fontSize: 14,
    fontFamily: 'Geist_600SemiBold',
    fontWeight: '600',
  },
  sheetBody: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 10,
  },
  sheetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sheetBtnText: {
    fontSize: 14,
    fontFamily: 'Geist_500Medium',
    fontWeight: '500',
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  name: {
    fontSize: 20,
    fontFamily: 'Geist_500Medium',
    fontWeight: '500',
    letterSpacing: -0.4,
  },
  email: {
    fontFamily: 'Geist',
    fontSize: 13,
    marginTop: 2,
    flexShrink: 1,
  },
  phn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  phnText: {
    fontSize: 12,
    fontWeight: '500',
    fontFamily: tokens.typography.family.medium,
  },
  iconBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mascotSlot: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
