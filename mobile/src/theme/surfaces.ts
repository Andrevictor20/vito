import type { ViewStyle } from 'react-native';
import { darkColors, graphiteColors, lightColors, v5Radii, type ThemeVariant } from './tokens';

/**
 * surfaces.ts — Superfícies Liquid Glass, glassmorphism e sombras flutuantes v5/HIG.
 * Sem imports runtime pesados para compatibilidade com testes Node (`tsx --test`).
 */

export type GlassVariant = 'dock' | 'header' | 'pill' | 'chip' | 'sheet' | 'card';

export interface LiquidGlassTokens {
  tintColor: string;
  rimTopColor: string;
  rimBottomColor: string;
  strokeColor: string;
  specularColors: readonly [string, string, string];
  innerGlowColor: string;
  bevelStrokeColor: string;
  blurIntensity: number;
  webBackdropFilter: string;
  webBoxShadow: string;
}

const VARIANT_BLUR_INTENSITY: Record<GlassVariant, { light: number; dark: number }> = {
  dock: { light: 48, dark: 52 },
  header: { light: 36, dark: 40 },
  pill: { light: 40, dark: 44 },
  chip: { light: 30, dark: 34 },
  sheet: { light: 54, dark: 58 },
  card: { light: 22, dark: 24 },
};

const VARIANT_WEB_FILTER: Record<GlassVariant, { light: string; dark: string }> = {
  dock: {
    light: 'blur(30px) saturate(210%) brightness(1.04)',
    dark: 'blur(30px) saturate(195%) brightness(1.02)',
  },
  header: {
    light: 'blur(24px) saturate(190%)',
    dark: 'blur(24px) saturate(185%)',
  },
  pill: {
    light: 'blur(26px) saturate(200%) brightness(1.02)',
    dark: 'blur(26px) saturate(190%)',
  },
  chip: {
    light: 'blur(20px) saturate(185%)',
    dark: 'blur(20px) saturate(180%)',
  },
  sheet: {
    light: 'blur(36px) saturate(200%) brightness(1.03)',
    dark: 'blur(36px) saturate(195%)',
  },
  card: {
    light: 'blur(18px) saturate(190%) brightness(1.02)',
    dark: 'blur(18px) saturate(180%)',
  },
};

const VARIANT_WEB_SHADOW: Record<GlassVariant, { light: string; dark: string }> = {
  dock: {
    light: '0 12px 32px -6px rgba(15, 23, 42, 0.15), 0 2px 8px rgba(15, 23, 42, 0.08), inset 0 1px 0.5px rgba(255, 255, 255, 0.96), inset 0 -1px 0.5px rgba(15, 23, 42, 0.10)',
    dark: '0 16px 40px -6px rgba(0, 0, 0, 0.65), 0 3px 12px rgba(0, 0, 0, 0.40), inset 0 1px 0.5px rgba(255, 255, 255, 0.15), inset 0 -1px 0.5px rgba(255, 255, 255, 0.03)',
  },
  header: {
    light: 'none',
    dark: 'none',
  },
  pill: {
    light: '0 6px 20px -4px rgba(15, 23, 42, 0.12), 0 1px 3px rgba(15, 23, 42, 0.07), inset 0 1px 0.5px rgba(255, 255, 255, 0.94), inset 0 -1px 0.5px rgba(15, 23, 42, 0.08)',
    dark: '0 8px 22px -4px rgba(0, 0, 0, 0.50), 0 1px 4px rgba(0, 0, 0, 0.32), inset 0 1px 0.5px rgba(255, 255, 255, 0.13), inset 0 -1px 0.5px rgba(255, 255, 255, 0.02)',
  },
  chip: {
    light: '0 6px 20px -4px rgba(15, 23, 42, 0.12), 0 1px 3px rgba(15, 23, 42, 0.07), inset 0 1px 0.5px rgba(255, 255, 255, 0.94), inset 0 -1px 0.5px rgba(15, 23, 42, 0.08)',
    dark: '0 8px 22px -4px rgba(0, 0, 0, 0.50), 0 1px 4px rgba(0, 0, 0, 0.32), inset 0 1px 0.5px rgba(255, 255, 255, 0.13), inset 0 -1px 0.5px rgba(255, 255, 255, 0.02)',
  },
  sheet: {
    light: '0 -12px 36px -6px rgba(15, 23, 42, 0.14), inset 0 1px 0.5px rgba(255, 255, 255, 0.95)',
    dark: '0 -14px 40px -6px rgba(0, 0, 0, 0.62), inset 0 1px 0.5px rgba(255, 255, 255, 0.14)',
  },
  card: {
    light: '0 6px 22px -6px rgba(15, 23, 42, 0.10), 0 1px 3px rgba(15, 23, 42, 0.06), inset 0 1px 0.5px rgba(255, 255, 255, 0.92), inset 0 -1px 0.5px rgba(15, 23, 42, 0.06)',
    dark: '0 8px 24px -6px rgba(0, 0, 0, 0.45), inset 0 1px 0.5px rgba(255, 255, 255, 0.11), inset 0 -1px 0.5px rgba(255, 255, 255, 0.02)',
  },
};

const pickSurfacePalette = (themeOrDark: boolean | ThemeVariant) =>
  themeOrDark === 'graphite'
    ? graphiteColors
    : themeOrDark === true || themeOrDark === 'dark'
      ? darkColors
      : lightColors;

/**
 * Retorna os tokens ópticos do material Liquid Glass para cada variante e tema.
 */
