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
import { DayRingCard } from './DayRingCard';
import { RoutineIconBadge } from './RoutineIconBadge';
import { VitoSwipeRow } from '../../../components/ui/VitoSwipeRow';

function isSameLocalDay(iso: string | undefined, ref: Date): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

function hasIncompleteProgress(bot: Bot): boolean {
  const line = bot.last_line ?? '';
  const match = line.match(/(\d+)\s*(?:de|\/)\s*(\d+)/i);
  if (!match) return false;
  const done = Number(match[1]);
  const goal = Number(match[2]);
  return Number.isFinite(done) && Number.isFinite(goal) && goal > 0 && done < goal;
}

function isCompletedToday(bot: Bot, ref: Date): boolean {
  if (!isSameLocalDay(bot.last_run_at, ref)) return false;
  return !hasIncompleteProgress(bot);
}
function computeWeekValues(bots: Bot[]): number[] {
  const active = bots.filter((b) => b.status === 'active');
  const now = new Date();
  const idx = (now.getDay() + 6) % 7;
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(now.getDate() - idx);
  return Array.from({ length: 7 }, (_, i) => {
    const start = new Date(monday);
    start.setDate(monday.getDate() + i);
    if (start.getTime() > now.getTime() || active.length === 0) return 0;
    const end = new Date(start);
    end.setDate(start.getDate() + 1);
    const ran = active.filter((b) => {
      if (!b.last_run_at) return false;
      const t = new Date(b.last_run_at).getTime();
      return !Number.isNaN(t) && t >= start.getTime() && t < end.getTime();
    }).length;
    return Math.min(1, ran / active.length);
  });
}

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
  const today = new Date();
  const doneToday = activeBots.filter((b) => isCompletedToday(b, today)).length;
  const weekValues = computeWeekValues(bots);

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

      {bots.length > 0 && (
        <DayRingCard
          completed={doneToday}
          total={activeBots.length}
          title="Rotinas de hoje"
          weekValues={weekValues}
        />
      )}

      {/* Bloco Peça ao Vito */}
      <View style={styles.sectionBlock}>
        <Text style={[styles.askLabel, { color: colors.muted }]}>Peça ao Vito</Text>
        <View style={styles.chipsRow}>
          {ASK_VITO_CHIPS.map((chip) => (
            <PressableScale
              key={chip.label}
              style={[styles.chip, { backgroundColor: colors.surfaceContainer }]}
              onPress={() => onAskVitoChip(chip.prompt)}
            >
              <Text style={[styles.chipText, { color: colors.ink }]}>{chip.label}</Text>
            </PressableScale>
          ))}
        </View>
      </View>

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
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionLabel, { color: colors.muted }]}>
              Ativas · {activeBots.length} de {bots.length}
            </Text>
          </View>
          {activeBots.map((bot) => (
            <VitoSwipeRow
              key={bot.id}
              completeLabel="Feito"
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
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 136,
  },
  skeletonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 0,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'transparent',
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
    fontFamily: 'Inter_600SemiBold',
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  centerSub: {
    fontFamily: 'Inter_400Regular',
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
    fontFamily: 'Inter_500Medium',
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
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0,
    fontVariant: ['tabular-nums'],
    marginBottom: 8,
  },
  askLabel: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    fontWeight: '400',
    marginBottom: 10,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    fontWeight: '500',
  },
  emptyCard: {
    paddingVertical: 28,
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  emptyTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySub: {
    fontFamily: 'Inter_400Regular',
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
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    fontWeight: '600',
  },
  secondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
  },
  secondaryBtnText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    fontWeight: '500',
  },
  pausedBlock: {
    marginTop: 8,
  },
});
