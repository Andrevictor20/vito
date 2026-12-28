import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect, SvgUri } from 'react-native-svg';
import { BrandLogo } from '../../../icons/IconRegistry';
import { useTheme } from '../../../context/ThemeContext';

const CORE_BRAND_IDS = new Set(['gcal', 'gmail', 'wa', 'gdrive', 'telegram']);
const RASTER_EXT_RE = /\.(png|jpe?g|webp)(\?.*)?$/i;

interface IntegrationAppIconProps {
  id: string;
  name: string;
  logo?: string;
  color?: string;
  size?: number;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export const IntegrationAppIcon: React.FC<IntegrationAppIconProps> = ({
  id,
  name,
  logo,
  color = '#2563eb',
  size = 22,
}) => {
  const { colors, isDark } = useTheme();
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const normalizedId = id.replace(/^composio_/, '');
  const boxSize = size + 6;
  const radius = Math.max(6, Math.round(size * 0.3));
  const badgeBg = isDark ? colors.surfaceContainerHigh : colors.bg;

  if (id === 'composio_github' || id === 'github') {
    return (
      <View style={[styles.badge, { width: size + 6, height: size + 6, borderRadius: Math.max(6, Math.round(size * 0.3)) }]}>
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
            fill="#181717"
          />
        </Svg>
      </View>
    );
  }

  if (id === 'composio_outlook' || id === 'outlook' || id === 'microsoft') {
    return (
      <View style={[styles.badge, { width: size + 6, height: size + 6, borderRadius: Math.max(6, Math.round(size * 0.3)) }]}>
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="8" y="4" width="14" height="16" rx="2" fill="#0364B8" />
          <Path d="M8 9l7 4.5L22 9v9a2 2 0 01-2 2H10a2 2 0 01-2-2V9z" fill="#28A8EA" />
          <Path d="M22 9l-7 4.5L8 9V6a2 2 0 012-2h10a2 2 0 012 2v3z" fill="#0078D4" />
          <Rect x="2" y="6.5" width="11" height="11" rx="2" fill="#0A4E8A" />
          <Path
            d="M7.5 9.2c-1.55 0-2.65 1.15-2.65 2.8s1.1 2.8 2.65 2.8 2.65-1.15 2.65-2.8-1.1-2.8-2.65-2.8zm0 4.35c-.75 0-1.25-.62-1.25-1.55s.5-1.55 1.25-1.55 1.25.62 1.25 1.55-.5 1.55-1.25 1.55z"
            fill="#FFFFFF"
          />
        </Svg>
      </View>
    );
  }

  // Prefer local vector BrandLogo for core apps (instant, never renders blank white box).
  if (CORE_BRAND_IDS.has(id) || CORE_BRAND_IDS.has(normalizedId)) {
    return <BrandLogo group="app" id={CORE_BRAND_IDS.has(id) ? id : normalizedId} size={size} color={color} />;
  }

  const fallback = (
    <View style={[styles.mono, { width: boxSize, height: boxSize, borderRadius: radius, backgroundColor: `${color}22` }]}>
      <Text style={[styles.monoText, { color, fontSize: Math.max(9, Math.round(size * 0.42)) }]}>
        {getInitials(name)}
      </Text>
    </View>
  );

  if (logo && !failed) {
    const isRaster = RASTER_EXT_RE.test(logo);
    return (
      <View style={[styles.badge, { width: boxSize, height: boxSize, borderRadius: radius, backgroundColor: loaded ? badgeBg : 'transparent' }]}>
        {!loaded ? <View style={StyleSheet.absoluteFill}>{fallback}</View> : null}
        {isRaster ? (
          <Image
            source={{ uri: logo }}
            style={{ width: size, height: size, borderRadius: 4, opacity: loaded ? 1 : 0 }}
            resizeMode="contain"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
          />
        ) : (
          <View style={{ opacity: loaded ? 1 : 0 }}>
            <SvgUri uri={logo} width={size} height={size} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
          </View>
        )}
      </View>
    );
  }

  return fallback;
};

const styles = StyleSheet.create({
  badge: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  mono: { alignItems: 'center', justifyContent: 'center' },
  monoText: { fontWeight: '700', letterSpacing: -0.2 },
});
