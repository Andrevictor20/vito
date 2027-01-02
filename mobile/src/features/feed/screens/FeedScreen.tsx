import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { getSoftShadow } from '../../../theme/surfaces';
import { AnimatedPillTabs } from '../../../theme/microInteractions';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { ApiClient } from '../../../services/api/client';
import { tabNavigationBus } from '../../../services/dataSync';
import { tokens } from '../../../theme/tokens';
import { VitoSkeleton } from '../../../components/ui/VitoSkeleton';
import { FeedCard } from '../components/FeedCard';
import { FeedPreferencesSheet } from '../components/FeedPreferencesSheet';
import {
  VitoDecisionCard,
  type DecisionActionOverrides,
  deduplicateFeedItems,
  formatRelativeTime,
} from '../components/VitoDecisionCard';
import { useFeed } from '../hooks/useFeed';
import { FeedItem } from '../types/feed';

export interface FeedScreenProps {
  client: ApiClient;
  variant?: 'screen' | 'sheet';
  onBack?: () => void;
  onOpenChat?: (conversationId: string, injectedPrompt: string) => void;
  onOpenSpace?: (slug: string) => void;
}

type FeedSectionKey = 'decision' | 'in_progress' | 'updates';

interface FeedSection {
  key: FeedSectionKey;
  title: string;
  data: FeedItem[];
}

function isInProgress(item: FeedItem): boolean {
  const status = String(item.provenance?.status || '').toLowerCase();
  return status === 'in_progress' || status === 'running' || item.topic === 'em_andamento';
}

function needsDecision(item: FeedItem): boolean {
  if (isInProgress(item)) return false;
  return (
    item.kind === 'cross_app_action' ||
    item.kind === 'loop_hygiene' ||
    item.kind === 'proactive_idea' ||
    Boolean(item.action_block_id)
  );
}

function FeedLoadingSkeleton() {
  return (
    <View style={styles.skeletonWrap}>
      <VitoSkeleton width="42%" height={14} borderRadius={7} />
      <VitoSkeleton width="100%" height={116} borderRadius={20} />
      <VitoSkeleton width="36%" height={14} borderRadius={7} style={styles.skeletonGap} />
      <VitoSkeleton width="100%" height={68} borderRadius={16} />
      <VitoSkeleton width="32%" height={14} borderRadius={7} style={styles.skeletonGap} />
      <VitoSkeleton width="100%" height={84} borderRadius={20} />
    </View>
  );
}

