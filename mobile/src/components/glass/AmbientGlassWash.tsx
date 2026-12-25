import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../context/ThemeContext';

/**
 * Camada ambiente sutil acelerada por GPU (LinearGradient nativo).
 * Substitui o antigo SVG full-screen com 3 RadialGradients que causava
 * slow bitmap uploads e engasgos em dispositivos Android modestos.
 */
export const AmbientGlassWash: React.FC = () => {
  const { colors, isDark } = useTheme();
  const topTint = isDark ? colors.blueBg : colors.blueBg;
  const botTint = isDark ? colors.greenBg : colors.greenBg;
  const washOpacity = Platform.OS === 'android' ? (isDark ? 0.14 : 0.22) : isDark ? 0.18 : 0.28;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={[topTint, colors.bg, botTint]}
        locations={[0, 0.5, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={[StyleSheet.absoluteFill, { opacity: washOpacity }]}
      />
    </View>
  );
};
