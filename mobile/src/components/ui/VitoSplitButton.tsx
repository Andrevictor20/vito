import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback } from '../../theme/motion';

export interface VitoSplitButtonProps {
  label: string;
  onPress: () => void;
  onPressMenu: () => void;
  variant?: 'primary' | 'tonal';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * VitoSplitButton — Botão dividido M3 DS v6 (ação principal em 1 toque + gatilho de variantes).
 */
export const VitoSplitButton: React.FC<VitoSplitButtonProps> = ({
  label,
  onPress,
  onPressMenu,
  variant = 'primary',
  disabled = false,
  style,
}) => {
  const { colors } = useTheme();
  const bg = variant === 'primary' ? colors.primary : colors.surfaceContainerHigh;
  const fg = variant === 'primary' ? colors.onPrimary : colors.ink;
  const dividerColor = variant === 'primary' ? colors.onPrimary : colors.line;

  return (
    <View style={[styles.wrap, { opacity: disabled ? 0.5 : 1 }, style]}>
      <Pressable
        disabled={disabled}
        onPress={() => {
          hapticFeedback.light();
          onPress();
        }}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.main,
          { backgroundColor: bg, opacity: pressed ? 0.88 : 1 },
        ]}
      >
        <Text style={[styles.label, { color: fg }]} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
      <View style={[styles.divider, { backgroundColor: dividerColor }]} />
      <Pressable
        disabled={disabled}
        onPress={() => {
          hapticFeedback.selection();
          onPressMenu();
        }}
        accessibilityRole="button"
        accessibilityLabel={`Mais opções para ${label}`}
        style={({ pressed }) => [
          styles.menuBtn,
          { backgroundColor: bg, opacity: pressed ? 0.88 : 1 },
        ]}
      >
        <Text style={[styles.chevron, { color: fg }]}>▾</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 999,
    overflow: 'hidden',
    minHeight: 44,
  },
  main: {
    flex: 1,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    opacity: 0.25,
  },
  menuBtn: {
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: 'Inter_600SemiBold', fontSize: 14,
    fontWeight: '600',
  },
  chevron: {
    fontFamily: 'Inter_600SemiBold', fontSize: 13,
    fontWeight: '600',
  },
});
