import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import { profileStyles as styles } from '../screens/ProfileScreen.styles';

const THEME_LABELS = { light: 'Claro', dark: 'Escuro', graphite: 'Cinza', system: 'Sistema' } as const;
const THEME_MODES = ['light', 'dark', 'graphite', 'system'] as const;

export const ProfileThemeRow: React.FC = () => {
  const { colors, themeMode, setThemeMode } = useTheme();

  return (
    <View style={styles.li}>
      <View style={styles.liIconSlot}>
        <ProtoUiIcon name="wb-sunny" size={19} color={colors.muted} />
      </View>
      <Text style={[styles.liTitle, { color: colors.ink }]}>Tema</Text>
      <View style={[styles.themeSeg, { backgroundColor: colors.surfaceContainerHigh }]}>
        {THEME_MODES.map((mode) => {
          const active = themeMode === mode;
          return (
            <TouchableOpacity
              key={mode}
              style={[styles.themeBtn, active && [styles.themeBtnActive, { backgroundColor: colors.ink }]]}
              onPress={(e) => {
                hapticFeedback.selection();
                const { pageX, pageY } = e.nativeEvent;
                setThemeMode(
                  mode,
                  typeof pageX === 'number' && typeof pageY === 'number'
                    ? { x: pageX, y: pageY }
                    : undefined
                );
              }}
            >
              <Text style={[styles.themeBtnText, { color: active ? colors.bg : colors.muted }]}>
                {THEME_LABELS[mode]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};
