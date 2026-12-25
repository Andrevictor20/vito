import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../context/ThemeContext';

export type FadeEdge = 'top' | 'bottom' | 'left' | 'right';

export interface ScrollEdgeFadeProps {
  edge?: FadeEdge;
  size?: number;
  maxOpacity?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

const EDGE_COORDS: Record<FadeEdge, { x1: string; y1: string; x2: string; y2: string }> = {
  top: { x1: '0', y1: '0', x2: '0', y2: '1' },
  bottom: { x1: '0', y1: '0', x2: '0', y2: '1' },
  left: { x1: '0', y1: '0', x2: '1', y2: '0' },
  right: { x1: '0', y1: '0', x2: '1', y2: '0' },
};

/**
 * Máscara gradual curta e translúcida (Scroll-Edge Continuity) para bordas
 * de rolagem, carrosséis horizontais e região sob a dock flutuante.
 */
export const ScrollEdgeFade: React.FC<ScrollEdgeFadeProps> = ({
  edge = 'bottom',
  size = 72,
  maxOpacity = 0.56,
  color,
  style,
}) => {
  const { colors } = useTheme();
  const fadeColor = color ?? colors.bg;
  const coords = EDGE_COORDS[edge];
  const isStartOpaque = edge === 'top' || edge === 'left';
  const start = { x: Number(coords.x1), y: Number(coords.y1) };
  const end = { x: Number(coords.x2), y: Number(coords.y2) };
  const gradColors: readonly [string, string] = isStartOpaque
    ? [fadeColor, 'transparent']
    : ['transparent', fadeColor];

  const posStyle: ViewStyle =
    edge === 'bottom'
      ? { left: 0, right: 0, bottom: 0, height: size }
      : edge === 'top'
        ? { left: 0, right: 0, top: 0, height: size }
        : edge === 'right'
          ? { top: 0, bottom: 0, right: 0, width: size }
          : { top: 0, bottom: 0, left: 0, width: size };

  return (
    <View pointerEvents="none" style={[styles.base, posStyle, { opacity: maxOpacity }, style]}>
      <LinearGradient colors={gradColors} start={start} end={end} style={StyleSheet.absoluteFill} />
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    position: 'absolute',
  },
});
