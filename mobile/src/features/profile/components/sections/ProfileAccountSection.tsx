import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { PressableScale, StaggerItem } from '../../../../theme/vitoMotion';
import { getSoftShadow } from '../../../../theme/surfaces';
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
  const { colors, isDark } = useTheme();
  const items = [
    { page: 'priv' as const, icon: 'verified-user' as const, title: 'Privacidade e dados', sub: 'O que o Vito guarda e por quanto tempo' },
    { page: 'notif' as const, icon: 'notifications-none' as const, title: 'Notificações', sub: 'Resumo diário e avisos do Vito' },
    { page: 'help' as const, icon: 'help-outline' as const, title: 'Ajuda', sub: 'Guias rápidos e suporte' },
    { page: 'about' as const, icon: 'info-outline' as const, title: 'Sobre e termos', sub: `Versão ${appVersion}, termos de uso e privacidade` },
  ];

  return (
    <>
      <StaggerItem index={3}>
        <Text style={[styles.lbl, { color: colors.muted }]}>Privacidade e ajuda</Text>
        <View
          style={[
            styles.lst,
            getSoftShadow(isDark, 'card'),
            { backgroundColor: colors.surfaceContainerLow, borderColor: colors.hairline },
          ]}
        >
          {items.map((item, idx) => (
            <React.Fragment key={item.page}>
              {idx > 0 && <View style={[styles.divider, { backgroundColor: colors.hairline }]} />}
              <PressableScale
                style={styles.li}
                onPress={() => navigateToStore(item.page)}
                accessibilityRole="button"
                accessibilityLabel={item.title}
              >
                <View style={styles.liIconSlot}>
                  <ProtoUiIcon name={item.icon} size={22} color={colors.muted} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.liTitle, { color: colors.ink }]}>{item.title}</Text>
                  <Text style={[styles.liMeta, { color: colors.muted }]}>{item.sub}</Text>
                </View>
                <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
              </PressableScale>
            </React.Fragment>
          ))}
        </View>
      </StaggerItem>

      <StaggerItem index={4}>
        <View style={styles.out}>
          <TouchableOpacity
            style={[styles.outBtn, { backgroundColor: colors.surfaceContainerHigh, borderColor: 'transparent' }]}
            onPress={onLogout}
            accessibilityRole="button"
            accessibilityLabel="Trocar de conta"
          >
            <Text style={[styles.outBtnText, { color: colors.ink }]}>Trocar de conta</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.outBtn, styles.outBtnDanger, { borderColor: colors.hairline }]}
            onPress={onOpenLogoutSheet}
            accessibilityRole="button"
            accessibilityLabel="Encerrar sessão"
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
