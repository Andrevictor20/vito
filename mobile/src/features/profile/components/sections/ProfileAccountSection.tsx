import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { VitoGlassSurface } from '../../../../components/glass';
import { useTheme } from '../../../../context/ThemeContext';
import { v5Radii } from '../../../../theme/tokens';
import { StaggerItem } from '../../../../theme/vitoMotion';
import { navigateToStore } from '../../../../navigation/screensNav';
import { profileStyles as styles } from '../../screens/ProfileScreen.styles';

interface ProfileAccountSectionProps {
  appVersion: string;
  onLogout: () => void;
  onOpenLogoutSheet: () => void;
}

export const ProfileAccountSection: React.FC<ProfileAccountSectionProps> = ({
  appVersion,
  onLogout,
  onOpenLogoutSheet,
}) => {
  const { colors } = useTheme();
  const items = [
    { page: 'priv' as const, icon: 'verified-user' as const, title: 'Privacidade e dados', sub: 'Permissões, IA e exclusão de conta' },
    { page: 'notif' as const, icon: 'notifications-none' as const, title: 'Notificações', sub: 'Escolha o que receber' },
    { page: 'help' as const, icon: 'help-outline' as const, title: 'Ajuda e suporte', sub: 'FAQ, contato e denúncias' },
    { page: 'about' as const, icon: 'info-outline' as const, title: 'Sobre o Vito', sub: `Versão ${appVersion} · termos e licenças` },
  ];

  return (
    <>
      <StaggerItem index={6}>
        <Text style={[styles.lbl, { color: colors.muted }]}>Conta e configurações</Text>
        <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.lst}>
          {items.map((item, idx) => (
            <React.Fragment key={item.page}>
              {idx > 0 && <View style={[styles.divider, { backgroundColor: colors.line }]} />}
              <TouchableOpacity style={styles.li} onPress={() => navigateToStore(item.page)}>
                <View style={[styles.liIconBox, { backgroundColor: colors.bg }]}>
                  <ProtoUiIcon name={item.icon} size={18} color={colors.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.liTitle, { color: colors.ink }]}>{item.title}</Text>
                  <Text style={[styles.liMeta, { color: colors.muted }]}>{item.sub}</Text>
                </View>
                <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
              </TouchableOpacity>
            </React.Fragment>
          ))}
        </VitoGlassSurface>
      </StaggerItem>

      <StaggerItem index={7}>
        <View style={styles.out}>
          <TouchableOpacity style={[styles.outBtn, { borderColor: colors.line }]} onPress={onLogout}>
            <Text style={[styles.outBtnText, { color: colors.ink }]}>Trocar de conta</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.outBtn, styles.outBtnDanger, { borderColor: colors.red }]}
            onPress={onOpenLogoutSheet}
          >
            <Text style={[styles.outBtnText, { color: colors.red }]}>Encerrar sessão</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.ver, { color: colors.muted }]}>
          Vito {appVersion}
        </Text>
      </StaggerItem>
    </>
  );
};
