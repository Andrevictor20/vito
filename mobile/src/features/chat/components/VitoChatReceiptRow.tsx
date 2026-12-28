import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { tokens } from '../../../theme/tokens';

export interface VitoChatReceiptRowProps {
  summaryLabel: string;
  expanded: boolean;
  onPress: () => void;
}

/**
 * VitoChatReceiptRow — Recibo editorial de 1 linha (`✓ <etapas resumidas>`)
 * exibido quando o raciocínio do Vito está concluído e recolhido.
 */
export const VitoChatReceiptRow: React.FC<VitoChatReceiptRowProps> = ({
  summaryLabel,
  expanded,
  onPress,
}) => {
  const { colors } = useTheme();

  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      hitSlop={tokens.hitSlop.sm}
      activeOpacity={0.65}
      accessibilityRole="button"
      accessibilityLabel={`Recibo: ${summaryLabel}`}
      testID="vito-chat-receipt-row"
    >
      <View style={styles.checkWrap}>
        <ProtoUiIcon name="check" size={13} color={colors.muted} />
      </View>
      <Text style={[styles.label, { color: colors.muted }]} numberOfLines={1}>
        {summaryLabel}
      </Text>
      <ProtoUiIcon
        name={expanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
        size={15}
        color={colors.muted}
      />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  row: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingRight: 8,
  },
  checkWrap: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    flexShrink: 1,
  },
});
