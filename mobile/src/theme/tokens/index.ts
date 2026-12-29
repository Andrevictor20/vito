import { darkColors, graphiteColors, harmonicAccentsDark, harmonicAccentsLight, lightColors, type ThemeColors } from './palette';
import { concentricRadius, MD3Shapes, radiiTokens, shapeTokens, v5Radii, v6Radii } from './radii';
import { tabularNumbers, typographyTokens } from './typography';
import { bookingTokens, BOTTOM_NAV_CLEARANCE, hitSlopTokens, spacingTokens } from './spacing';
import { shadowTokens } from './elevation';

export type ThemeVariant = 'light' | 'dark' | 'graphite';

export {
  v6Radii,
  v5Radii,
  MD3Shapes,
  harmonicAccentsLight,
  harmonicAccentsDark,
  lightColors,
  darkColors,
  graphiteColors,
  tabularNumbers,
  BOTTOM_NAV_CLEARANCE,
  concentricRadius,
  type ThemeColors,
};

export const tokens = {
  colors: { ...lightColors },
  typography: typographyTokens,
  shapes: shapeTokens,
  radii: radiiTokens,
  spacing: spacingTokens,
  shadows: shadowTokens,
  hitSlop: hitSlopTokens,
  booking: bookingTokens,
};

export const getThemeTokens = (modeOrDark: boolean | ThemeVariant) => {
  const resolvedColors =
    modeOrDark === 'graphite'
      ? graphiteColors
      : modeOrDark === true || modeOrDark === 'dark'
        ? darkColors
        : lightColors;
  return {
    ...tokens,
    colors: resolvedColors,
  };
};

export type ThemeTokens = ReturnType<typeof getThemeTokens>;
