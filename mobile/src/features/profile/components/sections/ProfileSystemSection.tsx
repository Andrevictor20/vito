import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { StaggerItem } from '../../../../theme/vitoMotion';
import { profileStyles as styles } from '../../screens/ProfileScreen.styles';

interface ProfileSystemSectionProps {
  checking: boolean;
  onCheckUpdate: () => void;
}

export const ProfileSystemSection: React.FC<ProfileSystemSectionProps> = ({
  checking,
  onCheckUpdate,
}) => {
  const { colors } = useTheme();
  return (
    <StaggerItem index={5}>
      <Text style={[styles.lbl, { color: colors.muted }]}>Sistema</Text>
      <View style={styles.lst}>
        <TouchableOpacity
          style={styles.li}
          onPress={onCheckUpdate}
          disabled={checking}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Verificar atualizações"
        >
          <View style={styles.liIconSlot}>
            <ProtoUiIcon name="refresh" size={19} color={colors.muted} />
          </View>
          <Text style={[styles.liTitle, { color: colors.ink, flex: 1 }]}>Atualizações</Text>
          {checking ? (
            <ActivityIndicator size="small" color={colors.ink} />
          ) : (
            <Text style={[styles.liMeta, { color: colors.muted }]}>Atualizado</Text>
          )}
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </TouchableOpacity>
      </View>
    </StaggerItem>
  );
};
