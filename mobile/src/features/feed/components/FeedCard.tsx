import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../icons/ProtoUiIcons';
import { tokens } from '../../../theme/tokens';
import { FeedItem } from '../types/feed';
import { FeedMediaWidget } from './FeedMediaWidget';
import { formatRelativeTime } from './VitoDecisionCard';

export interface FeedCardProps {
  item: FeedItem;
  showDivider?: boolean;
  compactDecision?: boolean;
  onPrimaryAction: (item: FeedItem) => void;
  onDiscuss: (item: FeedItem) => void;
  onDismiss: (id: string) => void;
  onLike?: (id: string) => void;
  onLessFrequent: (id: string) => void;
  onMute: (id: string) => void;
  onSnooze: (id: string, duration: '24h' | 'until_monday') => void;
}

export function FeedCard({
  item,
  showDivider = false,
  compactDecision = false,
  onPrimaryAction,
  onDiscuss,
  onDismiss,
  onLessFrequent,
  onMute,
  onSnooze,
}: FeedCardProps) {
  const { colors } = useTheme();
  const [showMenu, setShowMenu] = useState(false);

  const icon: { name: ProtoUiIconName; color: string; bg: string } = (() => {
    if (compactDecision && item.provenance?._entityKind === 'space') {
      return { name: 'how-to-vote', color: colors.purple, bg: colors.purpleBg };
    }
    switch (item.icon_key) {
      case 'card_due':
        return { name: 'credit-card', color: colors.fin, bg: colors.finBg };
      case 'email_reply':
        return { name: 'mail', color: colors.blue, bg: colors.blueBg };
      case 'scissors_receipt':
        return { name: 'account-balance-wallet', color: colors.acc, bg: colors.greenBg };
      case 'target_price':
        return { name: 'insights', color: colors.orange, bg: colors.orangeBg };
      case 'code_bracket':
        return { name: 'groups', color: colors.purple, bg: colors.purpleBg };
      case 'calendar_conflict':
        return { name: 'calendar-today', color: colors.blue, bg: colors.blueBg };
      default:
        return { name: 'auto-awesome', color: colors.blue, bg: colors.blueBg };
    }
  })();

  const isUnread = !item.read_at;
  const bodyPreview = (item.body_markdown || '').replace(/\s+/g, ' ').trim();

  return (
    <View style={[showDivider && styles.rowDivider, showDivider && { borderTopColor: colors.hairline }]}>
      <TouchableOpacity
        style={styles.row}
        activeOpacity={0.72}
        onPress={() => onPrimaryAction(item)}
        onLongPress={() => setShowMenu((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={item.title}
      >
        <View style={[styles.iconTile, { backgroundColor: icon.bg }]}>
          <ProtoUiIcon name={icon.name} size={20} color={icon.color} />
        </View>
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
            {item.title}
          </Text>
          {bodyPreview ? (
            <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={2}>
              {bodyPreview}
            </Text>
          ) : null}
          {item.media ? (
            <View style={styles.mediaWrap}>
              <FeedMediaWidget media={item.media} />
            </View>
          ) : null}
        </View>
        <View style={styles.meta}>
          <View style={styles.timeRow}>
            {isUnread && <View style={[styles.unreadDot, { backgroundColor: colors.blue }]} />}
            <Text style={[styles.timeText, { color: colors.muted }]}>
              {formatRelativeTime(item.created_at)}
            </Text>
          </View>
        </View>
        <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
      </TouchableOpacity>

      {showMenu && (
        <View style={[styles.snoozeBar, { borderTopColor: colors.hairline }]}>
          <TouchableOpacity
            style={styles.snoozeAction}
            onPress={() => {
              setShowMenu(false);
              onDiscuss(item);
            }}
          >
            <Text style={[styles.snoozeText, { color: colors.ink }]}>Conversar</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.snoozeAction}
            onPress={() => {
              setShowMenu(false);
              onLessFrequent(item.id);
            }}
          >
            <Text style={[styles.snoozeText, { color: colors.muted }]}>Menos disso</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.snoozeAction}
            onPress={() => {
              setShowMenu(false);
              onSnooze(item.id, '24h');
            }}
          >
            <Text style={[styles.snoozeText, { color: colors.muted }]}>Pausar 24h</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.snoozeAction}
            onPress={() => {
              setShowMenu(false);
              onMute(item.id);
            }}
          >
            <Text style={[styles.muteText, { color: colors.red }]}>Silenciar</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.snoozeAction}
            onPress={() => {
              setShowMenu(false);
              onDismiss(item.id);
            }}
          >
            <Text style={[styles.snoozeText, { color: colors.muted }]}>Dispensar</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 15.5,
    lineHeight: 20,
    letterSpacing: -0.15,
  },
  subtitle: {
    fontFamily: tokens.typography.family.regular,
    fontSize: 13.5,
    lineHeight: 18,
  },
  mediaWrap: {
    marginTop: 8,
  },
  meta: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  unreadDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  timeText: {
    fontFamily: tokens.typography.family.regular,
    fontSize: 12,
  },
  snoozeBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 10,
    paddingVertical: 8,
    paddingLeft: 52,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  snoozeAction: {
    paddingVertical: 4,
  },
  snoozeText: {
    fontFamily: tokens.typography.family.medium,
    fontSize: 12.5,
  },
  muteText: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 12.5,
  },
});
