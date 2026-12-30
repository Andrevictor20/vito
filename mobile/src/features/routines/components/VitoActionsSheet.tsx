import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import type { PendingItem } from '../../../types';
import type { Bot, BotPendingApproval, PendingResolutionDecision } from '../types/routines';

export interface RoutinePendingApprovalRow {
  bot: Bot;
  pending: BotPendingApproval;
}

export interface VitoActionsSheetProps {
  visible: boolean;
  onClose: () => void;
  approvals: RoutinePendingApprovalRow[];
  pendingItems: PendingItem[];
  resolvingId?: string | null;
  onApproveRoutine: (
    botId: string,
    pending: BotPendingApproval,
    decision: PendingResolutionDecision,
  ) => void;
  onResolveWithVito: (prompt: string) => void;
  onDismissPendingItem: (item: PendingItem) => void;
}

/** VitoSheet de ações rápidas pendentes acessado pela pílula discreta do Chat. */
export const VitoActionsSheet: React.FC<VitoActionsSheetProps> = ({
  visible,
  onClose,
  approvals,
  pendingItems,
  resolvingId,
  onApproveRoutine,
  onResolveWithVito,
  onDismissPendingItem,
}) => {
  const { colors } = useTheme();
  const totalCount = approvals.length + pendingItems.length;

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Ações do Vito"
      subtitle={totalCount === 1 ? '1 ação aguardando você' : `${totalCount} ações aguardando você`}
    >
      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
        {approvals.map(({ bot, pending }) => (
          <View
            key={`apr-${pending.confirmation_id}`}
            style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}
          >
            <View style={styles.topRow}>
              <View style={[styles.tag, { backgroundColor: colors.orangeBg }]}>
                <Text style={[styles.tagText, { color: colors.orange }]}>
                  Aprovação · {bot.title}
                </Text>
              </View>
            </View>
            <Text style={[styles.title, { color: colors.ink }]}>
              {pending.title || pending.label || 'Aguardando aprovação'}
            </Text>
            <Text style={[styles.summary, { color: colors.muted }]} numberOfLines={2}>
              {pending.summary}
            </Text>
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={[styles.priBtn, { backgroundColor: colors.ink }]}
                disabled={resolvingId === pending.confirmation_id}
                onPress={() => onApproveRoutine(bot.id, pending, 'allow_once')}
              >
                <Text style={[styles.priBtnText, { color: colors.bg }]}>Aprovar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secBtn, { backgroundColor: colors.btn }]}
                onPress={() => {
                  onClose();
                  onResolveWithVito(
                    `Sobre a ação pendente "${pending.title || pending.label}" da rotina "${bot.title}": ${pending.summary}. Me ajude a revisar ou ajustar antes de confirmar.`,
                  );
                }}
              >
                <Text style={[styles.secBtnText, { color: colors.ink }]}>Resolver com Vito</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secBtn, { backgroundColor: colors.btn }]}
                disabled={resolvingId === pending.confirmation_id}
                onPress={() => onApproveRoutine(bot.id, pending, 'deny')}
              >
                <Text style={[styles.secBtnText, { color: colors.muted }]}>Dispensar</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {pendingItems.map((item) => (
          <View
            key={`pnd-${item.id}`}
            style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}
          >
            <View style={styles.topRow}>
              <View style={[styles.tag, { backgroundColor: colors.blueBg }]}>
                <ProtoUiIcon name="auto-awesome" size={12} color={colors.blue} />
                <Text style={[styles.tagText, { color: colors.blue }]}>
                  Detectado · {item.category || 'Vito'}
                </Text>
              </View>
            </View>
            <Text style={[styles.title, { color: colors.ink }]}>{item.title}</Text>
            {!!item.description && (
              <Text style={[styles.summary, { color: colors.muted }]} numberOfLines={2}>
                {item.description}
              </Text>
            )}
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={[styles.priBtn, { backgroundColor: colors.ink }]}
                onPress={() => {
                  onClose();
                  onResolveWithVito(
                    `Me ajude a resolver esta pendência: "${item.title}"${item.description ? ` (${item.description})` : ''}.`,
                  );
                }}
              >
                <Text style={[styles.priBtnText, { color: colors.bg }]}>Resolver com Vito</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secBtn, { backgroundColor: colors.btn }]}
                onPress={() => onDismissPendingItem(item)}
              >
                <Text style={[styles.secBtnText, { color: colors.muted }]}>Dispensar</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {totalCount === 0 && (
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhuma ação pendente no momento.
          </Text>
        )}
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  scroll: { maxHeight: 460 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagText: { fontFamily: 'Inter_500Medium', fontSize: 11.5, fontWeight: '500' },
  title: { fontFamily: 'Inter_500Medium', fontSize: 14.5, fontWeight: '500', lineHeight: 20 },
  summary: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  priBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  priBtnText: { fontFamily: 'Inter_500Medium', fontSize: 12.5, fontWeight: '500' },
  secBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  secBtnText: { fontFamily: 'Inter_500Medium', fontSize: 12.5, fontWeight: '500' },
  emptyText: { fontFamily: 'Inter_400Regular', fontSize: 14, textAlign: 'center', paddingVertical: 20 },
});
