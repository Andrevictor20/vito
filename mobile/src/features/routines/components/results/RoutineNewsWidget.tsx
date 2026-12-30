import React from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { PressableScale } from '../../../../theme/vitoMotion';
import type { BotNewsItem } from '../../types/routines';

export interface RoutineNewsWidgetProps {
  items: BotNewsItem[];
  fallbackSummary?: string;
}

export const RoutineNewsWidget: React.FC<RoutineNewsWidgetProps> = ({
  items,
  fallbackSummary,
}) => {
  const { colors } = useTheme();

  if (items.length === 0) {
    return (
      <Text style={[styles.fallback, { color: colors.ink }]}>
        {fallbackSummary || 'Nenhuma manchete capturada na última execução.'}
      </Text>
    );
  }

  return (
    <View style={styles.list}>
      {items.map((item, idx) => (
        <PressableScale
          key={`${item.title}-${idx}`}
          disabled={!item.url}
          onPress={() => {
            if (item.url) void Linking.openURL(item.url);
          }}
          style={[
            styles.row,
            idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
          ]}
        >
          <View style={styles.rowHeader}>
            {(item.source || item.tag) && (
              <View style={[styles.tagPill, { backgroundColor: colors.blueBg }]}>
                <Text style={[styles.tagText, { color: colors.blue }]} numberOfLines={1}>
                  {item.tag || item.source}
                </Text>
              </View>
            )}
            {!!item.published_at && (
              <Text style={[styles.timeText, { color: colors.muted }]}>{item.published_at}</Text>
            )}
            {!!item.url && (
              <View style={styles.linkIcon}>
                <ProtoUiIcon name="open-in-new" size={13} color={colors.muted} />
              </View>
            )}
          </View>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
            {item.title}
          </Text>
          {!!item.summary && (
            <Text style={[styles.summary, { color: colors.muted }]} numberOfLines={3}>
              {item.summary}
            </Text>
          )}
        </PressableScale>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  list: { gap: 2 },
  row: { paddingVertical: 10, gap: 5 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tagPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  tagText: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700' },
  timeText: { fontFamily: 'Inter_400Regular', fontSize: 11.5 },
  linkIcon: { marginLeft: 'auto' },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 14.5, fontWeight: '600', lineHeight: 20 },
  summary: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  fallback: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20 },
});
