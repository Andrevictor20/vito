import React from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { BOTTOM_NAV_CLEARANCE } from '../../theme/tokens';

export interface VitoScreenShellProps {
  children: React.ReactNode;
  header?: React.ReactNode;
  scrollable?: boolean;
  includeBottomClearance?: boolean;
  horizontalPadding?: number;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  scrollViewProps?: Omit<ScrollViewProps, 'contentContainerStyle' | 'style'>;
}

/**
 * VitoScreenShell — Casca padrão DS v6 com safe areas, fundo tonal e clearance do dock flutuante.
 */
export const VitoScreenShell: React.FC<VitoScreenShellProps> = ({
  children,
  header,
  scrollable = true,
  includeBottomClearance = true,
  horizontalPadding = 20,
  contentContainerStyle,
  style,
  scrollViewProps,
}) => {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const bottomPad = includeBottomClearance
    ? Math.max(insets.bottom, 16) + BOTTOM_NAV_CLEARANCE
    : Math.max(insets.bottom, 16);

  return (
    <View style={[styles.root, { backgroundColor: colors.bg, paddingTop: insets.top }, style]}>
      {header}
      {scrollable ? (
        <ScrollView
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            {
              paddingHorizontal: horizontalPadding,
              paddingBottom: bottomPad,
            },
            contentContainerStyle,
          ]}
          {...scrollViewProps}
        >
          {children}
        </ScrollView>
      ) : (
        <View
          style={[
            styles.flex,
            { paddingHorizontal: horizontalPadding, paddingBottom: bottomPad },
            contentContainerStyle,
          ]}
        >
          {children}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
});
