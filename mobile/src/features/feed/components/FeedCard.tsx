import React, { useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v5Radii } from '../../../theme/tokens';
import { FeedItem, FeedSourceLink } from '../types/feed';
import { FeedMediaWidget } from './FeedMediaWidget';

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
  const rawSource = String(item.provenance?.source || item.provenance?.toolkit || '').trim();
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
  const icon = (() => {
    switch (item.icon_key) {
      case 'scissors_receipt':
        return { name: 'receipt', bg: colors.orangeBg, fg: colors.orange };
      case 'target_price':
        return { name: 'insights', bg: colors.greenBg, fg: colors.acc };
      case 'code_bracket':
        return { name: 'groups', bg: colors.blueBg, fg: colors.blue };
      case 'calendar_conflict':
        return { name: 'calendar-today', bg: colors.redBg, fg: colors.red };
      default:
        return { name: 'auto-awesome', bg: colors.surf, fg: colors.ink };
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
    <View style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}>
      <View style={styles.header}>
        <View style={[styles.iconBox, { backgroundColor: icon.bg }]}>
          <ProtoUiIcon name={icon.name} size={18} color={icon.fg} />
        </View>
        <View style={styles.titleWrap}>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
            {item.title}
          </Text>
        </View>
        {isUnread && <View style={[styles.unreadDot, { backgroundColor: colors.ink }]} />}
        <TouchableOpacity
          style={[styles.doneBtn, { backgroundColor: colors.surf }]}
          onPress={() => onDismiss(item.id)}
          accessibilityLabel="Marcar como feito"
          hitSlop={6}
        >
          <ProtoUiIcon name="check" size={14} color={colors.muted} />
        </TouchableOpacity>
      </View>

      <Text style={[styles.body, { color: colors.muted }]}>{item.body_markdown}</Text>

      <FeedMediaWidget media={item.media} />

      {item.source_links.length > 0 && (
        <View style={styles.linksRow}>
          {item.source_links.slice(0, 2).map((lnk, idx) => (
            <TouchableOpacity
              key={`${lnk.label}-${idx}`}
              style={[styles.linkPill, { backgroundColor: colors.surf, borderColor: colors.line }]}
              onPress={() => handleOpenLink(lnk)}
              accessibilityRole="link"
            >
              <Text style={[styles.sourceLink, { color: colors.blue }]}>{lnk.label}</Text>
              <ProtoUiIcon name="arrow-outward" size={12} color={colors.blue} />
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
          onPress={() => onPrimaryAction(item)}
          accessibilityRole="button"
        >
          <Text style={[styles.primaryBtnText, { color: colors.bg }]}>{primaryLabel}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.secondaryBtn, { backgroundColor: colors.surf }]}
          onPress={() => onDiscuss(item)}
          accessibilityRole="button"
        >
          <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Discutir</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.iconAction, { backgroundColor: isLiked ? colors.greenBg : colors.surf }]}
          onPress={() => onLike(item.id)}
          accessibilityLabel="Curtir"
        >
          <ProtoUiIcon
            name="thumb-up"
            size={15}
            color={isLiked ? colors.acc : colors.muted}
          />
        </TouchableOpacity>

        <View style={styles.spacer} />

        <TouchableOpacity onPress={() => setShowMenu((v) => !v)} hitSlop={6}>
          <Text style={[styles.lessText, { color: colors.muted }]}>Menos disso</Text>
        </TouchableOpacity>
      </View>

      {showMenu && (
        <View style={styles.snoozeBar}>
          <TouchableOpacity
            style={[styles.snoozePill, { backgroundColor: colors.surf }]}
            onPress={() => {
              setShowMenu(false);
              onLessFrequent(item.id);
            }}
          >
            <Text style={[styles.snoozeText, { color: colors.ink }]}>Com menos frequência</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.snoozePill, { backgroundColor: colors.surf }]}
            onPress={() => {
              setShowMenu(false);
              onSnooze(item.id, '24h');
            }}
          >
            <Text style={[styles.snoozeText, { color: colors.ink }]}>Pausar 24h</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.snoozePill, { backgroundColor: colors.surf }]}
            onPress={() => {
              setShowMenu(false);
              onSnooze(item.id, 'until_monday');
            }}
          >
            <Text style={[styles.snoozeText, { color: colors.ink }]}>Até segunda</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.snoozePill, { backgroundColor: colors.redBg }]}
            onPress={() => {
              setShowMenu(false);
              onMute(item.id);
            }}
          >
            <Text style={[styles.muteText, { color: colors.red }]}>Silenciar tópico</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.metaRow}>
        <Text style={[styles.metaTime, { color: colors.muted }]}>{formatRelativeTime(item.created_at)}</Text>
        <TouchableOpacity onPress={() => setShowProv((v) => !v)} accessibilityLabel="Por que apareceu" hitSlop={8}>
          <ProtoUiIcon name="info-outline" size={16} color={colors.muted} />
        </TouchableOpacity>
      </View>

      {showProv && (
        <View style={[styles.provBox, { backgroundColor: colors.surf }]}>
          <Text style={[styles.provText, { color: colors.muted }]}>
            {formatHumanProvenance(item)}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: v5Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginBottom: 12,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 8 },
  iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  titleWrap: { flex: 1, justifyContent: 'center', minHeight: 38 },
  title: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  unreadDot: { width: 6, height: 6, borderRadius: 999, marginTop: 8 },
  doneBtn: { width: 28, height: 28, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  body: { fontFamily: tokens.typography.family.regular, fontSize: 14, lineHeight: 20, marginBottom: 12 },
  linksRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  linkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sourceLink: { fontFamily: tokens.typography.family.medium, fontSize: 12 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primaryBtn: { borderRadius: 999, paddingHorizontal: 15, paddingVertical: 8 },
  primaryBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
  secondaryBtn: { borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 },
  secondaryBtnText: { fontFamily: tokens.typography.family.medium, fontSize: 13 },
  iconAction: { width: 34, height: 34, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  spacer: { flex: 1 },
  lessText: { fontFamily: tokens.typography.family.medium, fontSize: 12 },
  snoozeBar: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  snoozePill: { borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  snoozeText: { fontFamily: tokens.typography.family.medium, fontSize: 12 },
  muteText: { fontFamily: tokens.typography.family.semibold, fontSize: 12 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  metaTime: { fontFamily: tokens.typography.family.regular, fontSize: 12 },
  provBox: { marginTop: 8, padding: 10, borderRadius: 12 },
  provText: { fontFamily: tokens.typography.family.regular, fontSize: 12, lineHeight: 17 },
});
