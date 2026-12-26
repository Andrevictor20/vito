import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { ApiClient } from '../../../services/api/client';
import { FeedCard } from '../components/FeedCard';
import { FeedPreferencesSheet } from '../components/FeedPreferencesSheet';
import { useFeed } from '../hooks/useFeed';
import { FEED_FILTERS, FeedItem } from '../types/feed';

export interface FeedScreenProps {
  client: ApiClient;
  onBack?: () => void;
  onOpenChat?: (conversationId: string, injectedPrompt: string) => void;
}

export function FeedScreen({ client, onBack, onOpenChat }: FeedScreenProps) {
  const {
    filter,
    setFilter,
    items,
    preferences,
    loading,
    banner,
    clearBanner,
    reload,
    loadPreferences,
    handleCalibrate,
    handleFeedback,
    handleSnooze,
    handlePromote,
    handleDiscuss,
    handleToggleTopicMute,
  } = useFeed(client, 'para_voce');

  const [instruction, setInstruction] = useState('');
  const [prefsOpen, setPrefsOpen] = useState(false);

  const submitCalibration = async () => {
    const val = instruction.trim();
    if (!val) return;
    setInstruction('');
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
    await onDiscuss(item);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topRow}>
        {onBack && (
          <TouchableOpacity onPress={onBack} style={styles.backBtn} accessibilityLabel="Voltar">
            <ProtoUiIcon name="chevronLeft" size={22} color="#18181B" />
          </TouchableOpacity>
        )}
        <Text style={styles.heading}>Feed do Vito</Text>
      </View>

      <View style={styles.calibrateRow}>
        <TextInput
          style={styles.calibrateInput}
          placeholder="Ajuste seu feed ou diga o que acompanhar..."
          placeholderTextColor="#71717A"
          value={instruction}
          onChangeText={setInstruction}
          onSubmitEditing={() => void submitCalibration()}
          returnKeyType="send"
        />
        <TouchableOpacity
          style={styles.prefsBtn}
          onPress={() => void openPrefs()}
          accessibilityLabel="Preferências do feed"
        >
          <ProtoUiIcon name="settings" size={18} color="#18181B" />
        </TouchableOpacity>
      </View>

      <View style={styles.chipsRow}>
        {FEED_FILTERS.map((f) => {
          const active = f.key === filter;
          return (
            <TouchableOpacity
              key={f.key}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setFilter(f.key)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {banner && (
        <TouchableOpacity style={styles.banner} onPress={clearBanner}>
          <Text style={styles.bannerText}>{banner}</Text>
        </TouchableOpacity>
      )}

      <FlatList
        data={items}
        keyExtractor={(it) => it.id}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}
        renderItem={({ item }) => (
          <FeedCard
            item={item}
            onPrimaryAction={(it) => void onPrimary(it)}
            onDiscuss={(it) => void onDiscuss(it)}
            onLike={(id) => void handleFeedback(id, 'liked')}
            onMute={(id) => void handleFeedback(id, 'muted')}
            onSnooze={(id, dur) => void handleSnooze(id, dur)}
          />
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.emptyState} color="#18181B" />
          ) : (
            <Text style={styles.emptyText}>
              Nada pendente por aqui. Seu Feed está calmo e calibrado.
            </Text>
          )
        }
      />

      <FeedPreferencesSheet
        visible={prefsOpen}
        preferences={preferences}
        onClose={() => setPrefsOpen(false)}
        onToggleMute={(topic, muted) => void handleToggleTopicMute(topic, muted)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F7F8' },
  topRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 6, gap: 6 },
  backBtn: { padding: 4, marginLeft: -4 },
  heading: { fontSize: 26, fontWeight: '700', color: '#18181B' },
  calibrateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
  },
  calibrateInput: { flex: 1, fontSize: 14, color: '#18181B', paddingVertical: 2 },
  prefsBtn: { padding: 4 },
  chipsRow: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  chip: { backgroundColor: '#EFEFF1', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  chipActive: { backgroundColor: '#18181B' },
  chipText: { fontSize: 13, fontWeight: '500', color: '#3F3F46' },
  chipTextActive: { color: '#FFFFFF' },
  banner: {
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: '#18181B',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  bannerText: { color: '#FFFFFF', fontSize: 13 },
  listContent: { paddingHorizontal: 16, paddingBottom: 28 },
  emptyState: { marginTop: 40 },
  emptyText: { textAlign: 'center', color: '#71717A', fontSize: 14, marginTop: 48, paddingHorizontal: 24 },
});
