import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { IntegrationAppIcon } from '../../profile/components/IntegrationAppIcon';
import { getCachedIntegrationsSnapshotSync } from '../../profile/services/integrationsSummaryStore';
import type { ParsedConnectorMention } from '../utils/chatConnectorMention';

interface UserConnectorMentionPillsProps {
  mentions: ParsedConnectorMention[];
  textColor: string;
  isDark: boolean;
}

function resolveMentionVisual(mention: ParsedConnectorMention) {
  const slugLower = mention.slug.toLowerCase();
  const nameLower = mention.name.toLowerCase();
  const cached = getCachedIntegrationsSnapshotSync()?.connectors || [];
  const match = cached.find(
    (c) => c.slug.toLowerCase() === slugLower || c.name.toLowerCase() === nameLower
  );
  if (match) {
    return {
      id: match.id,
      logo: match.logo,
      color: match.color || '#2563eb',
    };
  }
  if (slugLower === 'google_calendar' || slugLower === 'googlecalendar' || slugLower === 'gcal') {
    return { id: 'gcal', logo: undefined, color: '#0a7cff' };
  }
  if (slugLower === 'whatsapp' || slugLower === 'wa') {
    return { id: 'wa', logo: undefined, color: '#0aa55c' };
  }
  return {
    id: `composio_${slugLower}`,
    logo: `https://logos.composio.dev/api/${slugLower}`,
    color: '#2563eb',
  };
}

export const UserConnectorMentionPills: React.FC<UserConnectorMentionPillsProps> = ({
  mentions,
  textColor,
  isDark,
}) => {
  if (!mentions || mentions.length === 0) return null;

  const pillBg = isDark ? 'rgba(0, 0, 0, 0.14)' : 'rgba(255, 255, 255, 0.16)';

  return (
    <View style={styles.row}>
      {mentions.map((m) => {
        const visual = resolveMentionVisual(m);
        return (
          <View key={`${m.slug}-${m.name}`} style={[styles.pill, { backgroundColor: pillBg }]}>
            <IntegrationAppIcon
              id={visual.id}
              name={m.name}
              logo={visual.logo}
              color={visual.color}
              size={14}
            />
            <Text style={[styles.label, { color: textColor }]} numberOfLines={1}>
              @{m.name}
            </Text>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  label: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
  },
});
