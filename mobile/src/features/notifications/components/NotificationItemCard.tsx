import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import { TactileCard } from '../../../theme/microInteractions';
import { RoutineIconBadge } from '../../routines/components/RoutineIconBadge';
import type {
  InboxNotification,
  InboxNotificationAction,
} from '../services/notificationsApi';

interface NotificationItemCardProps {
  item: InboxNotification;
  busy?: boolean;
  onAction: (item: InboxNotification, action: InboxNotificationAction) => void;
  onMarkRead?: (item: InboxNotification) => void;
  onDismiss?: (item: InboxNotification) => void;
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
  onMarkRead,
  onDismiss,
}) => {
  const { colors } = useTheme();
  const isBot = Boolean(item.bot_id || item.source_domain === 'bots');
  const accentColor =
    item.type === 'aprovar'
      ? colors.orange
      : item.type === 'alerta'
        ? colors.blue
        : colors.acc;

  return (
    <TactileCard
      scaleTo={0.985}
      haptic={item.is_unread ? 'selection' : 'none'}
      shadow="card"
      disabled={busy}
      onPress={() => {
        if (item.is_unread && onMarkRead) onMarkRead(item);
      }}
      style={styles.cardOuter}
      contentStyle={[
        styles.card,
        {
          backgroundColor: colors.surfaceElevated,
          opacity: item.is_unread ? 1 : 0.78,
        },
      ]}
      accessibilityLabel={item.is_unread ? `${item.title}. Toque para marcar como lida` : item.title}
    >
      <View style={styles.topRow}>
        {isBot ? (
          <RoutineIconBadge size={34} color={item.bot_color || 'orange'} icon="auto-awesome" />
        ) : (
          <View
            style={[
              styles.iconCircle,
              {
                backgroundColor: item.is_unread ? `${accentColor}1A` : colors.surf,
              },
            ]}
          >
            <ProtoUiIcon
              name={getDomainIcon(item.source_domain)}
              size={18}
              color={item.is_unread ? accentColor : colors.muted}
            />
          </View>
        )}

        <View style={styles.bodyCol}>
          <View style={styles.titleRow}>
            {item.is_unread && (
              <View
                style={[styles.unreadDot, { backgroundColor: accentColor }]}
                accessibilityLabel="Não lida"
              />
            )}
            <Text
              style={[
                styles.title,
                {
                  color: colors.ink,
                  fontFamily: item.is_unread
                    ? tokens.typography.family.semibold
                    : tokens.typography.family.medium,
                },
              ]}
              numberOfLines={2}
            >
              {item.title}
            </Text>
          </View>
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

        <View style={styles.quickActions}>
          {item.is_unread && onMarkRead && (
            <TouchableOpacity
              style={[styles.quickIconBtn, { backgroundColor: colors.surf }]}
              onPress={() => {
                hapticFeedback.selection();
                onMarkRead(item);
              }}
              disabled={busy}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Marcar como lida"
            >
              <ProtoUiIcon name="check" size={14} color={colors.ink} />
            </TouchableOpacity>
          )}
          {onDismiss && (
            <TouchableOpacity
              style={[styles.quickIconBtn, { backgroundColor: colors.surf }]}
              onPress={() => {
                hapticFeedback.light();
                onDismiss(item);
              }}
              disabled={busy}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Dispensar notificação"
            >
              <ProtoUiIcon name="close" size={14} color={colors.muted} />
            </TouchableOpacity>
          )}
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
                  backgroundColor: act.primary ? colors.ink : colors.surf,
                  borderColor: 'transparent',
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
    </TactileCard>
  );
});

const styles = StyleSheet.create({
  cardOuter: {
    marginBottom: 10,
  },
  card: {
    borderRadius: 20,
    padding: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyCol: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  quickActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 4,
  },
  quickIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14.5,
    lineHeight: 19,
  },
  desc: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
  time: {
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingLeft: 46,
  },
  actBtn: {
    height: 34,
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actBtnText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12.5,
  },
});
