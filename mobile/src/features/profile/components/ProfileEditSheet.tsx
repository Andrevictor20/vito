import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { v6Radii } from '../../../theme/tokens';
import { formatPhoneNumber } from '../../../utils/formatting/phoneFormat';

interface ProfileEditSheetProps {
  visible: boolean;
  name: string;
  email: string;
  phone?: string;
  avatarUrl?: string | null;
  onClose: () => void;
  onEditPhone: () => void;
  onSelectAvatar?: (uri: string) => void | Promise<void>;
  onRemoveAvatar?: () => void | Promise<void>;
}

export const ProfileEditSheet: React.FC<ProfileEditSheetProps> = ({
  visible,
  name,
  email,
  phone,
  avatarUrl,
  onClose,
  onEditPhone,
  onSelectAvatar,
  onRemoveAvatar,
}) => {
  const { colors } = useTheme();
  const [picking, setPicking] = useState(false);
  const hasPhone = Boolean(phone && phone.trim());

  const handlePickPhoto = async () => {
    if (picking) return;
    setPicking(true);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permissão necessária', 'Autorize o acesso às fotos para alterar sua foto de perfil.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
        base64: true,
      });
      if (!res.canceled && res.assets?.[0]) {
        const asset = res.assets[0];
        const nextUri = asset.base64
          ? `data:image/jpeg;base64,${asset.base64}`
          : asset.uri;
        if (nextUri) {
          await onSelectAvatar?.(nextUri);
        }
      }
    } catch {
      Alert.alert('Erro', 'Não foi possível selecionar a imagem.');
    } finally {
      setPicking(false);
    }
  };

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Editar perfil"
      subtitle="Seus dados da conta e telefone do WhatsApp"
    >
      <View style={styles.body}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingBottom: 4 }}>
          <UserAvatar uri={avatarUrl} name={name} size={60} />
          <View style={{ flex: 1, gap: 6 }}>
            <TouchableOpacity
              onPress={() => { void handlePickPhoto(); }}
              disabled={picking}
              activeOpacity={0.8}
              style={{
                alignSelf: 'flex-start',
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 999,
                backgroundColor: colors.surfaceContainerHigh,
              }}
            >
              <Text style={{ color: colors.ink, fontSize: 13, fontWeight: '600' }}>
                {picking ? 'Abrindo...' : avatarUrl ? 'Alterar foto' : 'Adicionar foto'}
              </Text>
            </TouchableOpacity>
            {Boolean(avatarUrl) && onRemoveAvatar && (
              <TouchableOpacity
                onPress={() => { void onRemoveAvatar(); }}
                activeOpacity={0.8}
                style={{ alignSelf: 'flex-start', paddingHorizontal: 4 }}
              >
                <Text style={{ color: colors.red, fontSize: 12, fontWeight: '600' }}>
                  Remover foto
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.muted }]}>Nome</Text>
          <View style={[styles.inputBox, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.hairline }]}>
            <TextInput
              style={[styles.input, { color: colors.ink }]}
              value={name}
              editable={false}
              accessibilityLabel="Nome"
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.muted }]}>E-mail</Text>
          <View style={[styles.inputBox, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.hairline }]}>
            <TextInput
              style={[styles.input, { color: colors.ink }]}
              value={email}
              editable={false}
              accessibilityLabel="E-mail"
            />
          </View>
        </View>

        <TouchableOpacity
          style={[styles.phoneRow, { borderTopColor: colors.hairline }]}
          onPress={() => {
            onClose();
            onEditPhone();
          }}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={hasPhone ? 'Trocar telefone WhatsApp' : 'Confirmar telefone WhatsApp'}
        >
          <View style={styles.phoneIcon}>
            <ProtoUiIcon name="phone" size={20} color={hasPhone ? colors.acc : colors.muted} />
          </View>
          <View style={styles.phoneMeta}>
            <Text style={[styles.phoneTitle, { color: colors.ink }]}>Telefone WhatsApp</Text>
            <Text style={[styles.phoneSub, { color: hasPhone ? colors.acc : colors.muted }]} numberOfLines={1}>
              {hasPhone ? `${formatPhoneNumber(phone ?? '')} · trocar número` : 'Confirmar número'}
            </Text>
          </View>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </TouchableOpacity>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 14,
  },
  field: {
    gap: 6,
  },
  label: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13.5,
    fontWeight: '600',
  },
  inputBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: v6Radii.md,
    paddingHorizontal: 16,
    height: 52,
    justifyContent: 'center',
  },
  input: {
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 14,
    paddingHorizontal: 2,
    minHeight: 60,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 6,
  },
  phoneIcon: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneMeta: {
    flex: 1,
    minWidth: 0,
  },
  phoneTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    fontWeight: '600',
  },
  phoneSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    marginTop: 2,
  },
});
