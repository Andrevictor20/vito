import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { getFloatingSurfaceShadow } from '../../theme/surfaces';
import { v5Radii } from '../../theme/tokens';
import { VitoGlassSurface } from './VitoGlassSurface';

export interface GlassActionGroupProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  showDividers?: boolean;
  testID?: string;
}

/**
 * Cápsula Liquid Glass (Apple HIG) que agrupa 2–3 ações relacionadas
 * com divisor vertical hairline, reduzindo botões circulares soltos.
 */
export const GlassActionGroup: React.FC<GlassActionGroupProps> = ({
  children,
  style,
  showDividers = true,
  testID,
}) => {
  const { colors, isDark } = useTheme();
  const items = React.Children.toArray(children).filter(Boolean);

  if (items.length === 0) return null;

  return (
    <VitoGlassSurface
      variant="pill"
      borderRadius={v5Radii.pill}
      testID={testID}
      style={[styles.capsule, getFloatingSurfaceShadow(isDark), style]}
    >
      {items.map((child, idx) => (
        <React.Fragment key={idx}>
          {showDividers && idx > 0 ? (
            <View
              pointerEvents="none"
              style={[styles.divider, { backgroundColor: colors.glassStroke }]}
            />
          ) : null}
          {child}
        </React.Fragment>
      ))}
    </VitoGlassSurface>
  );
};

const styles = StyleSheet.create({
  capsule: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 3,
    paddingVertical: 3,
    gap: 2,
    height: 44,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 18,
  },
});
