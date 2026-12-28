import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { VitoSplitButton } from '../../../components/ui';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../icons/ProtoUiIcons';
import { tokens } from '../../../theme/tokens';
import type { FeedItem } from '../types/feed';

const WORKER_LABELS: Record<string, string> = {
  reminder_worker: 'Lembrete',
  finance_trigger: 'Finanças',
  executive_summary_worker: 'Resumo',
  bot_runner: 'Rotina',
};

export function sanitizeFeedSource(raw?: unknown): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  const mapped = WORKER_LABELS[value.toLowerCase()];
  if (mapped) return mapped;
  return value.replace(/_/g, ' ');
}

export function deduplicateFeedItems(items: FeedItem[]): FeedItem[] {
  const seen = new Set<string>();
  const out: FeedItem[] = [];
  for (const item of items) {
    const key = item.group_key
      ? `group:${item.group_key}`
      : `item:${item.kind}:${item.title.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.max(1, Math.floor(diffMs / 60000));
  if (min < 60) return `há ${min}m`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `há ${hrs}h`;
  return `há ${Math.floor(hrs / 24)}d`;
}

export interface VitoDecisionCardProps {
  item: FeedItem;
  onConfirm: (item: FeedItem, draftText: string) => void;
  onDiscuss: (item: FeedItem) => void;
  onDismiss: (id: string) => void;
  onUndo?: (item: FeedItem) => void;
}

export function VitoDecisionCard({
  item,
  onConfirm,
  onDiscuss,
  onDismiss,
  onUndo,
}: VitoDecisionCardProps) {
  const { colors } = useTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.body_markdown);
  const [savedBody, setSavedBody] = useState(item.body_markdown);
  const [done, setDone] = useState(false);

  const sourceLabel = sanitizeFeedSource(item.provenance?.source || item.provenance?.toolkit);
  const subtitle = sourceLabel
    ? `${sourceLabel} · ${formatRelativeTime(item.created_at)}`
    : formatRelativeTime(item.created_at);
  const primaryLabel = item.action_label || (item.kind === 'proactive_idea' ? 'Criar rotina' : 'Confirmar');

  const icon: { name: ProtoUiIconName; color: string } = (() => {
    switch (item.icon_key) {
      case 'scissors_receipt':
        return { name: 'receipt', color: colors.orange };
      case 'target_price':
        return { name: 'insights', color: colors.acc };
      case 'calendar_conflict':
        return { name: 'calendar-today', color: colors.red };
      default:
        return { name: 'auto-awesome', color: colors.ink };
    }
  })();

  const handleConfirm = () => {
    setDone(true);
    setEditing(false);
    onConfirm(item, savedBody);
  };

  const handleUndo = () => {
    setDone(false);
    onUndo?.(item);
  };

  const handleSaveDraft = () => {
    const trimmed = draft.trim() || item.body_markdown;
    setSavedBody(trimmed);
    setDraft(trimmed);
    setEditing(false);
  };

  const handleCancelDraft = () => {
    setDraft(savedBody);
    setEditing(false);
  };

  return (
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
        <View style={[styles.iconTile, { backgroundColor: colors.bg, borderColor: colors.hairline }]}>
          <ProtoUiIcon name={icon.name} size={18} color={icon.color} />
        </View>
        <View style={styles.titleWrap}>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => onDismiss(item.id)}
          accessibilityLabel="Dispensar"
          hitSlop={8}
          style={styles.dismissBtn}
        >
          <ProtoUiIcon name="close" size={16} color={colors.muted} />
        </TouchableOpacity>
      </View>

      {editing ? (
        <View style={styles.editWrap}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            style={[
              styles.draftInput,
              { color: colors.ink, backgroundColor: colors.bg, borderColor: colors.line },
            ]}
            placeholder="Edite o rascunho antes de confirmar..."
            placeholderTextColor={colors.muted}
          />
          <View style={styles.editActions}>
            <TouchableOpacity onPress={handleCancelDraft} style={styles.linkBtn}>
              <Text style={[styles.linkLabel, { color: colors.muted }]}>Cancelar</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSaveDraft}
              style={[styles.saveBtn, { backgroundColor: colors.ink }]}
            >
              <Text style={[styles.saveLabel, { color: colors.bg }]}>Salvar</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <Text style={[styles.body, { color: colors.ink }]}>{savedBody}</Text>
      )}

      {done ? (
        <View style={[styles.doneRow, { borderTopColor: colors.hairline }]}>
          <View style={styles.doneLeft}>
            <View style={[styles.doneDot, { backgroundColor: colors.acc }]} />
            <Text style={[styles.doneText, { color: colors.ink }]}>Feito</Text>
          </View>
          <TouchableOpacity onPress={handleUndo} accessibilityRole="button" hitSlop={8}>
            <Text style={[styles.undoText, { color: colors.muted }]}>Desfazer</Text>
          </TouchableOpacity>
        </View>
      ) : (
        !editing && (
          <View style={styles.actionsRow}>
            <View style={styles.leftActions}>
              <TouchableOpacity
                style={styles.linkBtn}
                onPress={() => setEditing(true)}
                accessibilityRole="button"
                hitSlop={6}
              >
                <Text style={[styles.linkLabel, { color: colors.ink }]}>Editar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.linkBtn}
                onPress={() => onDiscuss(item)}
                accessibilityRole="button"
                hitSlop={6}
              >
                <Text style={[styles.linkLabel, { color: colors.muted }]}>Discutir</Text>
              </TouchableOpacity>
            </View>
            <VitoSplitButton
              label={primaryLabel}
              onPress={handleConfirm}
              onPressMenu={() => setEditing(true)}
              variant="primary"
              style={styles.splitBtn}
            />
          </View>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  iconTile: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: { flex: 1, gap: 2 },
  title: { fontFamily: tokens.typography.family.bold, fontSize: 15, lineHeight: 19, letterSpacing: -0.2 },
  subtitle: { fontFamily: tokens.typography.family.regular, fontSize: 12.5 },
  dismissBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  body: { fontFamily: tokens.typography.family.regular, fontSize: 14, lineHeight: 20, marginBottom: 12 },
  editWrap: { gap: 10, marginBottom: 4 },
  draftInput: {
    fontFamily: tokens.typography.family.regular,
    fontSize: 14,
    lineHeight: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 12,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 12 },
  saveBtn: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  saveLabel: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  leftActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  linkBtn: { paddingVertical: 6 },
  linkLabel: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
  splitBtn: { minHeight: 36 },
  doneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  doneLeft: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  doneDot: { width: 8, height: 8, borderRadius: 4 },
  doneText: { fontFamily: tokens.typography.family.semibold, fontSize: 13.5 },
  undoText: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
});
