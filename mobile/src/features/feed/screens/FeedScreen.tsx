import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { ApiClient } from '../../../services/api/client';
import { tokens, v5Radii } from '../../../theme/tokens';
import { FeedCard } from '../components/FeedCard';
import { FeedPreferencesSheet } from '../components/FeedPreferencesSheet';
import { useFeed } from '../hooks/useFeed';
import { FEED_CALIBRATION_EXAMPLES, FEED_FILTERS, FeedItem } from '../types/feed';

export interface FeedScreenProps {
  client: ApiClient;
  onBack?: () => void;
  onOpenChat?: (conversationId: string, injectedPrompt: string) => void;
  onOpenSpace?: (slug: string) => void;
}

function isSameLocalDay(iso: string): boolean {
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function FeedScreen({ client, onBack, onOpenChat, onOpenSpace }: FeedScreenProps) {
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

  const sections = useMemo(() => {
    const today: FeedItem[] = [];
    const earlier: FeedItem[] = [];
    for (const it of items) {
      if (isSameLocalDay(it.created_at)) today.push(it);
      else earlier.push(it);
    }
    const out: Array<{ title: string; data: FeedItem[] }> = [];
    if (today.length > 0) out.push({ title: 'Hoje', data: today });
    if (earlier.length > 0) out.push({ title: 'Anteriores', data: earlier });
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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.page }]} edges={['top']}>
      <View style={styles.topRow}>
        {onBack && (
          <TouchableOpacity
            onPress={onBack}
            style={[styles.roundBtn, { backgroundColor: colors.bg, borderColor: colors.line }]}
            accessibilityLabel="Voltar"
          >
            <ProtoUiIcon name="chevron-left" size={20} color={colors.ink} />
          </TouchableOpacity>
        )}
        <View style={styles.titleCol}>
          <Text style={[styles.heading, { color: colors.ink }]}>Feed do Vito</Text>
        </View>
        {unreadCount > 0 && (
          <TouchableOpacity
            style={[styles.roundBtn, { backgroundColor: colors.bg, borderColor: colors.line }]}
            onPress={() => void handleMarkAllRead()}
            accessibilityLabel="Marcar tudo como lido"
          >
            <ProtoUiIcon name="done-all" size={18} color={colors.ink} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[styles.roundBtn, { backgroundColor: colors.bg, borderColor: colors.line }]}
          onPress={() => void openPrefs()}
          accessibilityLabel="Preferências do feed"
        >
          <ProtoUiIcon name="tune" size={18} color={colors.ink} />
        </TouchableOpacity>
      </View>

      <View style={[styles.calibrateRow, { backgroundColor: colors.bg, borderColor: colors.line }]}>
        <TextInput
          style={[styles.calibrateInput, { color: colors.ink }]}
          placeholder="Ajuste seu feed ou diga o que acompanhar..."
          placeholderTextColor={colors.muted}
          value={instruction}
          onChangeText={setInstruction}
          onFocus={() => setInputFocused(true)}
          onBlur={() => setInputFocused(false)}
          onSubmitEditing={() => void submitCalibration()}
          returnKeyType="send"
        />
        {instruction.trim().length > 0 && (
          <TouchableOpacity
            style={[styles.sendPill, { backgroundColor: colors.ink }]}
            onPress={() => void submitCalibration()}
            accessibilityLabel="Enviar ajuste"
          >
            <ProtoUiIcon name="arrow-upward" size={15} color={colors.bg} />
          </TouchableOpacity>
        )}
      </View>

      {inputFocused && (
        <View style={styles.examplesWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.examplesRow}>
            {FEED_CALIBRATION_EXAMPLES.map((ex) => (
              <TouchableOpacity
                key={ex}
                style={[styles.exampleChip, { backgroundColor: colors.bg, borderColor: colors.line }]}
                onPress={() => void submitCalibration(ex)}
              >
                <Text style={[styles.exampleText, { color: colors.ink }]}>{ex}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      <View style={styles.chipsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {FEED_FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.ink : colors.bg,
                    borderColor: active ? colors.ink : colors.line,
                  },
                ]}
                onPress={() => setFilter(f.key)}
              >
                <Text
                  style={[styles.chipText, { color: active ? colors.bg : colors.ink }]}
                  numberOfLines={1}
                >
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {banner && (
        <TouchableOpacity
          style={[styles.banner, { backgroundColor: colors.surf, borderColor: colors.line }]}
          onPress={clearBanner}
        >
          <Text style={[styles.bannerText, { color: colors.ink }]}>{banner}</Text>
          <ProtoUiIcon name="close" size={14} color={colors.muted} />
        </TouchableOpacity>
      )}

      <SectionList
        sections={sections}
        keyExtractor={(it) => it.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}
        renderSectionHeader={({ section }) => (
          <Text style={[styles.sectionHeader, { color: colors.muted }]}>{section.title}</Text>
        )}
        renderItem={({ item }) => (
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
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.emptyState} color={colors.ink} />
          ) : (
            <View style={[styles.emptyCard, { backgroundColor: colors.bg, borderColor: colors.line }]}>
              <View style={[styles.emptyIcon, { backgroundColor: colors.surf }]}>
                <ProtoUiIcon name="auto-awesome" size={20} color={colors.ink} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>Seu feed está em dia</Text>
              <Text style={[styles.emptyText, { color: colors.muted }]}>
                Nada pendente por aqui. Diga acima o que quer acompanhar para calibrar.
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6, gap: 10 },
  roundBtn: {
    width: 38,
    height: 38,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: { flex: 1 },
  heading: { fontFamily: tokens.typography.family.bold, fontSize: 28, letterSpacing: -0.8 },
  calibrateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 10,
  },
  calibrateInput: { flex: 1, fontFamily: tokens.typography.family.regular, fontSize: 14, paddingVertical: 2 },
  sendPill: { width: 28, height: 28, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  examplesWrap: { flexShrink: 0, marginTop: 8 },
  examplesRow: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  exampleChip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  exampleText: { fontFamily: tokens.typography.family.medium, fontSize: 12, lineHeight: 16 },
  chipsWrap: { flexShrink: 0, minHeight: 56, justifyContent: 'center' },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  chip: {
    minHeight: 36,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontFamily: tokens.typography.family.semibold, fontSize: 13, lineHeight: 18 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  bannerText: { fontFamily: tokens.typography.family.medium, fontSize: 13, flex: 1 },
  sectionHeader: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 4,
    marginBottom: 8,
  },
  listContent: { paddingHorizontal: 16, paddingBottom: 32 },
  emptyState: { marginTop: 40 },
  emptyCard: {
    marginTop: 24,
    padding: 24,
    borderRadius: v5Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: 8,
  },
  emptyIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontFamily: tokens.typography.family.bold, fontSize: 15 },
  emptyText: { fontFamily: tokens.typography.family.regular, textAlign: 'center', fontSize: 13, lineHeight: 19 },
});
