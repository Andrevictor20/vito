import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { tokens } from '../../../theme/tokens';

export interface ChatQueueBannerProps {
  count: number;
  previewText?: string;
  onClear?: () => void;
}

/**
 * ChatQueueBanner — Faixa compacta `Na fila` exibida acima do composer
 * quando há mensagens aguardando a resposta atual do Vito.
 */
export const ChatQueueBanner: React.FC<ChatQueueBannerProps> = ({
  count,
  previewText,
  onClear,
}) => {
  const { colors } = useTheme();
  if (count <= 0) return null;

  const label =
    count === 1 ? '1 mensagem na fila' : `${count} mensagens na fila`;

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.line },
      ]}
      testID="chat-queue-banner"
    >
      <ProtoUiIcon name="schedule" size={14} color={colors.muted} />
      <Text style={[styles.label, { color: colors.ink }]} numberOfLines={1}>
        {label}
        {previewText ? ` · ${previewText}` : ''}
      </Text>
      {onClear ? (
        <TouchableOpacity
          onPress={onClear}
          hitSlop={tokens.hitSlop.sm}
          accessibilityRole="button"
          accessibilityLabel="Limpar fila de mensagens"
        >
          <ProtoUiIcon name="close" size={14} color={colors.muted} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  label: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
  },
});
