import React, { useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { VitoSplitButton } from '../../../components/ui';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../icons/ProtoUiIcons';
import { tokens } from '../../../theme/tokens';
import { FeedItem, FeedSourceLink } from '../types/feed';
import { FeedMediaWidget } from './FeedMediaWidget';
import { sanitizeFeedSource } from './VitoDecisionCard';

export interface FeedCardProps {
  item: FeedItem;
  onPrimaryAction: (item: FeedItem) => void;
  onDiscuss: (item: FeedItem) => void;
  onDismiss: (id: string) => void;
  onLike: (id: string) => void;
  onLessFrequent: (id: string) => void;
  onMute: (id: string) => void;
  onSnooze: (id: string, duration: '24h' | 'until_monday') => void;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.max(1, Math.floor(diffMs / 60000));
  if (min < 60) return `há ${min}m`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `há ${hrs}h`;
  return `há ${Math.floor(hrs / 24)}d`;
}

function formatHumanProvenance(item: FeedItem): string {
  const rawSource = sanitizeFeedSource(item.provenance?.source || item.provenance?.toolkit);
  const kindLabel: Record<string, string> = {
    cross_app_action: 'sinal entre seus aplicativos',
    radar_interest: 'radar dos seus interesses',
    loop_hygiene: 'pendência aberta na sua agenda ou mensagens',
    collaboration_network: 'atividade em colaborações',
    proactive_idea: 'sugestão de rotina do Vito',
  };
  const base = kindLabel[item.kind] || 'curadoria do Vito';
  if (rawSource) {
    return `Por que apareceu: detectado em ${rawSource} (${base}).`;
  }
  return `Por que apareceu: ${base}.`;
}

export function FeedCard({
  item,
  onPrimaryAction,
  onDiscuss,
  onDismiss,
  onLike,
  onLessFrequent,
  onMute,
  onSnooze,
}: FeedCardProps) {
  const { colors } = useTheme();
  const [showMenu, setShowMenu] = useState(false);
  const [showProv, setShowProv] = useState(false);
  const icon: { name: ProtoUiIconName; color: string } = (() => {
    switch (item.icon_key) {
      case 'scissors_receipt':
        return { name: 'receipt', color: colors.orange };
      case 'target_price':
        return { name: 'insights', color: colors.acc };
      case 'code_bracket':
        return { name: 'groups', color: colors.blue };
      case 'calendar_conflict':
        return { name: 'calendar-today', color: colors.red };
      default:
        return { name: 'auto-awesome', color: colors.ink };
    }
  })();
  const primaryLabel =
    item.action_label || (item.kind === 'proactive_idea' ? 'Criar rotina' : 'Revisar');
  const isUnread = !item.read_at;
  const isLiked = item.feedback_state === 'liked';

  const handleOpenLink = (lnk: FeedSourceLink) => {
    const candidate = lnk.url || lnk.ref || '';
    if (/^https?:\/\//i.test(candidate)) {
      void Linking.openURL(candidate).catch(() => {});
      return;
    }
    onDiscuss(item);
  };

  return (
    <View style={styles.timelineRow}>
      <View style={styles.timelineCol}>
        {isUnread ? (
          <View
            style={[
              styles.timelineDot,
              { borderColor: colors.ink, backgroundColor: colors.ink },
            ]}
          />
        ) : (
          <View style={styles.timelineDotSpacer} />
        )}
        <View style={[styles.timelineLine, { backgroundColor: colors.line }]} />
      </View>

      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surfaceContainerLow,
            borderColor: colors.hairline,
          },
        ]}
      >
        <View style={styles.header}>
          <View
            style={[
              styles.iconTile,
              {
                backgroundColor: colors.bg,
                borderColor: colors.hairline,
              },
            ]}
          >
            <ProtoUiIcon name={icon.name} size={20} color={icon.color} />
          </View>
          <View style={styles.titleWrap}>
            <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
              {(() => {
                const src = sanitizeFeedSource(item.provenance?.source || item.provenance?.toolkit);
                return src ? `${src} · ${formatRelativeTime(item.created_at)}` : formatRelativeTime(item.created_at);
              })()}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={() => setShowProv((v) => !v)}
              accessibilityLabel="Por que apareceu"
              hitSlop={8}
            >
              <ProtoUiIcon name="info-outline" size={16} color={colors.muted} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.doneBtn}
              onPress={() => onDismiss(item.id)}
              accessibilityLabel="Dispensar"
              hitSlop={8}
            >
              <ProtoUiIcon name="check" size={16} color={colors.muted} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

        <Text style={[styles.body, { color: colors.ink }]}>{item.body_markdown}</Text>

        <FeedMediaWidget media={item.media} />

        {item.source_links.length > 0 && (
          <View style={styles.linksRow}>
            {item.source_links.slice(0, 2).map((lnk, idx) => (
              <TouchableOpacity
                key={`${lnk.label}-${idx}`}
                style={styles.linkRow}
                onPress={() => handleOpenLink(lnk)}
                accessibilityRole="link"
                hitSlop={6}
              >
                <Text style={[styles.sourceLink, { color: colors.muted }]}>{lnk.label}</Text>
                <ProtoUiIcon name="arrow-outward" size={12} color={colors.muted} />
              </TouchableOpacity>
            ))}
          </View>
        )}

        {showProv && (
          <Text style={[styles.provText, { color: colors.muted }]}>
            {formatHumanProvenance(item)}
          </Text>
        )}

        <View style={styles.actionsRow}>
          <View style={styles.leftActions}>
            <TouchableOpacity
              style={styles.textAction}
              onPress={() => onDiscuss(item)}
              accessibilityRole="button"
              hitSlop={6}
            >
              <Text style={[styles.textActionLabel, { color: colors.ink }]}>Discutir</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.iconAction}
              onPress={() => onLike(item.id)}
              accessibilityLabel="Curtir"
              hitSlop={8}
            >
              <ProtoUiIcon
                name="thumb-up"
                size={16}
                color={isLiked ? colors.acc : colors.muted}
              />
            </TouchableOpacity>
          </View>

          <VitoSplitButton
            label={primaryLabel}
            onPress={() => onPrimaryAction(item)}
            onPressMenu={() => setShowMenu((v) => !v)}
            variant="primary"
            style={styles.splitBtn}
          />
        </View>

        {showMenu && (
          <View style={[styles.snoozeBar, { borderTopColor: colors.hairline }]}>
            <TouchableOpacity
              style={styles.snoozeAction}
              onPress={() => {
                setShowMenu(false);
                onLessFrequent(item.id);
              }}
              hitSlop={4}
            >
              <Text style={[styles.snoozeText, { color: colors.muted }]}>Com menos frequência</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.snoozeAction}
              onPress={() => {
                setShowMenu(false);
                onSnooze(item.id, '24h');
              }}
              hitSlop={4}
            >
              <Text style={[styles.snoozeText, { color: colors.muted }]}>Pausar 24h</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.snoozeAction}
              onPress={() => {
                setShowMenu(false);
                onSnooze(item.id, 'until_monday');
              }}
              hitSlop={4}
            >
              <Text style={[styles.snoozeText, { color: colors.muted }]}>Até segunda</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.snoozeAction}
              onPress={() => {
                setShowMenu(false);
                onMute(item.id);
              }}
              hitSlop={4}
            >
              <Text style={[styles.muteText, { color: colors.red }]}>Silenciar tópico</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    paddingBottom: 14,
  },
  timelineCol: {
    width: 18,
    alignItems: 'center',
    paddingTop: 18,
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
  },
  timelineDotSpacer: {
    width: 10,
    height: 10,
  },
  timelineLine: {
    flex: 1,
    width: StyleSheet.hairlineWidth * 1.5,
    marginTop: 4,
  },
  card: {
    flex: 1,
    borderRadius: 20,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    justifyContent: 'center',
    gap: 2,
  },
  title: {
    fontFamily: tokens.typography.family.bold,
    fontSize: 15.5,
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  subtitle: {
    fontFamily: tokens.typography.family.regular,
    fontSize: 13,
    lineHeight: 17,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  doneBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 12,
  },
  body: {
    fontFamily: tokens.typography.family.regular,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  linksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginBottom: 10,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sourceLink: {
    fontFamily: tokens.typography.family.medium,
    fontSize: 13,
  },
  provText: {
    fontFamily: tokens.typography.family.regular,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 10,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 2,
  },
  leftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  textAction: {
    paddingVertical: 8,
    paddingRight: 8,
  },
  textActionLabel: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 13.5,
  },
  iconAction: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitBtn: {
    minHeight: 38,
  },
  snoozeBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 6,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  snoozeAction: {
    paddingHorizontal: 6,
    paddingVertical: 5,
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