export function FeedScreen({
  client,
  variant = 'screen',
  onBack,
  onOpenChat,
  onOpenSpace,
}: FeedScreenProps) {
  const { colors, isDark } = useTheme();
  const { height: winHeight } = useWindowDimensions();
  const {
    items,
    snoozedItems,
    preferences,
    unreadCount,
    loading,
    banner,
    clearBanner,
    reload,
    loadPreferences,
    handleFeedback,
    handleDismiss,
    handleMarkAllRead,
    handleSnooze,
    handleUnsnooze,
    handlePromote,
    handleExecuteBlockAction,
    handleDiscuss,
    handleToggleTopicMute,
  } = useFeed(client, 'para_voce');

  const [prefsOpen, setPrefsOpen] = useState(false);
  const [feedTab, setFeedTab] = useState<'all' | 'decision' | 'updates'>('all');

  const allSections = useMemo<FeedSection[]>(() => {
    const deduped = deduplicateFeedItems(items);
    const decision = deduped.filter((it) => !isInProgress(it) && needsDecision(it));
    const inProgress = deduped.filter(isInProgress);
    const updates = deduped.filter((it) => !isInProgress(it) && !needsDecision(it));
    return [
      decision.length ? { key: 'decision' as const, title: 'Precisa de você', data: decision } : null,
      inProgress.length ? { key: 'in_progress' as const, title: 'Em andamento', data: inProgress } : null,
      updates.length ? { key: 'updates' as const, title: 'Novidades', data: updates } : null,
    ].filter((s): s is FeedSection => s !== null);
  }, [items]);
  const sections = useMemo<FeedSection[]>(
    () => (feedTab === 'decision' ? allSections.filter((s) => s.key === 'decision') : feedTab === 'updates' ? allSections.filter((s) => s.key !== 'decision') : allSections),
    [allSections, feedTab]
  );
  const decisionCount = allSections.find((s) => s.key === 'decision')?.data.length ?? 0;
  const updatesCount = allSections.filter((s) => s.key !== 'decision').reduce((sum, s) => sum + s.data.length, 0);

  const openPrefs = async () => {
    await loadPreferences();
    setPrefsOpen(true);
  };

  const onDiscuss = async (item: FeedItem) => {
    const res = await handleDiscuss(item.id);
    if (onOpenChat) {
      onOpenChat(res.conversation_id, res.injected_prompt);
    }
  };

  const onPrimary = async (item: FeedItem, keepVisible = false, overrides?: DecisionActionOverrides) => {
    const entityKind = String(item.provenance?._entityKind || '');
    if (entityKind === 'routine') {
      onBack?.();
      tabNavigationBus.notify('triggers');
      return;
    }
    if (entityKind === 'finance_card') {
      onBack?.();
      tabNavigationBus.notify('finance');
      return;
    }
    if (entityKind === 'overdue_tasks') {
      onBack?.();
      tabNavigationBus.notify('tasks');
      return;
    }
    if (item.kind === 'proactive_idea' && !item.action_block_id) {
      await handlePromote(item.id);
      return;
    }
    if (item.kind === 'collaboration_network' && onOpenSpace) {
      const slug = String(item.provenance?.space_slug || item.media?.space_slug || '');
      if (slug) {
        onOpenSpace(slug);
        return;
      }
    }
    if (entityKind || item.action_block_id) {
      const handled = await handleExecuteBlockAction(item, keepVisible, overrides);
      if (handled) return;
    }
    await onDiscuss(item);
  };

  const listContent = (
    <>
      {variant === 'screen' ? (
        <View style={styles.topRow}>
          {onBack && (
            <TouchableOpacity onPress={onBack} style={styles.roundBtn} accessibilityLabel="Voltar">
              <ProtoUiIcon name="chevron-left" size={20} color={colors.ink} />
            </TouchableOpacity>
          )}
          <View style={styles.titleCol}>
            <Text style={[styles.heading, { color: colors.ink }]}>Notificações</Text>
          </View>
          {unreadCount > 0 && (
            <TouchableOpacity
              style={styles.roundBtn}
              onPress={() => void handleMarkAllRead()}
              accessibilityLabel="Marcar tudo como lido"
            >
              <ProtoUiIcon name="done-all" size={18} color={colors.ink} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.roundBtn}
            onPress={() => void openPrefs()}
            accessibilityLabel="Ajustes de notificação"
          >
            <ProtoUiIcon name="tune" size={18} color={colors.ink} />
          </TouchableOpacity>
        </View>
      ) : null}

      {allSections.length > 0 && (
        <View style={{ paddingHorizontal: variant === 'screen' ? 16 : 0, marginTop: 8, marginBottom: 4 }}>
          <AnimatedPillTabs options={[{ id: 'all', label: 'Tudo', count: decisionCount + updatesCount }, { id: 'decision', label: 'Decisões', count: decisionCount }, { id: 'updates', label: 'Novidades', count: updatesCount }]} activeId={feedTab} onSelect={setFeedTab} containerColor={colors.surf} activeColor={colors.surfaceElevated} activeTextColor={colors.ink} inactiveTextColor={colors.muted} />
        </View>
      )}

      {banner ? (
        <TouchableOpacity
          style={[
            styles.banner,
            variant === 'screen' && styles.bannerInset,
            { borderBottomColor: colors.hairline },
          ]}
          onPress={clearBanner}
        >
          <Text style={[styles.bannerText, { color: colors.ink }]}>{banner}</Text>
          <ProtoUiIcon name="close" size={14} color={colors.muted} />
        </TouchableOpacity>
      ) : null}

      <SectionList<FeedItem, FeedSection>
        sections={sections}
        keyExtractor={(it) => it.id}
        stickySectionHeadersEnabled={false}
        style={variant === 'sheet' ? { maxHeight: Math.round(winHeight * 0.72) } : undefined}
        contentContainerStyle={variant === 'sheet' ? styles.sheetListContent : styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeadRow}>
            <Text style={[styles.sectionHeader, { color: colors.muted }]}>{section.title}</Text>
            {section.key === sections[0]?.key && unreadCount > 0 && (
              <TouchableOpacity
                onPress={() => void handleMarkAllRead()}
                hitSlop={8}
                style={[styles.markReadPill, getSoftShadow(isDark, 'pill'), { backgroundColor: colors.surf }]}
                accessibilityRole="button"
                accessibilityLabel="Marcar todas como lidas"
              >
                <ProtoUiIcon name="done-all" size={13} color={colors.ink} />
                <Text style={[styles.markReadLink, { color: colors.ink }]}>Marcar lidas</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        renderItem={({ item, index, section }) => {
          if (section.key === 'decision') {
            if (item.provenance?._compactDecision) {
              const prev = index > 0 ? section.data[index - 1] : null;
              return (
                <FeedCard
                  item={item}
                  compactDecision
                  showDivider={Boolean(prev?.provenance?._compactDecision)}
                  onPrimaryAction={(it) => void onPrimary(it)}
                  onDiscuss={(it) => void onDiscuss(it)}
                  onDismiss={(id) => void handleDismiss(id)}
                  onLessFrequent={(id) => void handleFeedback(id, 'less_frequent')}
                  onMute={(id) => void handleFeedback(id, 'muted')}
                  onSnooze={(id, dur) => void handleSnooze(id, dur)}
                />
              );
            }
            return (
              <VitoDecisionCard
                item={item}
                onConfirm={(it, overrides) => void onPrimary(it, true, overrides)}
                onDiscuss={(it) => void onDiscuss(it)}
                onDismiss={(id) => void handleDismiss(id)}
                onSnooze={(id) => void handleSnooze(id, '24h')}
              />
            );
          }
          if (section.key === 'in_progress') {
            const isReady =
              item.provenance?.status === 'done' || item.provenance?.status === 'ready';
            return (
              <TouchableOpacity
                style={[
                  styles.progressRow,
                  index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                ]}
                onPress={() => void onPrimary(item)}
                accessibilityRole="button"
              >
                {isReady ? (
                  <View style={[styles.progressTile, { backgroundColor: colors.greenBg }]}>
                    <ProtoUiIcon name="check" size={18} color={colors.acc} />
                  </View>
                ) : (
                  <View style={[styles.progressTile, { backgroundColor: colors.blueBg }]}>
                    <ActivityIndicator size="small" color={colors.blue} />
                  </View>
                )}
                <View style={styles.progressText}>
                  <Text style={[styles.progressTitle, { color: colors.ink }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.progressSub, { color: colors.muted }]} numberOfLines={1}>
                    {item.body_markdown || 'Em andamento'}
                  </Text>
                  <View style={styles.progressStateRow}>
                    <View
                      style={[
                        styles.progressStateDot,
                        { backgroundColor: isReady ? colors.acc : colors.blue },
                      ]}
                    />
                    <Text
                      style={[
                        styles.progressStateText,
                        { color: isReady ? colors.acc : colors.blue },
                      ]}
                    >
                      {isReady ? 'Pronta pra revisar' : 'Trabalhando'}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.progressTime, { color: colors.muted }]}>
                  {formatRelativeTime(item.created_at)}
                </Text>
                <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
              </TouchableOpacity>
            );
          }
          return (
            <FeedCard
              item={item}
              showDivider={index > 0}
              onPrimaryAction={(it) => void onPrimary(it)}
              onDiscuss={(it) => void onDiscuss(it)}
              onDismiss={(id) => void handleDismiss(id)}
              onLessFrequent={(id) => void handleFeedback(id, 'less_frequent')}
              onMute={(id) => void handleFeedback(id, 'muted')}
              onSnooze={(id, dur) => void handleSnooze(id, dur)}
            />
          );
        }}
        ListFooterComponent={
          <TouchableOpacity
            style={[styles.footerBtn, { backgroundColor: colors.surfaceContainer }]}
            onPress={() => void openPrefs()}
            accessibilityRole="button"
          >
            <Text style={[styles.footerBtnLabel, { color: colors.ink }]}>Ajustes de notificação</Text>
          </TouchableOpacity>
        }
        ListEmptyComponent={
          loading ? (
            <FeedLoadingSkeleton />
          ) : (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <ProtoUiIcon name="auto-awesome" size={24} color={colors.muted} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>Tudo em dia</Text>
              <Text style={[styles.emptyText, { color: colors.muted }]}>
                Nada pendente por aqui. Quando algo mudar, o Vito avisa neste espaço.
              </Text>
            </View>
          )
        }
      />

      <FeedPreferencesSheet
        visible={prefsOpen}
        preferences={preferences}
        snoozedItems={snoozedItems}
        onClose={() => setPrefsOpen(false)}
        onToggleMute={(topic, muted) => void handleToggleTopicMute(topic, muted)}
        onUnsnooze={(id) => void handleUnsnooze(id)}
      />
    </>
  );

  if (variant === 'sheet') {
    return <View style={styles.sheetRoot}>{listContent}</View>;
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      {listContent}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6, gap: 6 },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  titleCol: { flex: 1 },
  heading: { fontFamily: tokens.typography.family.semibold, fontSize: 26, letterSpacing: -0.6 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 2,
    paddingVertical: 10,
    gap: 8,
  },
  bannerInset: { marginHorizontal: 16 },
  bannerText: { fontFamily: tokens.typography.family.medium, fontSize: 13, flex: 1 },
  sectionHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 6 },
  sectionHeader: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
  markReadLink: { fontFamily: tokens.typography.family.semibold, fontSize: 12.5 },
  markReadPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999 },
  listContent: { paddingHorizontal: 16, paddingBottom: 28 },
  sheetListContent: { paddingBottom: 16 },
  sheetRoot: { flexShrink: 1 },
  footerBtn: { marginTop: 22, minHeight: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  footerBtnLabel: { fontFamily: tokens.typography.family.semibold, fontSize: 15 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  progressTile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  progressText: { flex: 1, gap: 2 },
  progressTitle: { fontFamily: tokens.typography.family.semibold, fontSize: 15 },
  progressSub: { fontFamily: tokens.typography.family.regular, fontSize: 13 },
  progressStateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  progressStateDot: { width: 7, height: 7, borderRadius: 3.5 },
  progressStateText: { fontFamily: tokens.typography.family.bold, fontSize: 12 },
  progressTime: { fontFamily: tokens.typography.family.regular, fontSize: 12 },
  skeletonWrap: { paddingTop: 12, gap: 10 },
  skeletonGap: { marginTop: 10 },
  emptyCard: { marginTop: 24, paddingVertical: 32, paddingHorizontal: 16, alignItems: 'center', gap: 6 },
  emptyIcon: { alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  emptyTitle: { fontFamily: tokens.typography.family.bold, fontSize: 16 },
  emptyText: { fontFamily: tokens.typography.family.regular, textAlign: 'center', fontSize: 13.5, lineHeight: 19 },
});
