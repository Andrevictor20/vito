import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { MascotVectorRig } from '../mascot/MascotVectorRig';
import type { MascotAnimationState } from '../mascot/mascotPalettes';

export interface VitoEmptyStateProps {
  title: string;
  subtitle?: string;
  mascotState?: MascotAnimationState;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * VitoEmptyState — Estado vazio honesto DS v6 com mascote canônico reativo e 1 próxima ação.
 */
export const VitoEmptyState: React.FC<VitoEmptyStateProps> = ({
  title,
  subtitle,
  mascotState = 'idle',
  actionLabel,
  onAction,
  style,
}) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.wrap, style]}>
      <MascotVectorRig state={mascotState} size={84} />
      <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, { color: colors.muted }]}>{subtitle}</Text> : null}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.btn,
            { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[styles.btnText, { color: colors.onPrimary }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    paddingHorizontal: 24,
    gap: 10,
  },
  title: {
    fontFamily: 'Inter_500Medium', fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: 'Inter_400Regular', fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    maxWidth: 280,
  },
  btn: {
    marginTop: 6,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 14,
    fontWeight: '600',
  },
});
