import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import type { PendingItem } from '../../../types';
import type { Bot, BotPendingApproval, PendingResolutionDecision } from '../types/routines';

export interface ApprovalInboxSectionProps {
  bots: Bot[];
  pendingItems?: PendingItem[];
  onResolvePending: (
    botId: string,
    pending: BotPendingApproval,
    decision: PendingResolutionDecision
  ) => void;
  onAdjustPending?: (botId: string, message: string) => Promise<void> | void;
  onResolvePendingItemWithVito?: (item: PendingItem) => void;
  onDismissPendingItem?: (item: PendingItem) => void;
  resolvingId?: string | null;
}

export const ApprovalInboxSection: React.FC<ApprovalInboxSectionProps> = React.memo(({
  bots,
  pendingItems = [],
  onResolvePending,
  onAdjustPending,
  onResolvePendingItemWithVito,
  onDismissPendingItem,
  resolvingId,
}) => {
  const { colors } = useTheme();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');

  const botEntries = bots.flatMap((bot) =>
    (bot.pending ?? []).map((pending) => ({ bot, pending }))
  );

  if (botEntries.length === 0 && pendingItems.length === 0) {
    return null;
  }

  const totalCount = botEntries.length + pendingItems.length;

  const submitAdjustment = (botId: string) => {
    const clean = draftText.trim();
    if (!clean) return;
    void hapticFeedback.selection();
    if (onAdjustPending) {
      void onAdjustPending(botId, clean);
    }
    setEditingId(null);
    setDraftText('');
  };

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <ProtoUiIcon name="pan-tool" size={14} color={colors.orange} />
        <Text style={[styles.sectionLabel, { color: colors.ink }]}>
          Precisa de você · {totalCount}
        </Text>
      </View>

      {botEntries.map(({ bot, pending }) => {
        const isEditing = editingId === pending.confirmation_id;
        const isBusy = resolvingId === pending.confirmation_id;
        const appTag = pending.app_key ? ` · ${pending.app_key}` : '';

        return (
          <View
            key={pending.confirmation_id}
            style={[
              styles.card,
              {
                backgroundColor: colors.surfaceContainerLow,
                borderColor: colors.line,
              },
            ]}
          >
            <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
              {bot.title}
              {appTag}
            </Text>
            <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
              {pending.title || pending.label || 'Aguardando aprovação'}
            </Text>
            {!!pending.summary && (
              <Text style={[styles.summary, { color: colors.muted }]} numberOfLines={3}>
                {pending.summary}
              </Text>
            )}

            {isEditing && (
              <View style={styles.adjustBox}>
                <TextInput
                  value={draftText}
                  onChangeText={setDraftText}
                  placeholder="Ex.: deixe mais curto e informal..."
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.input,
                    {
                      color: colors.ink,
                      backgroundColor: colors.bg,
                      borderColor: colors.hairline,
                    },
                  ]}
                  returnKeyType="send"
                  onSubmitEditing={() => submitAdjustment(bot.id)}
                />
                <TouchableOpacity
                  style={[styles.sendBtn, { backgroundColor: colors.ink }]}
                  onPress={() => submitAdjustment(bot.id)}
                  accessibilityRole="button"
                >
                  <Text style={[styles.sendBtnText, { color: colors.bg }]}>Enviar</Text>
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
                onPress={() => {
                  void hapticFeedback.medium();
                  onResolvePending(bot.id, pending, 'allow_once');
                }}
                disabled={isBusy}
                accessibilityRole="button"
              >
                <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Aprovar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.ghostBtn, { borderColor: colors.hairline }]}
                onPress={() => {
                  void hapticFeedback.selection();
                  setEditingId(isEditing ? null : pending.confirmation_id);
                  setDraftText('');
                }}
                disabled={isBusy}
                accessibilityRole="button"
              >
                <Text style={[styles.ghostBtnText, { color: colors.ink }]}>Ajustar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.textBtn}
                onPress={() => {
                  void hapticFeedback.light();
                  onResolvePending(bot.id, pending, 'deny');
                }}
                disabled={isBusy}
                accessibilityRole="button"
              >
                <Text style={[styles.textBtnText, { color: colors.red }]}>Recusar</Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}

      {pendingItems.map((item) => (
        <View
          key={item.id}
          style={[
            styles.card,
            {
              backgroundColor: colors.surfaceContainerLow,
              borderColor: colors.line,
            },
          ]}
        >
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
            {item.title}
          </Text>
          {!!item.description && (
            <Text style={[styles.summary, { color: colors.muted }]} numberOfLines={2}>
              {item.description}
            </Text>
          )}
          <View style={styles.actionsRow}>
            {onResolvePendingItemWithVito && (
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
                onPress={() => onResolvePendingItemWithVito(item)}
                accessibilityRole="button"
              >
                <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Ajustar</Text>
              </TouchableOpacity>
            )}
            {onDismissPendingItem && (
              <TouchableOpacity
                style={styles.textBtn}
                onPress={() => onDismissPendingItem(item)}
                accessibilityRole="button"
              >
                <Text style={[styles.textBtnText, { color: colors.muted }]}>Recusar</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  section: { marginBottom: 16, gap: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 6,
  },
  meta: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600', lineHeight: 20 },
  summary: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  adjustBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  input: {
    flex: 1,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
  },
  sendBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  sendBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  primaryBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  primaryBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  ghostBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  ghostBtnText: { fontFamily: 'Inter_500Medium', fontSize: 12.5, fontWeight: '500' },
  textBtn: { paddingHorizontal: 6, paddingVertical: 6 },
  textBtnText: { fontFamily: 'Inter_500Medium', fontSize: 12.5, fontWeight: '500' },
});
