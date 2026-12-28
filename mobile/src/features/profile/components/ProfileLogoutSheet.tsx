import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { profileStyles as styles } from '../screens/ProfileScreen.styles';

interface ProfileLogoutSheetProps {
  visible: boolean;
  onClose: () => void;
  onConfirmLogout: () => void;
}

export const ProfileLogoutSheet: React.FC<ProfileLogoutSheetProps> = ({
  visible,
  onClose,
  onConfirmLogout,
}) => {
  const { colors } = useTheme();

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Encerrar sessão?"
      subtitle="Suas conversas continuam salvas neste aparelho."
    >
      <View style={{ paddingHorizontal: 20, paddingBottom: 24, gap: 10 }}>
        <TouchableOpacity
          style={[styles.delBtn, { backgroundColor: colors.red, borderColor: colors.red }]}
          onPress={onConfirmLogout}
        >
          <Text style={[styles.delBtnText, { color: colors.onError }]}>Encerrar sessão</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.outBtn, { borderColor: colors.hairline }]}
          onPress={onClose}
        >
          <Text style={[styles.outBtnText, { color: colors.ink }]}>Cancelar</Text>
        </TouchableOpacity>
      </View>
    </VitoSheet>
  );
};
