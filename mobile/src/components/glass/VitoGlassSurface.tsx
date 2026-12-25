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
import { LinearGradient } from 'expo-linear-gradient';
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
  bottomFlat?: boolean;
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
  card: v5Radii.card,
};

/**
 * Superfície óptica Apple Liquid Glass multiplataforma:
 * - Camada 1: Blur nativo (`dimezisBlurView`) ou `backdropFilter` saturado na Web.
 * - Camada 2: Tint translúcido calibrado por variante e tema.
 * - Camada 3: Gradiente especular diagonal (refração de luz top-left -> bottom-right).
 * - Camada 4: Anel interno contínuo (inner bevel) acompanhando o `borderRadius`.
 */
export const VitoGlassSurface: React.FC<VitoGlassSurfaceProps> = ({
  variant = 'pill',
  intensityOverride,
  borderRadius,
  opaqueFallback = false,
  showSpecularRim = true,
  showBorder = variant !== 'header',
  bottomFlat = false,
  style,
  contentStyle,
  accessibilityRole,
  testID,
  children,
}) => {
  const { colors, isDark } = useTheme();
  const glass = getLiquidGlassTokens(isDark, variant);
  const resolvedRadius = borderRadius ?? DEFAULT_RADIUS_BY_VARIANT[variant];
  const innerRadius = Math.max(0, resolvedRadius - 1);
  const intensity = intensityOverride ?? glass.blurIntensity;
  const isAndroid = Platform.OS === 'android';
  const useLiveBlur = Platform.OS === 'ios' && !opaqueFallback;
  const useAndroidTonal = isAndroid && !opaqueFallback;
  const renderSpecular = showSpecularRim && !opaqueFallback && (!isAndroid || variant === 'dock' || variant === 'sheet');

  const androidBg =
    variant === 'card' || variant === 'sheet'
      ? isDark
        ? colors.surf
        : colors.bg
      : variant === 'header'
        ? colors.bg
        : isDark
          ? colors.surfaceVariant
          : colors.surf;

  const cornerStyle: ViewStyle = bottomFlat
    ? { borderTopLeftRadius: resolvedRadius, borderTopRightRadius: resolvedRadius, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }
    : { borderRadius: resolvedRadius };
  const innerCornerStyle: ViewStyle = bottomFlat
    ? { borderTopLeftRadius: innerRadius, borderTopRightRadius: innerRadius, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }
    : { borderRadius: innerRadius };
  const webGlassStyle: StyleProp<ViewStyle> =
    Platform.OS === 'web' && !opaqueFallback
      ? ({ backdropFilter: glass.webBackdropFilter, WebkitBackdropFilter: glass.webBackdropFilter, boxShadow: glass.webBoxShadow } as ViewStyle)
      : null;

  return (
    <View
      testID={testID}
      accessibilityRole={accessibilityRole}
      style={[
        styles.container,
        cornerStyle,
        {
          backgroundColor: opaqueFallback
            ? colors.surf
            : useAndroidTonal
              ? androidBg
              : Platform.OS === 'web'
                ? glass.tintColor
                : 'transparent',
          borderWidth: showBorder ? StyleSheet.hairlineWidth : 0,
          borderColor: showBorder ? (useAndroidTonal ? colors.line : glass.strokeColor) : 'transparent',
        },
        webGlassStyle,
        style,
      ]}
    >
      {useLiveBlur ? (
        <BlurView
          pointerEvents="none"
          intensity={intensity}
          tint={isDark ? 'dark' : 'light'}
          style={[StyleSheet.absoluteFill, cornerStyle]}
        />
      ) : null}

      {useLiveBlur ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, cornerStyle, { backgroundColor: glass.tintColor }]}
        />
      ) : null}

      {renderSpecular ? (
        <>
          <LinearGradient
            pointerEvents="none"
            colors={glass.specularColors}
            locations={[0, 0.42, 1]}
            start={{ x: 0.04, y: 0 }}
            end={{ x: 0.96, y: 1 }}
            style={[StyleSheet.absoluteFill, cornerStyle, isAndroid && { opacity: 0.35 }]}
          />
          {resolvedRadius > 0 ? (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                styles.innerBevel,
                innerCornerStyle,
                {
                  borderColor: glass.innerGlowColor,
                  borderTopColor: glass.rimTopColor,
                  borderBottomColor: bottomFlat ? 'transparent' : glass.rimBottomColor,
                  borderBottomWidth: bottomFlat ? 0 : StyleSheet.hairlineWidth,
                  opacity: isAndroid ? 0.55 : 1,
                },
              ]}
            />
          ) : (
            <View
              pointerEvents="none"
              style={[styles.rimHeaderBottom, { backgroundColor: glass.rimBottomColor }]}
            />
          )}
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
  innerBevel: {
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
  },
  rimHeaderBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
});
