import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

export interface VitoListRowProps {
  title: string;
  subtitle?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  onPress?: () => void;
  divider?: boolean;
  /** @deprecated Use `divider`. */
  showDivider?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * VitoListRow — Linha plana padrão DS v6 (alvo ≥ 64 dp, divisória hairline, zero borda em volta).
 */
export const VitoListRow: React.FC<VitoListRowProps> = ({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  divider,
  showDivider = true,
  accessibilityLabel,
  style,
}) => {
  const { colors } = useTheme();
  const showDividerLine = divider ?? showDivider;
  const content = (
    <View
      style={[
        styles.row,
        showDividerLine && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.hairline,
        },
        style,
      ]}
    >
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
    backgroundColor: 'transparent',
  },
  pressed: {
    opacity: 0.7,
  },
  leading: {
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: 'Inter_500Medium', fontSize: 15,
    fontWeight: '500',
  },
  subtitle: {
    fontFamily: 'Inter_400Regular', fontSize: 13,
    lineHeight: 18,
  },
  trailing: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
});
