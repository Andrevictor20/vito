import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { getFloatingSurfaceShadow } from '../../../theme/surfaces';
import { hapticFeedback } from '../../../theme/motion';
import { VitoGlassSurface } from '../../../components/glass';

export interface ScrollToBottomFabProps {
  visible: boolean;
  bottomOffset: number;
  onPress: () => void;
}

export const ScrollToBottomFab: React.FC<ScrollToBottomFabProps> = ({
  visible,
  bottomOffset,
  onPress,
}) => {
  const { colors, isDark } = useTheme();
  if (!visible) return null;

  return (
    <VitoGlassSurface
      variant="chip"
      borderRadius={18}
      style={[styles.btn, getFloatingSurfaceShadow(isDark), { bottom: bottomOffset }]}
    >
      <TouchableOpacity
        onPress={() => {
          void hapticFeedback.light();
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel="Ir para o final da conversa"
        style={styles.hit}
      >
        <ProtoUiIcon name="arrow-downward" size={18} color={colors.ink} />
      </TouchableOpacity>
    </VitoGlassSurface>
  );
};

const styles = StyleSheet.create({
  btn: {
    position: 'absolute',
    right: 16,
    width: 36,
    height: 36,
    zIndex: 10,
  },
  hit: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
