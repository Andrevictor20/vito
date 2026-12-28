/**
 * radii.ts — Escala única de formas M3 Vito (Plano 08 v6).
 * `MD3Shapes` é mantido apenas como alias de compatibilidade para a escala unificada.
 */

export const v6Radii = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 28,
  pill: 999,
} as const;

export const v5Radii = {
  none: 0,
  xs: 4,
  sm: 10,
  md: 14,
  lg: 20,
  evc: 20,
  card: 22,
  xl: 28,
  sheet: 28,
  phone: 32,
  dock: 40,
  pill: 999,
  full: 999,
} as const;

export const MD3Shapes = {
  none: 0,
  extraSmall: 4,
  small: 12,
  medium: 18,
  large: 22,
  largeIncreased: 22,
  extraLarge: 28,
  full: 9999,
};

export const shapeTokens = {
  none: v5Radii.none,
  xs: v5Radii.xs,
  sm: v5Radii.sm,
  md: v5Radii.md,
  lg: v5Radii.lg,
  card: v5Radii.card,
  xl: v5Radii.sheet,
  full: v5Radii.full,
  extraSmall: MD3Shapes.extraSmall,
  small: MD3Shapes.small,
  medium: MD3Shapes.medium,
  large: MD3Shapes.large,
  largeIncreased: MD3Shapes.largeIncreased,
  extraLarge: MD3Shapes.extraLarge,
} as const;

export const radiiTokens = {
  ...v5Radii,
  extraSmall: MD3Shapes.extraSmall,
  small: MD3Shapes.small,
  medium: MD3Shapes.medium,
  large: MD3Shapes.large,
  largeIncreased: MD3Shapes.largeIncreased,
  extraLarge: MD3Shapes.extraLarge,
} as const;

export function concentricRadius(outerRadius: number, padding: number, minRadius = 8): number {
  return Math.max(minRadius, Math.round(outerRadius - padding));
}
