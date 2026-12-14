import React, { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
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
  const uid = useId().replace(/:/g, '');
  const gradId = `vitoEdgeFade_${edge}_${uid}`;
  const fadeColor = color ?? colors.bg;
  const coords = EDGE_COORDS[edge];
  const isStartOpaque = edge === 'top' || edge === 'left';

  const posStyle: ViewStyle =
    edge === 'bottom'
      ? { left: 0, right: 0, bottom: 0, height: size }
      : edge === 'top'
        ? { left: 0, right: 0, top: 0, height: size }
        : edge === 'right'
          ? { top: 0, bottom: 0, right: 0, width: size }
          : { top: 0, bottom: 0, left: 0, width: size };

  return (
    <View pointerEvents="none" style={[styles.base, posStyle, style]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={gradId} x1={coords.x1} y1={coords.y1} x2={coords.x2} y2={coords.y2}>
            <Stop
              offset="0"
              stopColor={fadeColor}
              stopOpacity={isStartOpaque ? String(maxOpacity) : '0'}
            />
            <Stop
              offset="0.55"
              stopColor={fadeColor}
              stopOpacity={String(Number((maxOpacity * 0.42).toFixed(2)))}
            />
            <Stop
              offset="1"
              stopColor={fadeColor}
              stopOpacity={isStartOpaque ? '0' : String(maxOpacity)}
            />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradId})`} />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    position: 'absolute',
  },
});
