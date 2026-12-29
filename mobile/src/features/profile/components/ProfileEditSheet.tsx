import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { v6Radii } from '../../../theme/tokens';
import { formatPhoneNumber } from '../../../utils/formatting/phoneFormat';

interface ProfileEditSheetProps {
  visible: boolean;
  name: string;
  email: string;
  phone?: string;
  onClose: () => void;
  onEditPhone: () => void;
}

export const ProfileEditSheet: React.FC<ProfileEditSheetProps> = ({
  visible,
  name,
  email,
  phone,
  onClose,
  onEditPhone,
}) => {
  const { colors } = useTheme();
  const hasPhone = Boolean(phone && phone.trim());

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Editar perfil"
      subtitle="Seus dados da conta e telefone do WhatsApp"
    >
      <View style={styles.body}>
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
