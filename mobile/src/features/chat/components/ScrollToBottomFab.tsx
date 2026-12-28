import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { hapticFeedback } from '../../../theme/motion';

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
  const { colors } = useTheme();
  if (!visible) return null;

  return (
    <View
      style={[
        styles.btn,
        { backgroundColor: colors.bg, borderColor: colors.line, bottom: bottomOffset },
      ]}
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
    </View>
  );
};

const styles = StyleSheet.create({
  btn: {
    position: 'absolute',
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    zIndex: 10,
  },
  hit: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
