import React from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { VitoMorphLoading, VitoWavyBar } from '../../../components/ui/VitoMorphLoading';
import { useTheme } from '../../../context/ThemeContext';

/**
 * Indicador de pensamento do Vito no Chat DS v6:
 * `VitoMorphLoading` compacto + `VitoWavyBar` sutil + rótulo "Pensando...".
 */
export const ChatThinkingIndicator: React.FC = () => {
  const { colors } = useTheme();
  const dotColor = colors.primary || colors.ink;

  return (
    <View
      style={styles.container}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Vito está pensando"
      testID="chat-thinking-indicator"
    >
      <VitoMorphLoading size={18} color={dotColor} />
      <VitoWavyBar width={44} height={12} color={dotColor} />
      <Text
        style={[
          styles.phraseText,
          { color: colors.onSurfaceVariant || colors.muted },
        ]}
      >
        Pensando...
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: 'transparent',
    paddingVertical: 10,
    paddingHorizontal: 2,
    marginTop: 4,
    marginBottom: 8,
  },
  phraseText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
    fontWeight: '500',
    letterSpacing: 0.15,
  },
});
