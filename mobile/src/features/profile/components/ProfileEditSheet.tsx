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
      subtitle="Seus dados da conta e telefone do WhatsApp."
    >
      <View style={styles.body}>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.muted }]}>Nome</Text>
          <View style={[styles.inputBox, { borderColor: colors.hairline }]}>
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
          <View style={[styles.inputBox, { borderColor: colors.hairline }]}>
            <TextInput
              style={[styles.input, { color: colors.ink }]}
              value={email}
              editable={false}
              accessibilityLabel="E-mail"
            />
          </View>
        </View>

        <TouchableOpacity
          style={[styles.phoneRow, { borderColor: colors.hairline }]}
          onPress={() => {
            onClose();
            onEditPhone();
          }}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={hasPhone ? 'Trocar telefone WhatsApp' : 'Confirmar telefone WhatsApp'}
        >
          <View style={styles.phoneIcon}>
            <ProtoUiIcon name="phone" size={18} color={hasPhone ? colors.acc : colors.muted} />
          </View>
          <View style={styles.phoneMeta}>
            <Text style={[styles.phoneTitle, { color: colors.ink }]}>Telefone WhatsApp</Text>
            <Text style={[styles.phoneSub, { color: hasPhone ? colors.acc : colors.muted }]} numberOfLines={1}>
              {hasPhone ? `${formatPhoneNumber(phone ?? '')} · Trocar` : 'Confirmar número'}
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
    fontFamily: 'Geist_500Medium',
    fontSize: 12,
    letterSpacing: 0.1,
  },
  inputBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: v6Radii.md,
    paddingHorizontal: 14,
    height: 46,
    justifyContent: 'center',
  },
  input: {
    fontFamily: 'Geist',
    fontSize: 14.5,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: v6Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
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
    fontFamily: 'Geist_500Medium',
    fontSize: 14,
    fontWeight: '500',
  },
  phoneSub: {
    fontFamily: 'Geist',
    fontSize: 12.5,
    marginTop: 1,
  },
});
