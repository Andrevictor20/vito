import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SvgUri } from 'react-native-svg';
import { BrandLogo } from '../../../icons/IconRegistry';

const CORE_BRAND_IDS = new Set(['gcal', 'gmail', 'wa', 'gdrive', 'telegram']);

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
  const [failed, setFailed] = useState(false);

  if (logo && !failed) {
    return (
      <View style={[styles.wrap, { width: size, height: size }]}>
        <SvgUri uri={logo} width={size} height={size} onError={() => setFailed(true)} />
      </View>
    );
  }

  if (CORE_BRAND_IDS.has(id)) {
    return <BrandLogo group="app" id={id} size={size} color={color} />;
  }

  return (
    <View
      style={[
        styles.mono,
        { width: size + 2, height: size + 2, borderRadius: Math.max(6, size / 3), backgroundColor: `${color}1A` },
      ]}
    >
      <Text style={[styles.monoText, { color, fontSize: Math.max(9, Math.round(size * 0.45)) }]}>
        {getInitials(name)}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  mono: { alignItems: 'center', justifyContent: 'center' },
  monoText: { fontWeight: '700', letterSpacing: -0.2 },
});
