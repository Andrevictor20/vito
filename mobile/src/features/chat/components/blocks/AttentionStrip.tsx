import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { BlockRenderer, type UIBlockRecord } from './BlockRenderer';

export interface AttentionStripProps {
  pulseText?: string;
  cards?: UIBlockRecord[];
  updatedAgoLabel?: string;
  onBlockAction?: (blockId: string, action: 'approve' | 'dismiss' | 'select', optionId?: string) => void;
}

export const AttentionStrip: React.FC<AttentionStripProps> = ({
  pulseText = '3 rotinas ativas · tudo em dia',
  cards = [],
  updatedAgoLabel,
  onBlockAction,
}) => {
  const { colors } = useTheme();
  const visibleCards = cards.filter((c) => c.status === 'pending').slice(0, 3);

  if (visibleCards.length === 0) {
    return (
      <View style={styles.pulseWrap} testID="home-attention-pulse">
        <View
          style={[
            styles.pulsePill,
            {
              backgroundColor: colors.surf,
              borderColor: colors.line,
            },
          ]}
        >
          <View style={[styles.pulseDot, { backgroundColor: colors.accents.emerald }]} />
          <Text style={[styles.pulseText, { color: colors.muted }]} numberOfLines={1}>
            {pulseText}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container} testID="home-attention-strip">
      <View style={styles.headerRow}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>ATENÇÃO AGORA</Text>
        {updatedAgoLabel ? (
          <Text style={[styles.updatedText, { color: colors.muted }]}>{updatedAgoLabel}</Text>
        ) : null}
      </View>
      <View style={styles.cardsStack}>
        {visibleCards.map((block) => (
          <BlockRenderer
            key={block.id}
            block={block}
            onAction={(id, action, opt) => onBlockAction?.(id, action, opt)}
          />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  pulseWrap: {
    width: '100%',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  pulsePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  pulseText: {
    fontFamily: 'Inter_500Medium', fontSize: 12,
    fontWeight: '500',
  },
  container: {
    width: '100%',
    paddingHorizontal: 8,
    marginTop: 14,
    marginBottom: 6,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  sectionTitle: {
    fontFamily: 'Inter_600SemiBold', fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  updatedText: {
    fontFamily: 'Inter_400Regular', fontSize: 11,
    fontWeight: '400',
  },
  cardsStack: {
    gap: 8,
  },
});
