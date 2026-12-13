import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';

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
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Ir para o final da conversa"
      style={[
        styles.btn,
        {
          bottom: bottomOffset,
          backgroundColor: colors.surf,
          borderColor: colors.hairline || colors.line,
        },
      ]}
    >
      <ProtoUiIcon name="arrow-downward" size={18} color={colors.ink} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  btn: {
    position: 'absolute',
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
});
