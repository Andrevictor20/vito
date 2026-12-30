import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

export function resolveAvatarUrl(uri?: string | null, baseUrl?: string): string | null {
  const trimmed = (uri ?? '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) {
    const base = (baseUrl || '').replace(/\/+$/, '');
    return base ? `${base}${trimmed}` : trimmed;
  }
  return trimmed;
}

function getInitials(name?: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export interface UserAvatarProps {
  uri?: string | null;
  name?: string | null;
  size?: number;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({ uri, name, size = 40 }) => {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const resolved = resolveAvatarUrl(uri);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  const radius = size / 2;
  const fontSize = Math.max(11, Math.round(size * 0.36));

  if (resolved && !failed) {
    return (
      <Image
        source={{ uri: resolved }}
        onError={() => setFailed(true)}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: colors.surfaceContainerHigh,
        }}
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: colors.surfaceContainerHigh,
        },
      ]}
    >
      <Text style={[styles.initials, { color: colors.ink, fontSize }]}>
        {getInitials(name)}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontFamily: 'Inter_700Bold',
    fontWeight: '700',
  },
});
