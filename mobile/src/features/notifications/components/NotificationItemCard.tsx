import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import { RoutineIconBadge } from '../../routines/components/RoutineIconBadge';
import type {
  InboxNotification,
  InboxNotificationAction,
} from '../services/notificationsApi';

interface NotificationItemCardProps {
  item: InboxNotification;
  busy?: boolean;
  onAction: (item: InboxNotification, action: InboxNotificationAction) => void;
}

function getDomainIcon(domain: string): string {
  if (domain === 'tasks') return 'check-circle-outline';
  if (domain === 'booking' || domain === 'calendar') return 'calendar-today';
  if (domain === 'bots') return 'auto-awesome';
  return 'notifications-none';
}

export const NotificationItemCard: React.FC<NotificationItemCardProps> = React.memo(({
  item,
  busy = false,
  onAction,
}) => {
  const { colors } = useTheme();
  const isBot = Boolean(item.bot_id || item.source_domain === 'bots');

  return (
    <View style={[styles.row, { borderBottomColor: colors.hairline }]}>
      {item.is_unread && (
        <View
          style={[styles.unreadDot, { backgroundColor: colors.ink }]}
          accessibilityLabel="Não lida"
        />
      )}

      <View style={styles.topRow}>
        {isBot ? (
          <RoutineIconBadge size={30} color={item.bot_color || 'orange'} icon="auto-awesome" />
        ) : (
          <View style={styles.iconLoose}>
            <ProtoUiIcon
              name={getDomainIcon(item.source_domain)}
              size={20}
              color={colors.muted}
            />
          </View>
        )}

        <View style={styles.bodyCol}>
          <Text
            style={[
              styles.title,
              { color: colors.ink, fontFamily: tokens.typography.family.semibold },
            ]}
            numberOfLines={2}
          >
            {item.title}
          </Text>
          <Text
            style={[
              styles.desc,
              { color: colors.muted, fontFamily: tokens.typography.family.regular },
            ]}
            numberOfLines={3}
          >
            {item.body}
          </Text>
          <Text
            style={[
              styles.time,
              { color: colors.muted, fontFamily: tokens.typography.family.regular },
            ]}
          >
            {item.time_label}
          </Text>
        </View>
      </View>

      {item.actions && item.actions.length > 0 && (
        <View style={styles.actionsRow}>
          {item.actions.map((act) => (
            <TouchableOpacity
              key={`${item.id}-${act.action}`}
              style={[
                styles.actBtn,
                {
                  backgroundColor: act.primary ? colors.ink : 'transparent',
                  borderColor: act.primary ? colors.ink : colors.hairline,
                },
              ]}
              onPress={() => {
                hapticFeedback.selection();
                onAction(item, act);
              }}
              disabled={busy}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel={act.label}
            >
              <Text
                style={[
                  styles.actBtnText,
                  {
                    color: act.primary ? colors.bg : colors.ink,
                    fontFamily: tokens.typography.family.semibold,
                  },
                ]}
              >
                {act.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    backgroundColor: 'transparent',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 0,
    paddingVertical: 14,
    position: 'relative',
  },
  unreadDot: {
    position: 'absolute',
    top: 18,
    right: 0,
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconLoose: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyCol: {
    flex: 1,
    paddingRight: 14,
  },
  title: {
    fontFamily: 'Inter_600SemiBold', fontSize: 14.5,
    fontWeight: '600',
    lineHeight: 19,
  },
  desc: {
    fontFamily: 'Inter_400Regular', fontSize: 13,
    lineHeight: 18,
    marginTop: 3,
  },
  time: {
    fontFamily: 'Inter_400Regular', fontSize: 11.5,
    marginTop: 5,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingLeft: 38,
  },
  actBtn: {
    height: 36,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actBtnText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 12.5,
    fontWeight: '600',
  },
});
