import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import {
  getCenteredContentStyle,
  getResponsiveLayout,
  type ResponsiveLayout,
  type ScreenSizeClass,
} from './responsiveLayoutCore';

export {
  getCenteredContentStyle,
  getResponsiveLayout,
  type ResponsiveLayout,
  type ScreenSizeClass,
};

/**
 * Hook reativo para adaptar espaçamento, larguras máximas e escala em telas pequenas e tablets.
 */
export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  return useMemo(() => getResponsiveLayout(width, height), [width, height]);
}
