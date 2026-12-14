import type { ViewStyle } from 'react-native';
import { darkColors, lightColors, v5Radii } from './tokens';

/**
 * surfaces.ts — Superfícies Liquid Glass, glassmorphism e sombras flutuantes v5/HIG.
 * Sem imports runtime pesados para compatibilidade com testes Node (`tsx --test`).
 */

export type GlassVariant = 'dock' | 'header' | 'pill' | 'chip' | 'sheet';

export interface LiquidGlassTokens {
  tintColor: string;
  rimTopColor: string;
  rimBottomColor: string;
  strokeColor: string;
  blurIntensity: number;
  webBackdropFilter: string;
}

const VARIANT_BLUR_INTENSITY: Record<GlassVariant, { light: number; dark: number }> = {
  dock: { light: 42, dark: 46 },
  header: { light: 34, dark: 38 },
  pill: { light: 38, dark: 42 },
  chip: { light: 28, dark: 32 },
  sheet: { light: 48, dark: 52 },
};

const VARIANT_WEB_FILTER: Record<GlassVariant, string> = {
  dock: 'blur(28px) saturate(200%) brightness(1.03)',
  header: 'blur(22px) saturate(185%)',
  pill: 'blur(24px) saturate(190%)',
  chip: 'blur(18px) saturate(180%)',
  sheet: 'blur(32px) saturate(195%)',
};

/**
 * Retorna os tokens ópticos do material Liquid Glass para cada variante e tema.
 */
export function getLiquidGlassTokens(isDark: boolean, variant: GlassVariant): LiquidGlassTokens {
  const palette = isDark ? darkColors : lightColors;
  const tintMap: Record<GlassVariant, string> = {
    dock: palette.glassTintDock,
    header: palette.glassTintHeader,
    pill: palette.glassTintPill,
    chip: palette.glassTintChip,
    sheet: palette.glassTintSheet,
  };
  return {
    tintColor: tintMap[variant],
    rimTopColor: palette.glassRimTop,
    rimBottomColor: palette.glassRimBottom,
    strokeColor: palette.glassStroke,
    blurIntensity: isDark ? VARIANT_BLUR_INTENSITY[variant].dark : VARIANT_BLUR_INTENSITY[variant].light,
    webBackdropFilter: VARIANT_WEB_FILTER[variant],
  };
}

export function getFloatingSurfaceShadow(isDark: boolean): ViewStyle {
  return {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: isDark ? 0.7 : 0.08,
    shadowRadius: 24,
    elevation: isDark ? 8 : 4,
  };
}

export function getDockGlassStyle(isDark: boolean): ViewStyle {
  const palette = isDark ? darkColors : lightColors;
  return {
    backgroundColor: palette.glassTintDock,
    borderRadius: v5Radii.dock,
    borderWidth: 1,
    borderColor: palette.glassStroke,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: isDark ? 12 : 10 },
    shadowOpacity: isDark ? 0.55 : 0.11,
    shadowRadius: isDark ? 36 : 32,
    elevation: isDark ? 12 : 8,
  };
}

export function getSbarGlassStyle(isDark: boolean): ViewStyle {
  const palette = isDark ? darkColors : lightColors;
  return {
    backgroundColor: palette.glassTintHeader,
    borderBottomWidth: 1,
    borderBottomColor: palette.glassStroke,
  };
}