export function getLiquidGlassTokens(
  isDarkOrTheme: boolean | ThemeVariant,
  variant: GlassVariant,
): LiquidGlassTokens {
  const isDark = isDarkOrTheme === true || isDarkOrTheme === 'dark' || isDarkOrTheme === 'graphite';
  const palette = pickSurfacePalette(isDarkOrTheme);
  const tintMap: Record<GlassVariant, string> = {
    dock: palette.glassTintDock,
    header: palette.glassTintHeader,
    pill: palette.glassTintPill,
    chip: palette.glassTintChip,
    sheet: palette.glassTintSheet,
    card: palette.glassTintCard,
  };
  return {
    tintColor: tintMap[variant],
    rimTopColor: palette.glassRimTop,
    rimBottomColor: palette.glassRimBottom,
    strokeColor: palette.glassStroke,
    specularColors: [
      palette.glassSpecularStart,
      palette.glassSpecularMid,
      palette.glassSpecularEnd,
    ],
    innerGlowColor: palette.glassInnerGlow,
    bevelStrokeColor: palette.glassActivePillBorder,
    blurIntensity: isDark ? VARIANT_BLUR_INTENSITY[variant].dark : VARIANT_BLUR_INTENSITY[variant].light,
    webBackdropFilter: isDark ? VARIANT_WEB_FILTER[variant].dark : VARIANT_WEB_FILTER[variant].light,
    webBoxShadow: isDark ? VARIANT_WEB_SHADOW[variant].dark : VARIANT_WEB_SHADOW[variant].light,
  };
}

export type SoftShadowLevel = 'card' | 'pill' | 'floating' | 'sheet';

const SOFT_WEB_SHADOW: Record<SoftShadowLevel, { light: string; dark: string }> = {
  card: {
    light: '0 1px 2px rgba(17, 17, 19, 0.025), 0 3px 10px -4px rgba(17, 17, 19, 0.045)',
    dark: '0 1px 3px rgba(0, 0, 0, 0.16), 0 6px 14px -6px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.04)',
  },
  pill: {
    light: '0 1px 2px rgba(17, 17, 19, 0.03), 0 2px 6px -2px rgba(17, 17, 19, 0.05)',
    dark: '0 1px 4px -1px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
  },
  floating: {
    light: '0 2px 5px rgba(17, 17, 19, 0.035), 0 8px 18px -6px rgba(17, 17, 19, 0.075)',
    dark: '0 3px 8px rgba(0, 0, 0, 0.24), 0 10px 22px -6px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
  },
  sheet: {
    light: '0 -2px 14px -4px rgba(17, 17, 19, 0.06), 0 -1px 2px rgba(17, 17, 19, 0.03)',
    dark: '0 -4px 16px -4px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
  },
};

const SOFT_NATIVE_SHADOW: Record<SoftShadowLevel, { light: ViewStyle; dark: ViewStyle }> = {
  card: {
    light: { shadowColor: '#111113', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.03, shadowRadius: 6, elevation: 1 },
    dark: { shadowColor: '#000000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.16, shadowRadius: 7, elevation: 2 },
  },
  pill: {
    light: { shadowColor: '#111113', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.035, shadowRadius: 4, elevation: 1 },
    dark: { shadowColor: '#000000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.18, shadowRadius: 5, elevation: 1 },
  },
  floating: {
    light: { shadowColor: '#111113', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 10, elevation: 3 },
    dark: { shadowColor: '#000000', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.24, shadowRadius: 11, elevation: 3 },
  },
  sheet: {
    light: { shadowColor: '#111113', shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.07, shadowRadius: 12, elevation: 4 },
    dark: { shadowColor: '#000000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.26, shadowRadius: 14, elevation: 5 },
  },
};

/**
 * Sombras leves em duas camadas (contact + ambient), compatíveis com Web (boxShadow)
 * e Nativo (shadow* + elevation), sem import pesado de react-native.
 */
export function getSoftShadow(
  isDarkOrTheme: boolean | ThemeVariant,
  level: SoftShadowLevel = 'card',
): ViewStyle {
  const isDark = isDarkOrTheme === true || isDarkOrTheme === 'dark' || isDarkOrTheme === 'graphite';
  const base = isDark ? SOFT_NATIVE_SHADOW[level].dark : SOFT_NATIVE_SHADOW[level].light;
  if (typeof document !== 'undefined') {
    return {
      ...base,
      boxShadow: isDark ? SOFT_WEB_SHADOW[level].dark : SOFT_WEB_SHADOW[level].light,
    } as ViewStyle;
  }
  return base;
}

export function getFloatingSurfaceShadow(isDark: boolean): ViewStyle {
  return getSoftShadow(isDark, 'floating');
}

export function getDockGlassStyle(isDarkOrTheme: boolean | ThemeVariant): ViewStyle {
  const palette = pickSurfacePalette(isDarkOrTheme);
  return {
    backgroundColor: palette.glassTintDock,
    borderRadius: v5Radii.dock,
    borderWidth: 1,
    borderColor: palette.glassStroke,
    ...getSoftShadow(isDarkOrTheme, 'floating'),
  };
}

export function getSbarGlassStyle(isDarkOrTheme: boolean | ThemeVariant): ViewStyle {
  const palette = pickSurfacePalette(isDarkOrTheme);
  return {
    backgroundColor: palette.glassTintHeader,
    borderBottomWidth: 1,
    borderBottomColor: palette.glassStroke,
  };
}
