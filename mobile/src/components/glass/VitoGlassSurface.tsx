import React from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type AccessibilityRole,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme } from '../../context/ThemeContext';
import { getLiquidGlassTokens, type GlassVariant } from '../../theme/surfaces';
import { v5Radii } from '../../theme/tokens';

export interface VitoGlassSurfaceProps {
  variant?: GlassVariant;
  intensityOverride?: number;
  borderRadius?: number;
  opaqueFallback?: boolean;
  showSpecularRim?: boolean;
  showBorder?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  accessibilityRole?: AccessibilityRole;
  testID?: string;
  children: React.ReactNode;
}

const DEFAULT_RADIUS_BY_VARIANT: Record<GlassVariant, number> = {
  dock: v5Radii.dock,
  header: 0,
  pill: v5Radii.pill,
  chip: v5Radii.pill,
  sheet: v5Radii.sheet,
};

/**
 * Superfície óptica Apple Liquid Glass multiplataforma:
 * - Android: BlurView (`dimezisBlurView`) + tint + borda especular superior.
 * - Web: `backdropFilter: blur(...) saturate(...)` + borda especular.
 * - Fallback sólido automático quando `opaqueFallback` está ativo.
 */
export const VitoGlassSurface: React.FC<VitoGlassSurfaceProps> = ({
  variant = 'pill',
  intensityOverride,
  borderRadius,
  opaqueFallback = false,
  showSpecularRim = true,
  showBorder = variant !== 'header',
  style,
  contentStyle,
  accessibilityRole,
  testID,
  children,
}) => {
  const { colors, isDark } = useTheme();
  const glass = getLiquidGlassTokens(isDark, variant);
  const resolvedRadius = borderRadius ?? DEFAULT_RADIUS_BY_VARIANT[variant];
  const intensity = intensityOverride ?? glass.blurIntensity;

  const webGlassStyle: StyleProp<ViewStyle> =
    Platform.OS === 'web' && !opaqueFallback
      ? ({
          backdropFilter: glass.webBackdropFilter,
          WebkitBackdropFilter: glass.webBackdropFilter,
        } as ViewStyle)
      : null;

  return (
    <View
      testID={testID}
      accessibilityRole={accessibilityRole}
      style={[
        styles.container,
        {
          borderRadius: resolvedRadius,
          backgroundColor: opaqueFallback
            ? colors.surf
            : Platform.OS === 'web'
              ? glass.tintColor
              : 'transparent',
          borderWidth: showBorder ? 1 : 0,
          borderColor: showBorder ? glass.strokeColor : 'transparent',
        },
        webGlassStyle,
        style,
      ]}
    >
      {Platform.OS !== 'web' && !opaqueFallback ? (
        <BlurView
          pointerEvents="none"
          intensity={intensity}
          tint={isDark ? 'dark' : 'light'}
          experimentalBlurMethod="dimezisBlurView"
          style={[StyleSheet.absoluteFill, { borderRadius: resolvedRadius }]}
        />
      ) : null}

      {Platform.OS !== 'web' && !opaqueFallback ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: glass.tintColor, borderRadius: resolvedRadius },
          ]}
        />
      ) : null}

      {showSpecularRim && !opaqueFallback ? (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.rimTop,
              {
                backgroundColor: glass.rimTopColor,
                left: resolvedRadius > 0 ? Math.min(18, Math.round(resolvedRadius * 0.45)) : 0,
                right: resolvedRadius > 0 ? Math.min(18, Math.round(resolvedRadius * 0.45)) : 0,
              },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.rimBottom,
              {
                backgroundColor: glass.rimBottomColor,
                left: resolvedRadius > 0 ? Math.min(18, Math.round(resolvedRadius * 0.45)) : 0,
                right: resolvedRadius > 0 ? Math.min(18, Math.round(resolvedRadius * 0.45)) : 0,
              },
            ]}
          />
        </>
      ) : null}

      {contentStyle ? <View style={contentStyle}>{children}</View> : children}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
  },
  rimTop: {
    position: 'absolute',
    top: 0,
    height: 1.25,
    opacity: 0.95,
  },
  rimBottom: {
    position: 'absolute',
    bottom: 0,
    height: 1,
    opacity: 0.85,
  },
});
