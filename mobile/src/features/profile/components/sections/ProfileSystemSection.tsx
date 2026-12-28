import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { VitoGlassSurface } from '../../../../components/glass';
import { useTheme } from '../../../../context/ThemeContext';
import { v5Radii } from '../../../../theme/tokens';
import { StaggerItem } from '../../../../theme/vitoMotion';
import { profileStyles as styles } from '../../screens/ProfileScreen.styles';

interface ProfileSystemSectionProps {
  sessionsCount: number | null;
  checking: boolean;
  onPressDevices: () => void;
  onCheckUpdate: () => void;
}

export const ProfileSystemSection: React.FC<ProfileSystemSectionProps> = ({
  sessionsCount,
  checking,
  onPressDevices,
  onCheckUpdate,
}) => {
  const { colors } = useTheme();
  return (
    <StaggerItem index={5}>
      <Text style={[styles.lbl, { color: colors.muted }]}>Sistema</Text>
      <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.lst}>
        <TouchableOpacity style={styles.li} onPress={onPressDevices}>
          <View style={[styles.liIconBox, { backgroundColor: colors.bg }]}>
            <ProtoUiIcon name="devices" size={18} color={colors.ink} />
          </View>
          <Text style={[styles.liTitle, { color: colors.ink }]}>Dispositivos conectados</Text>
          <Text style={[styles.liMeta, { color: colors.muted }]}>
            {sessionsCount !== null ? `${sessionsCount} ${sessionsCount === 1 ? 'ativo' : 'ativos'}` : '1 ativo'}
          </Text>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </TouchableOpacity>

        <View style={[styles.divider, { backgroundColor: colors.line }]} />

        <TouchableOpacity style={styles.li} onPress={onCheckUpdate} disabled={checking}>
          <View style={[styles.liIconBox, { backgroundColor: colors.bg }]}>
            <ProtoUiIcon name="refresh" size={18} color={colors.ink} />
          </View>
          <Text style={[styles.liTitle, { color: colors.ink }]}>Atualizações</Text>
          {checking ? (
            <ActivityIndicator size="small" color={colors.ink} />
          ) : (
            <Text style={[styles.liMeta, { color: colors.muted }]}>Atualizado</Text>
          )}
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </TouchableOpacity>
      </VitoGlassSurface>
    </StaggerItem>
  );
};
