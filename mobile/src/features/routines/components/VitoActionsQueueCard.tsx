import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import type { PendingItem } from '../../../types';
import type { Bot, BotPendingApproval, PendingResolutionDecision } from '../types/routines';

export interface VitoActionsQueueCardProps {
  approvalQueue: Array<{ bot: Bot; pending: BotPendingApproval }>;
  pendingItems: PendingItem[];
  resolvingId?: string | null;
  onResolvePending: (
    botId: string,
    pending: BotPendingApproval,
    decision: PendingResolutionDecision
  ) => void;
  onResolvePendingItemWithVito?: (item: PendingItem) => void;
  onDismissPendingItem?: (item: PendingItem) => void;
  onAskVitoChip: (prompt: string) => void;
}

export const VitoActionsQueueCard: React.FC<VitoActionsQueueCardProps> = ({
  approvalQueue,
  pendingItems,
  resolvingId,
  onResolvePending,
  onResolvePendingItemWithVito,
  onDismissPendingItem,
  onAskVitoChip,
}) => {
  const { colors } = useTheme();
  const totalActions = approvalQueue.length + pendingItems.length;

  if (totalActions === 0) return null;

  return (
    <View
      style={[
        styles.vitoActionsCard,
        { backgroundColor: colors.surf, borderColor: colors.orange },
      ]}
    >
      <View style={styles.vitoActionsHead}>
        <ProtoUiIcon name="auto-awesome" size={16} color={colors.orange} />
        <Text style={[styles.vitoActionsTitle, { color: colors.orange }]}>
          Ações do Vito · {totalActions} {totalActions === 1 ? 'pendente' : 'pendentes'}
        </Text>
      </View>

      {approvalQueue.slice(0, 2).map(({ bot, pending }) => (
        <View
          key={`vito-apr-${pending.confirmation_id}`}
          style={[styles.vitoActionRow, { borderTopColor: colors.hairline }]}
        >
          <Text style={[styles.vitoActionText, { color: colors.ink }]} numberOfLines={2}>
            {pending.title || pending.label || bot.title}: {pending.summary}
          </Text>
          <View style={styles.vitoActionBtns}>
            <TouchableOpacity
              style={[styles.vitoBtnPri, { backgroundColor: colors.ink }]}
              disabled={resolvingId === pending.confirmation_id}
              onPress={() => onResolvePending(bot.id, pending, 'allow_once')}
            >
              <Text style={[styles.vitoBtnPriText, { color: colors.bg }]}>Aprovar</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.vitoBtnSec, { backgroundColor: colors.btn }]}
              onPress={() =>
                onAskVitoChip(
                  `Revisar aprovação "${pending.title || pending.label}" da rotina "${bot.title}": ${pending.summary}`,
                )
              }
            >
              <Text style={[styles.vitoBtnSecText, { color: colors.ink }]}>Resolver com Vito</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.vitoBtnSec, { backgroundColor: colors.btn }]}
              disabled={resolvingId === pending.confirmation_id}
              onPress={() => onResolvePending(bot.id, pending, 'deny')}
            >
              <Text style={[styles.vitoBtnSecText, { color: colors.muted }]}>Dispensar</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}

      {pendingItems.slice(0, 3).map((item) => (
        <View
          key={`vito-pnd-${item.id}`}
          style={[styles.vitoActionRow, { borderTopColor: colors.hairline }]}
        >
          <Text style={[styles.vitoActionText, { color: colors.ink }]} numberOfLines={2}>
            {item.title}
          </Text>
          <View style={styles.vitoActionBtns}>
            <TouchableOpacity
              style={[styles.vitoBtnPri, { backgroundColor: colors.ink }]}
              onPress={() => onResolvePendingItemWithVito?.(item)}
            >
              <Text style={[styles.vitoBtnPriText, { color: colors.bg }]}>Resolver com Vito</Text>
            </TouchableOpacity>
            {onDismissPendingItem && (
              <TouchableOpacity
                style={[styles.vitoBtnSec, { backgroundColor: colors.btn }]}
                onPress={() => onDismissPendingItem(item)}
              >
                <Text style={[styles.vitoBtnSecText, { color: colors.muted }]}>Dispensar</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  vitoActionsCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
    gap: 10,
  },
  vitoActionsHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  vitoActionsTitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    fontWeight: '500',
  },
  vitoActionRow: {
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  vitoActionText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
    lineHeight: 19,
  },
  vitoActionBtns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  vitoBtnPri: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  vitoBtnPriText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
  vitoBtnSec: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  vitoBtnSecText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
});
