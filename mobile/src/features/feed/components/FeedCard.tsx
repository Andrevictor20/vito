import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { VitoGlassSurface } from '../../../components/glass';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { v5Radii } from '../../../theme/tokens';
import { FeedItem } from '../types/feed';

export interface FeedCardProps {
  item: FeedItem;
  onPrimaryAction: (item: FeedItem) => void;
  onDiscuss: (item: FeedItem) => void;
  onLike: (id: string) => void;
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

export function FeedCard({
  item,
  onPrimaryAction,
  onDiscuss,
  onLike,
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
        return { name: 'target', bg: colors.greenBg, fg: colors.acc };
      case 'code_bracket':
        return { name: 'code', bg: colors.blueBg, fg: colors.blue };
      case 'calendar_conflict':
        return { name: 'calendar', bg: colors.redBg, fg: colors.red };
      default:
        return { name: 'auto-awesome', bg: colors.purpleBg, fg: colors.purple };
    }
  })();
  const primaryLabel =
    item.action_label || (item.kind === 'proactive_idea' ? 'Criar rotina' : 'Revisar');

  return (
    <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={[styles.card, { backgroundColor: colors.bg }]}>
      <View style={styles.header}>
        <View style={[styles.iconBox, { backgroundColor: icon.bg }]}>
          <ProtoUiIcon name={icon.name} size={18} color={icon.fg} />
        </View>
        <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
          {item.title}
        </Text>
      </View>

      <Text style={[styles.body, { color: colors.muted }]}>{item.body_markdown}</Text>

      {item.source_links.length > 0 && (
        <View style={styles.linksRow}>
          {item.source_links.slice(0, 2).map((lnk, idx) => (
            <View key={`${lnk.label}-${idx}`} style={[styles.linkPill, { backgroundColor: colors.blueBg }]}>
              <Text style={[styles.sourceLink, { color: colors.blue }]}>{lnk.label}</Text>
            </View>
          ))}
        </View>
      )}

      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: icon.fg }]}
          onPress={() => onPrimaryAction(item)}
          accessibilityRole="button"
        >
          <Text style={styles.primaryBtnText}>{primaryLabel}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.secondaryBtn, { backgroundColor: colors.surf }]}
          onPress={() => onDiscuss(item)}
          accessibilityRole="button"
        >
          <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Discutir</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.iconAction, { backgroundColor: item.feedback_state === 'liked' ? colors.greenBg : colors.surf }]}
          onPress={() => onLike(item.id)}
          accessibilityLabel="Curtir"
        >
          <ProtoUiIcon
            name={item.feedback_state === 'liked' ? 'check' : 'plus'}
            size={15}
            color={item.feedback_state === 'liked' ? colors.acc : colors.ink}
          />
        </TouchableOpacity>

        <View style={styles.spacer} />

        <TouchableOpacity onPress={() => setShowMenu((v) => !v)}>
          <Text style={[styles.lessText, { color: colors.muted }]}>Menos disso</Text>
        </TouchableOpacity>
      </View>

      {showMenu && (
        <View style={styles.snoozeBar}>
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
        <TouchableOpacity onPress={() => setShowProv((v) => !v)} accessibilityLabel="Proveniência">
          <ProtoUiIcon name="info-outline" size={16} color={colors.muted} />
        </TouchableOpacity>
      </View>

      {showProv && (
        <View style={[styles.provBox, { backgroundColor: colors.surf }]}>
          <Text style={[styles.provText, { color: colors.muted }]}>
            Tópico: {item.topic} · Score: {item.score} · Origem:{' '}
            {String(item.provenance?.source || item.kind)}
          </Text>
        </View>
      )}
    </VitoGlassSurface>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: v5Radii.card,
    padding: 16,
    marginBottom: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  body: { fontSize: 14, lineHeight: 20, marginBottom: 10 },
  linksRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  linkPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  sourceLink: { fontSize: 12, fontWeight: '700' },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primaryBtn: { borderRadius: 999, paddingHorizontal: 15, paddingVertical: 8 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  secondaryBtn: { borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 },
  secondaryBtnText: { fontSize: 13, fontWeight: '600' },
  iconAction: { width: 34, height: 34, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  spacer: { flex: 1 },
  lessText: { fontSize: 12, fontWeight: '600' },
  snoozeBar: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  snoozePill: { borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  snoozeText: { fontSize: 12, fontWeight: '600' },
  muteText: { fontSize: 12, fontWeight: '700' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  metaTime: { fontSize: 12 },
  provBox: { marginTop: 8, padding: 10, borderRadius: 12 },
  provText: { fontSize: 12 },
});
