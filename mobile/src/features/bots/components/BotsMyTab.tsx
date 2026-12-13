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
  const totalActions = approvalQueue.length + pendingItems.length;

  if (loading && bots.length === 0) {
    return (
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {[1, 2, 3].map((i) => (
          <View
            key={i}
            style={[
              styles.skeletonCard,
              { backgroundColor: colors.surf, borderColor: colors.line },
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
            { backgroundColor: colors.finBg, borderColor: colors.fin },
          ]}
        >
          <ProtoUiIcon name="wifi-off" size={16} color={colors.fin} />
          <Text style={[styles.offlineText, { color: colors.ink }]}>
            Sem conexão · exibindo cache local das suas rotinas
          </Text>
        </View>
      )}

      {/* Bloco contextual Ações do Vito (visível apenas quando há aprovações ou pendências) */}
      {totalActions > 0 && (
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
      )}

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
              style={[styles.chip, { backgroundColor: colors.surf }]}
              onPress={() => onAskVitoChip(chip.prompt)}
            >
              <Text style={[styles.chipText, { color: colors.ink }]}>{chip.label}</Text>
            </PressableScale>
          ))}
        </ScrollView>
      </View>

      {bots.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: colors.bg, borderColor: colors.line }]}>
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
                { backgroundColor: colors.surf, borderColor: colors.line },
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
              ATIVOS {activeBots.length} DE {bots.length}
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
                PAUSADOS ({pausedBots.length})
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
    borderWidth: 1,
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
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  centerSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  offlineText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  sectionBlock: {
    marginBottom: 14,
  },
  sectionHeaderRow: {
    marginBottom: 8,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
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
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySub: {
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
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  pausedBlock: {
    marginTop: 8,
  },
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
    fontFamily: 'Geist_500Medium',
    fontSize: 13,
    fontWeight: '500',
  },
  vitoActionRow: {
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  vitoActionText: {
    fontFamily: 'Geist_500Medium',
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
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
  vitoBtnSec: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  vitoBtnSecText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
});
