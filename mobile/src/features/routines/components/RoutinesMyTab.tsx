import React from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ScrollView as GestureScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import type { PendingItem } from '../../../types';
import { Bot, BotPendingApproval, PendingResolutionDecision } from '../types/routines';
import { ApprovalInboxSection } from './ApprovalInboxSection';
import { BotCard } from './AgentRoutineCard';
import { DayRingCard } from './DayRingCard';
import { HabitRoutineCard } from './HabitRoutineCard';
import { MonitorRoutineCard } from './MonitorRoutineCard';
import { RoutineIconBadge } from './RoutineIconBadge';
import { VitoSwipeRow } from '../../../components/ui/VitoSwipeRow';
import {
  BotsSyncStatus,
  computeWeekValues,
  getHabitProgress,
  getSyncBannerCopy,
  resolveRoutineArchetype,
} from '../utils/routinesOnda1Helpers';

export interface BotsMyTabProps {
  bots: Bot[];
  pendingItems?: PendingItem[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  isOfflineCache: boolean;
  syncStatus?: BotsSyncStatus;
  syncWarning?: string | null;
  onRefresh: () => void;
  onRetry: () => void;
  onOpenBot: (bot: Bot) => void;
  onToggleBot: (bot: Bot) => void;
  onRunBot?: (bot: Bot) => void;
  onResolvePending: (
    botId: string,
    pending: BotPendingApproval,
    decision: PendingResolutionDecision
  ) => void;
  onResolvePendingItemWithVito?: (item: PendingItem) => void;
  onDismissPendingItem?: (item: PendingItem) => void;
  onAdjustPending?: (botId: string, message: string) => Promise<void> | void;
  onHabitTick?: (botId: string, action?: 'increment' | 'complete' | 'reset', delta?: number) => void;
  onAskVitoChip: (prompt: string) => void;
  onOpenCatalog: () => void;
  onCreateRoutineFromScratch: () => void;
  resolvingId?: string | null;
  runningBotId?: string | null;
}

export const BotsMyTab: React.FC<BotsMyTabProps> = ({
  bots,
  pendingItems = [],
  loading,
  refreshing,
  error,
  isOfflineCache,
  syncStatus,
  syncWarning,
  onRefresh,
  onRetry,
  onOpenBot,
  onToggleBot,
  onRunBot,
  onResolvePending,
  onResolvePendingItemWithVito,
  onDismissPendingItem,
  onAdjustPending,
  onHabitTick,
  onOpenCatalog,
  onCreateRoutineFromScratch,
  resolvingId,
  runningBotId,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const activeBots = bots.filter((b) => b.status === 'active');
  const pausedBots = bots.filter((b) => b.status !== 'active');
  const habitBots = activeBots.filter((b) => resolveRoutineArchetype(b) === 'habit');
  const otherBots = activeBots.filter((b) => resolveRoutineArchetype(b) !== 'habit');
  const doneToday = habitBots.filter((b) => {
    const progress = getHabitProgress(b);
    return progress.done >= progress.target;
  }).length;
  const ringTitle = 'Hábitos de hoje';
  const ringSubtitle =
    habitBots.length === 0
      ? 'Nenhum hábito configurado ainda'
      : `${doneToday}/${habitBots.length} ${habitBots.length === 1 ? 'hábito hoje' : 'hábitos hoje'}`;
  const weekValues = computeWeekValues(bots);
  const effectiveSyncStatus: BotsSyncStatus =
    syncStatus ?? (isOfflineCache ? 'offline' : 'ok');
  const bannerCopy = syncWarning ?? getSyncBannerCopy(effectiveSyncStatus);
  const scrollPaddingBottom = 156 + insets.bottom;

  if (loading && bots.length === 0) {
    return (
      <GestureScrollView contentContainerStyle={styles.scrollContent}>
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
      </GestureScrollView>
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

  const runningBot = runningBotId ? bots.find((b) => b.id === runningBotId) : undefined;

  return (
    <GestureScrollView
      contentContainerStyle={[styles.scrollContent, { paddingBottom: scrollPaddingBottom }]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} />
      }
    >
      {runningBot && (
        <View style={[styles.offlineBanner, { backgroundColor: colors.blueBg }]}>
          <ActivityIndicator size="small" color={colors.blue} />
          <Text style={[styles.offlineText, { color: colors.ink }]} numberOfLines={1}>
            Executando {runningBot.title}...
          </Text>
        </View>
      )}
      {effectiveSyncStatus !== 'ok' && bannerCopy && (
        <View
          style={[
            styles.offlineBanner,
            { backgroundColor: colors.finBg },
          ]}
        >
          <ProtoUiIcon
            name={effectiveSyncStatus === 'offline' ? 'wifi-off' : 'refresh'}
            size={16}
            color={colors.fin}
          />
          <Text style={[styles.offlineText, { color: colors.ink }]}>
            {bannerCopy}
          </Text>
          {effectiveSyncStatus === 'stale_error' && (
            <TouchableOpacity onPress={onRetry} accessibilityRole="button">
              <Text style={[styles.retryLink, { color: colors.fin }]}>Atualizar</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <ApprovalInboxSection
        bots={bots}
        pendingItems={pendingItems}
        onResolvePending={onResolvePending}
        onAdjustPending={onAdjustPending}
        onResolvePendingItemWithVito={onResolvePendingItemWithVito}
        onDismissPendingItem={onDismissPendingItem}
        resolvingId={resolvingId}
      />

      {bots.length > 0 && (
        <DayRingCard
          completed={doneToday}
          total={habitBots.length}
          title={ringTitle}
          subtitle={ringSubtitle}
          weekValues={weekValues}
        />
      )}

      {bots.length === 0 ? (
        <View style={styles.emptyCard}>
          <RoutineIconBadge size={60} icon="auto-awesome" color="blue" bare />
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
          {habitBots.length > 0 && (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionLabel, { color: colors.muted }]}>
                  Hábitos de hoje · {doneToday}/{habitBots.length}
                </Text>
              </View>
              {habitBots.map((bot) => (
                <HabitRoutineCard
                  key={bot.id}
                  bot={bot}
                  onPress={onOpenBot}
                  onHabitTick={(id, action, delta) => onHabitTick?.(id, action, delta)}
                />
              ))}
            </View>
          )}

          {otherBots.length > 0 && (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionLabel, { color: colors.muted }]}>
                  Vigilâncias & Agentes · {otherBots.length}
                </Text>
              </View>
              {otherBots.map((bot) => {
                const isMonitor = resolveRoutineArchetype(bot) === 'monitor';
                return (
                  <VitoSwipeRow
                    key={bot.id}
                    completeLabel="Executar"
                    deferLabel="Pausar"
                    disabled={runningBotId === bot.id}
                    onComplete={() => (onRunBot ? onRunBot(bot) : onOpenBot(bot))}
                    onDefer={() => onToggleBot(bot)}
                  >
                    {isMonitor ? (
                      <MonitorRoutineCard bot={bot} onPress={onOpenBot} />
                    ) : (
                      <BotCard
                        bot={bot}
                        onPress={onOpenBot}
                        onToggle={onToggleBot}
                        onResolvePending={onResolvePending}
                        resolvingId={resolvingId}
                      />
                    )}
                  </VitoSwipeRow>
                );
              })}
            </View>
          )}

          {pausedBots.length > 0 && (
            <View style={styles.pausedBlock}>
              <Text style={[styles.sectionLabel, { color: colors.muted }]}>
                Pausadas · {pausedBots.length}
              </Text>
              {pausedBots.map((bot) => (
                <VitoSwipeRow
                  key={bot.id}
                  completeLabel="Ativar"
                  deferLabel="Pular"
                  onComplete={() => onToggleBot(bot)}
                  onDefer={() => onOpenBot(bot)}
                >
                  <BotCard
                    bot={bot}
                    onPress={onOpenBot}
                    onToggle={onToggleBot}
                    onResolvePending={onResolvePending}
                    resolvingId={resolvingId}
                  />
                </VitoSwipeRow>
              ))}
            </View>
          )}
        </>
      )}
    </GestureScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 156 },
  skeletonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 0,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'transparent',
  },
  skeletonAvatar: { width: 60, height: 60, borderRadius: 30 },
  skeletonLines: { flex: 1, gap: 8 },
  skeletonLineLg: { height: 16, borderRadius: 8, width: '70%' },
  skeletonLineSm: { height: 12, borderRadius: 6, width: '45%' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 10 },
  centerTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 17, fontWeight: '600', textAlign: 'center' },
  centerSub: { fontFamily: 'Inter_400Regular', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    marginBottom: 12,
  },
  offlineText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500', flex: 1 },
  retryLink: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  sectionBlock: { marginBottom: 14, gap: 10 },
  sectionHeaderRow: { marginBottom: 8 },
  sectionLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0,
    fontVariant: ['tabular-nums'],
    marginBottom: 8,
  },
  emptyCard: { paddingVertical: 28, alignItems: 'center', gap: 10, marginTop: 8 },
  emptyTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 17, fontWeight: '600', textAlign: 'center' },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  emptyActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  primaryBtn: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 999 },
  primaryBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  secondaryBtn: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 999 },
  secondaryBtnText: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500' },
  pausedBlock: { marginTop: 8, gap: 10 },
});

export const RoutinesMyTab = BotsMyTab;
