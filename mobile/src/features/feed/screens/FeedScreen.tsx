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
import { useTheme } from '../../../context/ThemeContext';
import { AmbientGlassWash, VitoGlassSurface } from '../../../components/glass';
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
  const { colors } = useTheme();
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
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.page }]} edges={['top']}>
      <AmbientGlassWash />
      <View style={styles.topRow}>
        {onBack && (
          <VitoGlassSurface variant="chip" borderRadius={999}>
            <TouchableOpacity
              onPress={onBack}
              style={styles.backBtn}
              accessibilityLabel="Voltar"
            >
              <ProtoUiIcon name="chevron-left" size={20} color={colors.ink} />
            </TouchableOpacity>
          </VitoGlassSurface>
        )}
        <View style={styles.titleCol}>
          <Text style={[styles.heading, { color: colors.ink }]}>Feed do Vito</Text>
          <Text style={[styles.subheading, { color: colors.muted }]}>Curadoria, sinais e ideias</Text>
        </View>
        <VitoGlassSurface variant="chip" borderRadius={999}>
          <TouchableOpacity
            style={styles.prefsBtn}
            onPress={() => void openPrefs()}
            accessibilityLabel="Preferências do feed"
          >
            <ProtoUiIcon name="tune" size={18} color={colors.ink} />
          </TouchableOpacity>
        </VitoGlassSurface>
      </View>

      <VitoGlassSurface variant="chip" borderRadius={999} style={styles.calibrateRow}>
        <ProtoUiIcon name="auto-awesome" size={16} color={colors.blue} />
        <TextInput
          style={[styles.calibrateInput, { color: colors.ink }]}
          placeholder="Ajuste seu feed ou diga o que acompanhar..."
          placeholderTextColor={colors.muted}
          value={instruction}
          onChangeText={setInstruction}
          onSubmitEditing={() => void submitCalibration()}
          returnKeyType="send"
        />
      </VitoGlassSurface>

      <View style={styles.chipsRow}>
        {FEED_FILTERS.map((f) => {
          const active = f.key === filter;
          return (
            <TouchableOpacity
              key={f.key}
              style={[
                styles.chip,
                { backgroundColor: active ? colors.blue : colors.bg },
              ]}
              onPress={() => setFilter(f.key)}
            >
              <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.ink }]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {banner && (
        <TouchableOpacity style={[styles.banner, { backgroundColor: colors.blue }]} onPress={clearBanner}>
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
            <ActivityIndicator style={styles.emptyState} color={colors.blue} />
          ) : (
            <VitoGlassSurface variant="card" borderRadius={22} style={[styles.emptyCard, { backgroundColor: colors.bg }]}>
              <View style={[styles.emptyIcon, { backgroundColor: colors.blueBg }]}>
                <ProtoUiIcon name="auto-awesome" size={20} color={colors.blue} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>Seu feed está em dia</Text>
              <Text style={[styles.emptyText, { color: colors.muted }]}>
                Nada pendente por aqui. Diga acima o que quer acompanhar para calibrar.
              </Text>
            </VitoGlassSurface>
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
  safe: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4, gap: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  titleCol: { flex: 1 },
  heading: { fontSize: 24, fontWeight: '700', letterSpacing: -0.3 },
  subheading: { fontSize: 12, marginTop: 1 },
  calibrateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  calibrateInput: { flex: 1, fontSize: 14, paddingVertical: 2 },
  prefsBtn: { width: 38, height: 38, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  chipsRow: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 15, paddingVertical: 8 },
  chipText: { fontSize: 13, fontWeight: '600' },
  banner: {
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bannerText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  listContent: { paddingHorizontal: 16, paddingBottom: 32 },
  emptyState: { marginTop: 40 },
  emptyCard: { marginTop: 24, padding: 24, alignItems: 'center', gap: 8 },
  emptyIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptyText: { textAlign: 'center', fontSize: 13, lineHeight: 19 },
});
