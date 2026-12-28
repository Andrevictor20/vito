import React, { useMemo, useState } from 'react';
import {
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { ApiClient } from '../../../services/api/client';
import { tokens } from '../../../theme/tokens';
import { VitoSkeleton } from '../../../components/ui/VitoSkeleton';
import { FeedCard } from '../components/FeedCard';
import { FeedPreferencesSheet } from '../components/FeedPreferencesSheet';
import {
  VitoDecisionCard,
  deduplicateFeedItems,
  sanitizeFeedSource,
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
  const { colors } = useTheme();
  const {
    filter,
    setFilter,
    items,
    snoozedItems,
    preferences,
    unreadCount,
    loading,
    banner,
    clearBanner,
    reload,
    loadPreferences,
    handleCalibrate,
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

  const [instruction, setInstruction] = useState('');
  const [inputFocused, setInputFocused] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);

  const sections = useMemo<FeedSection[]>(() => {
    const deduped = deduplicateFeedItems(items);
    const decision: FeedItem[] = [];
    const inProgress: FeedItem[] = [];
    const updates: FeedItem[] = [];
    for (const it of deduped) {
      if (isInProgress(it)) inProgress.push(it);
      else if (needsDecision(it)) decision.push(it);
      else updates.push(it);
    }
    const out: FeedSection[] = [];
    if (decision.length > 0) out.push({ key: 'decision', title: 'Precisa de você', data: decision });
    if (inProgress.length > 0) out.push({ key: 'in_progress', title: 'Em andamento', data: inProgress });
    if (updates.length > 0) out.push({ key: 'updates', title: 'Novidades', data: updates });
    return out;
  }, [items]);

  const submitCalibration = async (value?: string) => {
    const val = (value ?? instruction).trim();
    if (!val) return;
    setInstruction('');
    setInputFocused(false);
    await handleCalibrate(val);
  };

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

  const onPrimary = async (item: FeedItem) => {
    if (item.kind === 'proactive_idea') {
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
    if (item.action_block_id) {
      const handled = await handleExecuteBlockAction(item);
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

      <View style={styles.actionsBar}>
        {unreadCount > 0 ? (
          <TouchableOpacity
            style={styles.barBtn}
            onPress={() => void handleMarkAllRead()}
            accessibilityRole="button"
          >
            <ProtoUiIcon name="done-all" size={15} color={colors.muted} />
            <Text style={[styles.barLabel, { color: colors.muted }]}>Marcar lidas</Text>
          </TouchableOpacity>
        ) : (
          <View />
        )}
        <TouchableOpacity
          style={styles.barBtn}
          onPress={() => void openPrefs()}
          accessibilityRole="button"
        >
          <ProtoUiIcon name="tune" size={15} color={colors.ink} />
          <Text style={[styles.barLabel, { color: colors.ink }]}>Ajustes de notificação</Text>
        </TouchableOpacity>
      </View>

      {banner && (
        <TouchableOpacity
          style={[styles.banner, { borderBottomColor: colors.line }]}
          onPress={clearBanner}
        >
          <Text style={[styles.bannerText, { color: colors.ink }]}>{banner}</Text>
          <ProtoUiIcon name="close" size={14} color={colors.muted} />
        </TouchableOpacity>
      )}

      <SectionList<FeedItem, FeedSection>
        sections={sections}
        keyExtractor={(it) => it.id}
        stickySectionHeadersEnabled={false}
        style={variant === 'sheet' ? styles.sheetList : undefined}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}
        renderSectionHeader={({ section }) => (
          <Text style={[styles.sectionHeader, { color: colors.muted }]}>{section.title}</Text>
        )}
        renderItem={({ item, section }) => {
          if (section.key === 'decision') {
            return (
              <VitoDecisionCard
                item={item}
                onConfirm={(it) => void onPrimary(it)}
                onDiscuss={(it) => void onDiscuss(it)}
                onDismiss={(id) => void handleDismiss(id)}
              />
            );
          }
          if (section.key === 'in_progress') {
            const src = sanitizeFeedSource(item.provenance?.source || item.provenance?.toolkit);
            return (
              <TouchableOpacity
                style={[
                  styles.progressRow,
                  { backgroundColor: colors.surfaceContainerLow, borderColor: colors.hairline },
                ]}
                onPress={() => void onDiscuss(item)}
                accessibilityRole="button"
              >
                <View style={[styles.progressDot, { backgroundColor: colors.acc }]} />
                <View style={styles.progressText}>
                  <Text style={[styles.progressTitle, { color: colors.ink }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.progressSub, { color: colors.muted }]} numberOfLines={1}>
                    {src ? `${src} · Em andamento` : 'Em andamento'}
                  </Text>
                </View>
                <ProtoUiIcon name="chevron-right" size={16} color={colors.muted} />
              </TouchableOpacity>
            );
          }
          return (
            <FeedCard
              item={item}
              onPrimaryAction={(it) => void onPrimary(it)}
              onDiscuss={(it) => void onDiscuss(it)}
              onDismiss={(id) => void handleDismiss(id)}
              onLike={(id) => void handleFeedback(id, 'liked')}
              onLessFrequent={(id) => void handleFeedback(id, 'less_frequent')}
              onMute={(id) => void handleFeedback(id, 'muted')}
              onSnooze={(id, dur) => void handleSnooze(id, dur)}
            />
          );
        }}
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
  calibrateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 2,
    paddingVertical: 10,
    gap: 10,
  },
  calibrateInput: { flex: 1, fontFamily: tokens.typography.family.regular, fontSize: 15, paddingVertical: 2 },
  sendPill: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  examplesWrap: { flexShrink: 0, marginTop: 6 },
  examplesRow: { paddingHorizontal: 16, gap: 4, alignItems: 'center' },
  exampleChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  exampleText: { fontFamily: tokens.typography.family.medium, fontSize: 13, lineHeight: 17 },
  orgControl: { marginHorizontal: 16, marginTop: 4 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 2,
    paddingVertical: 10,
    gap: 8,
  },
  bannerText: { fontFamily: tokens.typography.family.medium, fontSize: 13, flex: 1 },
  sectionHeader: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 13,
    letterSpacing: 0,
    marginTop: 18,
    marginBottom: 2,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
  listContent: { paddingHorizontal: 16, paddingBottom: 32 },
  sheetRoot: { flexShrink: 1, maxHeight: 540 },
  sheetList: { maxHeight: 460 },
  actionsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  barBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  barLabel: { fontFamily: tokens.typography.family.medium, fontSize: 13 },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
  },
  progressDot: { width: 8, height: 8, borderRadius: 4 },
  progressText: { flex: 1, gap: 2 },
  progressTitle: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  progressSub: { fontFamily: tokens.typography.family.regular, fontSize: 12.5 },
  skeletonWrap: { paddingTop: 12, gap: 10 },
  skeletonGap: { marginTop: 10 },
  emptyState: { marginTop: 40 },
  emptyCard: {
    marginTop: 24,
    paddingVertical: 32,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'transparent',
  },
  emptyIcon: { alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  emptyTitle: { fontFamily: tokens.typography.family.bold, fontSize: 16 },
  emptyText: { fontFamily: tokens.typography.family.regular, textAlign: 'center', fontSize: 13.5, lineHeight: 19 },
});
