import React, { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';

/**
 * Camada ambiente sutil atrás do conteúdo para dar cor de refração real
 * às superfícies Liquid Glass (Header, Cards e FloatingTabBar), inspirada em `.lg-ambient`.
 */
export const AmbientGlassWash: React.FC = () => {
  const { colors, isDark } = useTheme();
  const uid = useId().replace(/:/g, '');
  const g1 = `vitoAmbTop_${uid}`;
  const g2 = `vitoAmbMid_${uid}`;
  const g3 = `vitoAmbBot_${uid}`;
  const opMain = isDark ? '0.09' : '0.08';
  const opSec = isDark ? '0.06' : '0.05';

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id={g1} cx="18%" cy="10%" r="55%">
            <Stop offset="0" stopColor={colors.blue} stopOpacity={opMain} />
            <Stop offset="1" stopColor={colors.blue} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={g2} cx="88%" cy="28%" r="52%">
            <Stop offset="0" stopColor={colors.purple} stopOpacity={opSec} />
            <Stop offset="1" stopColor={colors.purple} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={g3} cx="50%" cy="92%" r="56%">
            <Stop offset="0" stopColor={colors.acc} stopOpacity={opSec} />
            <Stop offset="1" stopColor={colors.acc} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${g1})`} />
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${g2})`} />
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${g3})`} />
      </Svg>
    </View>
  );
};
