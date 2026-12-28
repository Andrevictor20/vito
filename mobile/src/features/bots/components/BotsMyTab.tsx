import React from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { PressableScale } from '../../../theme/vitoMotion';
import { useTheme } from '../../../context/ThemeContext';
import { ASK_VITO_CHIPS } from '../data/botsCatalogFallback';
import type { PendingItem } from '../../../types';
import { Bot, BotPendingApproval, PendingResolutionDecision } from '../types/bots';
import { BotCard } from './BotCard';
import { RoutineIconBadge } from './RoutineIconBadge';
import { VitoActionsQueueCard } from './VitoActionsQueueCard';

export interface BotsMyTabProps {
  bots: Bot[];
  pendingItems?: PendingItem[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  isOfflineCache: boolean;
  onRefresh: () => void;
  onRetry: () => void;
  onOpenBot: (bot: Bot) => void;
  onToggleBot: (bot: Bot) => void;
  onResolvePending: (
    botId: string,
    pending: BotPendingApproval,
    decision: PendingResolutionDecision
  ) => void;
  onResolvePendingItemWithVito?: (item: PendingItem) => void;
  onDismissPendingItem?: (item: PendingItem) => void;
  onAskVitoChip: (prompt: string) => void;
  onOpenCatalog: () => void;
  onCreateRoutineFromScratch: () => void;
  resolvingId?: string | null;
}

export const BotsMyTab: React.FC<BotsMyTabProps> = ({
  bots,
  pendingItems = [],
  loading,
  refreshing,
  error,
  isOfflineCache,
  onRefresh,
  onRetry,
  onOpenBot,
  onToggleBot,
  onResolvePending,
  onResolvePendingItemWithVito,
  onDismissPendingItem,
  onAskVitoChip,
  onOpenCatalog,
  onCreateRoutineFromScratch,
  resolvingId,
}) => {
  const { colors } = useTheme();
  const activeBots = bots.filter((b) => b.status === 'active');
  const pausedBots = bots.filter((b) => b.status !== 'active');
  const approvalQueue = bots.flatMap((b) =>
    (b.pending ?? []).map((p) => ({ bot: b, pending: p }))
  );

  if (loading && bots.length === 0) {
    return (
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {[1, 2, 3].map((i) => (
          <View
            key={i}
            style={[
              styles.skeletonCard,
              { backgroundColor: colors.surfaceContainer },
            ]}
          >
            <View style={[styles.skeletonAvatar, { backgroundColor: colors.line }]} />
            <View style={styles.skeletonLines}>
              <View style={[styles.skeletonLineLg, { backgroundColor: colors.line }]} />
              <View style={[styles.skeletonLineSm, { backgroundColor: colors.line }]} />
            </View>
          </View>
        ))}
      </ScrollView>
    );
  }

  if (error && bots.length === 0) {
    return (
      <View style={styles.centerBox}>
        <ProtoUiIcon name="cloud-off" size={40} color={colors.red} />
        <Text style={[styles.centerTitle, { color: colors.ink }]}>
          Não foi possível carregar suas rotinas
        </Text>
        <Text style={[styles.centerSub, { color: colors.muted }]}>{error}</Text>
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
          onPress={onRetry}
        >
          <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Tentar de novo</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} />
      }
    >
      {isOfflineCache && (
        <View
          style={[
            styles.offlineBanner,
            { backgroundColor: colors.finBg },
          ]}
        >
          <ProtoUiIcon name="wifi-off" size={16} color={colors.fin} />
          <Text style={[styles.offlineText, { color: colors.ink }]}>
            Sem conexão · exibindo cache local das suas rotinas
          </Text>
        </View>
      )}

      {/* Bloco contextual Ações do Vito (visível apenas quando há aprovações ou pendências) */}
      <VitoActionsQueueCard
        approvalQueue={approvalQueue}
        pendingItems={pendingItems}
        resolvingId={resolvingId}
        onResolvePending={onResolvePending}
        onResolvePendingItemWithVito={onResolvePendingItemWithVito}
        onDismissPendingItem={onDismissPendingItem}
        onAskVitoChip={onAskVitoChip}
      />

      {/* Bloco Peça ao Vito */}
      <View style={styles.sectionBlock}>
        <Text style={[styles.askLabel, { color: colors.muted }]}>Peça ao Vito</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {ASK_VITO_CHIPS.map((chip) => (
            <PressableScale
              key={chip.label}
              style={[styles.chip, { backgroundColor: colors.surfaceContainer }]}
              onPress={() => onAskVitoChip(chip.prompt)}
            >
              <Text style={[styles.chipText, { color: colors.ink }]}>{chip.label}</Text>
            </PressableScale>
          ))}
        </ScrollView>
      </View>

      {bots.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: colors.surfaceContainer }]}>
          <RoutineIconBadge size={60} icon="auto-awesome" color="blue" />
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>
            Nenhuma rotina ativa ainda
          </Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>
            O Vito pode acompanhar passagens, boletos, notícias e follow-ups por você.
          </Text>
          <View style={styles.emptyActions}>
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
              onPress={onOpenCatalog}
            >
              <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Explorar catálogo</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.secondaryBtn,
                { backgroundColor: colors.bg },
              ]}
              onPress={onCreateRoutineFromScratch}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Criar do zero</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionLabel, { color: colors.muted }]}>
              Ativas · {activeBots.length} de {bots.length}
            </Text>
          </View>
          {activeBots.map((bot) => (
            <BotCard
              key={bot.id}
              bot={bot}
              onPress={onOpenBot}
              onToggle={onToggleBot}
              onResolvePending={onResolvePending}
              resolvingId={resolvingId}
            />
          ))}

          {pausedBots.length > 0 && (
            <View style={styles.pausedBlock}>
              <Text style={[styles.sectionLabel, { color: colors.muted }]}>
                Pausadas · {pausedBots.length}
              </Text>
              {pausedBots.map((bot) => (
                <BotCard
                  key={bot.id}
                  bot={bot}
                  onPress={onOpenBot}
                  onToggle={onToggleBot}
                  onResolvePending={onResolvePending}
                  resolvingId={resolvingId}
                />
              ))}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 110,
  },
  skeletonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 20,
    marginBottom: 12,
    gap: 12,
  },
  skeletonAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
  },
  skeletonLines: {
    flex: 1,
    gap: 8,
  },
  skeletonLineLg: {
    height: 16,
    borderRadius: 8,
    width: '70%',
  },
  skeletonLineSm: {
    height: 12,
    borderRadius: 6,
    width: '45%',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 10,
  },
  centerTitle: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  centerSub: {
    fontFamily: 'Geist',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    marginBottom: 12,
  },
  offlineText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  sectionBlock: {
    marginBottom: 14,
  },
  sectionHeaderRow: {
    marginBottom: 8,
  },
  sectionLabel: {
    fontFamily: 'Geist_500Medium',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0,
    fontVariant: ['tabular-nums'],
    marginBottom: 8,
  },
  askLabel: {
    fontFamily: 'Geist',
    fontSize: 14,
    fontWeight: '400',
    marginBottom: 10,
  },
  chipsRow: {
    gap: 8,
    paddingRight: 16,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 0,
  },
  chipText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 13,
    fontWeight: '500',
  },
  emptyCard: {
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  emptyTitle: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySub: {
    fontFamily: 'Geist',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  primaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
  },
  primaryBtnText: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 13,
    fontWeight: '600',
  },
  secondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
  },
  secondaryBtnText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 13,
    fontWeight: '500',
  },
  pausedBlock: {
    marginTop: 8,
  },
});
