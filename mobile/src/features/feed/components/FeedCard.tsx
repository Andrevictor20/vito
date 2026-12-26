import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { FeedItem } from '../types/feed';

export interface FeedCardProps {
  item: FeedItem;
  onPrimaryAction: (item: FeedItem) => void;
  onDiscuss: (item: FeedItem) => void;
  onLike: (id: string) => void;
  onMute: (id: string) => void;
  onSnooze: (id: string, duration: '24h' | 'until_monday') => void;
}

function resolveIcon(iconKey: string): { name: string; bg: string; fg: string } {
  switch (iconKey) {
    case 'scissors_receipt':
      return { name: 'receipt', bg: '#FDF3DC', fg: '#A36B00' };
    case 'target_price':
      return { name: 'target', bg: '#E3F5EC', fg: '#177245' };
    case 'code_bracket':
      return { name: 'code', bg: '#EAF0FD', fg: '#1F4FBF' };
    case 'calendar_conflict':
      return { name: 'calendar', bg: '#FBEAEA', fg: '#A62B2B' };
    default:
      return { name: 'sparkles', bg: '#EFEFF1', fg: '#18181B' };
  }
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
  const [showMenu, setShowMenu] = useState(false);
  const [showProv, setShowProv] = useState(false);
  const icon = resolveIcon(item.icon_key);
  const primaryLabel =
    item.action_label || (item.kind === 'proactive_idea' ? 'Criar rotina' : 'Revisar');

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={[styles.iconBox, { backgroundColor: icon.bg }]}>
          <ProtoUiIcon name={icon.name} size={18} color={icon.fg} />
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>
      </View>

      <Text style={styles.body}>{item.body_markdown}</Text>

      {item.source_links.length > 0 && (
        <View style={styles.linksRow}>
          {item.source_links.slice(0, 2).map((lnk, idx) => (
            <Text key={`${lnk.label}-${idx}`} style={styles.sourceLink}>
              {lnk.label}
            </Text>
          ))}
        </View>
      )}

      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => onPrimaryAction(item)}
          accessibilityRole="button"
        >
          <Text style={styles.primaryBtnText}>{primaryLabel}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={() => onDiscuss(item)}
          accessibilityRole="button"
        >
          <Text style={styles.secondaryBtnText}>Discutir</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconAction}
          onPress={() => onLike(item.id)}
          accessibilityLabel="Curtir"
        >
          <ProtoUiIcon
            name={item.feedback_state === 'liked' ? 'check' : 'plus'}
            size={16}
            color="#18181B"
          />
        </TouchableOpacity>

        <View style={styles.spacer} />

        <TouchableOpacity onPress={() => setShowMenu((v) => !v)}>
          <Text style={styles.lessText}>Menos disso</Text>
        </TouchableOpacity>
      </View>

      {showMenu && (
        <View style={styles.snoozeBar}>
          <TouchableOpacity
            style={styles.snoozePill}
            onPress={() => {
              setShowMenu(false);
              onSnooze(item.id, '24h');
            }}
          >
            <Text style={styles.snoozeText}>Pausar 24h</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.snoozePill}
            onPress={() => {
              setShowMenu(false);
              onSnooze(item.id, 'until_monday');
            }}
          >
            <Text style={styles.snoozeText}>Até segunda</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.snoozePill, styles.mutePill]}
            onPress={() => {
              setShowMenu(false);
              onMute(item.id);
            }}
          >
            <Text style={styles.muteText}>Silenciar tópico</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.metaRow}>
        <Text style={styles.metaTime}>{formatRelativeTime(item.created_at)}</Text>
        <TouchableOpacity onPress={() => setShowProv((v) => !v)} accessibilityLabel="Proveniência">
          <ProtoUiIcon name="info-outline" size={16} color="#71717A" />
        </TouchableOpacity>
      </View>

      {showProv && (
        <View style={styles.provBox}>
          <Text style={styles.provText}>
            Tópico: {item.topic} · Score: {item.score} · Origem:{' '}
            {String(item.provenance?.source || item.kind)}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  iconBox: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 15, fontWeight: '600', color: '#18181B', lineHeight: 20 },
  body: { fontSize: 14, color: '#3F3F46', lineHeight: 20, marginBottom: 8 },
  linksRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  sourceLink: { fontSize: 13, color: '#2563EB', fontWeight: '500' },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primaryBtn: { backgroundColor: '#18181B', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  secondaryBtn: { backgroundColor: '#F4F4F5', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  secondaryBtnText: { color: '#18181B', fontSize: 13, fontWeight: '500' },
  iconAction: { padding: 6 },
  spacer: { flex: 1 },
  lessText: { fontSize: 12, color: '#71717A', fontWeight: '500' },
  snoozeBar: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  snoozePill: { backgroundColor: '#F4F4F5', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  snoozeText: { fontSize: 12, color: '#18181B' },
  mutePill: { backgroundColor: '#FEE2E2' },
  muteText: { fontSize: 12, color: '#B91C1C', fontWeight: '500' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  metaTime: { fontSize: 12, color: '#A1A1AA' },
  provBox: { marginTop: 8, padding: 8, borderRadius: 10, backgroundColor: '#F4F4F5' },
  provText: { fontSize: 12, color: '#52525B' },
});
