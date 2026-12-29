import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HeaderRoundButton, SubScreenHeader } from '../../../components/common/Header';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { api } from '../../../services/api';
import { v6Radii } from '../../../theme/tokens';
import { PressableScale } from '../../../theme/vitoMotion';
import { MemoriesApi, MemoriesResponse } from '../services/memoriesApi';
import { ResetMemoriesSheet } from '../components/ResetMemoriesSheet';
import {
  formatMemoryCategory,
  formatMemoryChannel,
  formatMemoryTitle,
} from '../utils/memoryFormatters';

type MemTab = 'themes' | 'episodes' | 'facts';

export const MemoryScreen: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const navigation = useNavigation();
  const [data, setData] = useState<MemoriesResponse>({ themes: [], episodes: [], facts: [] });
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<MemTab>('themes');
  const [addOpen, setAddOpen] = useState(false);
  const [factCat, setFactCat] = useState('Preferência');
  const [factText, setFactText] = useState('');
  const [toast, setToast] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');

  const memoriesClient = new MemoriesApi(api);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((p) => (p === msg ? '' : p)), 2400);
  };

  const fetchMemories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await memoriesClient.listMemories();
      setData(res || { themes: [], episodes: [], facts: [] });
    } catch {
      setData({ themes: [], episodes: [], facts: [] });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMemories();
  }, [fetchMemories]);

  const handleDeleteTheme = async (slug: string) => {
    const prevThemes = data.themes;
    setData((prev) => ({ ...prev, themes: prev.themes.filter((t) => t.theme_slug !== slug) }));
    try {
      await memoriesClient.deleteThematicSummary(slug);
      showToast('Memória removida');
    } catch {
      setData((prev) => ({ ...prev, themes: prevThemes }));
      showToast('Falha ao remover memória');
    }
  };

  const handleDeleteEpisode = async (id: string) => {
    const prevEpisodes = data.episodes;
    setData((prev) => ({ ...prev, episodes: prev.episodes.filter((e) => e.id !== id) }));
    try {
      await memoriesClient.deleteEpisode(id);
      showToast('Memória removida');
    } catch {
      setData((prev) => ({ ...prev, episodes: prevEpisodes }));
      showToast('Falha ao remover memória');
    }
  };

  const handleDeleteFact = async (id: string) => {
    const prevFacts = data.facts;
    setData((prev) => ({ ...prev, facts: prev.facts.filter((f) => f.id !== id) }));
    try {
      await memoriesClient.deleteFact(id);
      showToast('Memória removida');
    } catch {
      setData((prev) => ({ ...prev, facts: prevFacts }));
      showToast('Falha ao remover fato');
    }
  };

  const handleSaveFact = async () => {
    const content = factText.trim();
    if (!content) return;
    const category = factCat.trim() || 'Preferência';
    const tempId = `f_${Date.now()}`;
    const optimisticFact = {
      id: tempId,
      user_id: 'me',
      category,
      content,
      source: 'manual',
      confidence: 1,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setData((prev) => ({ ...prev, facts: [optimisticFact, ...prev.facts] }));
    setTab('facts');
    setFactText('');
    setAddOpen(false);
    try {
      const saved = await api.request<typeof optimisticFact>('/api/v1/memories/facts', {
        method: 'POST',
        body: JSON.stringify({ category, content }),
      });
      if (saved?.id) {
        setData((prev) => ({
          ...prev,
          facts: prev.facts.map((f) => (f.id === tempId ? { ...optimisticFact, ...saved } : f)),
        }));
      }
      showToast('Fato salvo na memória do Vito');
    } catch {
      setData((prev) => ({ ...prev, facts: prev.facts.filter((f) => f.id !== tempId) }));
      showToast('Falha ao salvar fato');
    }
  };

  const handleResetMemories = async (confirmation: string, includeLearnedRules: boolean) => {
    setResetLoading(true);
    setResetError('');
    try {
      await memoriesClient.resetAllMemories(confirmation, { includeLearnedRules });
      setData({ themes: [], episodes: [], facts: [] });
      setResetOpen(false);
      showToast('Memórias resetadas');
    } catch {
      setResetError('Não foi possível resetar suas memórias agora. Tente novamente.');
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <SubScreenHeader
        title="Memória do Vito"
        subtitle="O que ele lembra de você · tudo editável"
        onPressBack={() => navigation.goBack()}
        rightAction={
          <HeaderRoundButton
            icon="add"
            onPress={() => setAddOpen(true)}
            accessibilityLabel="Adicionar fato ou preferência"
            variant="primary"
            size={22}
          />
        }
      />

      <View style={[styles.segWrap, getCenteredContentStyle(layout)]}>
        <VitoOrgControl<MemTab>
          variant="segmented"
          options={[
            { key: 'themes', label: 'Temas' },
            { key: 'episodes', label: 'Episódios' },
            { key: 'facts', label: 'Fatos' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      <ScrollView contentContainerStyle={[styles.content, getCenteredContentStyle(layout)]}>
        {loading ? (
          <ActivityIndicator style={{ marginTop: 32 }} color={colors.ink} />
        ) : tab === 'themes' ? (
          data.themes.length === 0 ? (
            <Text style={[styles.empty, { color: colors.muted }]}>
              Nenhum resumo temático consolidado ainda.
            </Text>
          ) : (
            data.themes.map((t) => (
              <View key={t.id} style={[styles.card, { borderBottomColor: colors.hairline }]}>
                <View style={styles.cardHd}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>
                    {formatMemoryTitle(t.theme_title)}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleDeleteTheme(t.theme_slug)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remover tema ${t.theme_title}`}
                  >
                    <ProtoUiIcon name="delete-outline" size={20} color={colors.muted} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.cardBody, { color: colors.muted }]}>{t.consolidated_summary}</Text>
                <Text style={[styles.pillText, { color: colors.muted }]}>
                  {t.fact_count} {t.fact_count === 1 ? 'fato' : 'fatos'} · {t.episode_count} {t.episode_count === 1 ? 'episódio' : 'episódios'}
                </Text>
              </View>
            ))
          )
        ) : tab === 'episodes' ? (
          data.episodes.length === 0 ? (
            <Text style={[styles.empty, { color: colors.muted }]}>
              Nenhum episódio registrado ainda.
            </Text>
          ) : (
            data.episodes.map((ep) => (
              <View key={ep.id} style={[styles.card, { borderBottomColor: colors.hairline }]}>
                <View style={styles.cardHd}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>
                    {formatMemoryTitle(ep.title)}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleDeleteEpisode(ep.id)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remover episódio ${ep.title}`}
                  >
                    <ProtoUiIcon name="delete-outline" size={20} color={colors.muted} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.cardBody, { color: colors.muted }]}>{ep.narrative_summary}</Text>
                <View style={styles.metaRow}>
                  <Text style={[styles.pillText, { color: colors.muted }]}>
                    Canal: {formatMemoryChannel(ep.channel)}
                  </Text>
                  <Text style={[styles.pillText, { color: colors.muted }]}>
                    Importância: {ep.importance}/5
                  </Text>
                </View>
              </View>
            ))
          )
        ) : data.facts.length === 0 ? (
          <Text style={[styles.empty, { color: colors.muted }]}>
            Nenhum fato aprendido ainda.
          </Text>
        ) : (
          data.facts.map((f) => (
            <View key={f.id} style={[styles.factCard, { borderBottomColor: colors.hairline }]}>
              <View style={styles.factCol}>
                <Text style={[styles.factCat, { color: colors.blue }]}>
                  {formatMemoryCategory(f.category)}
                </Text>
                <Text style={[styles.factText, { color: colors.ink }]}>{f.content}</Text>
              </View>
              <TouchableOpacity
                onPress={() => handleDeleteFact(f.id)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Remover fato ${f.content}`}
              >
                <ProtoUiIcon name="delete-outline" size={20} color={colors.muted} />
              </TouchableOpacity>
            </View>
          ))
        )}

        <View style={[styles.linksGroup, { marginTop: 22, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline }]}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Regras aprendidas e o que o Vito fez"
            onPress={() => (navigation as unknown as { navigate: (r: string) => void }).navigate('vitoMemory')}
            style={styles.linkRow}
            activeOpacity={0.7}
          >
            <Text style={[styles.linkText, { color: colors.ink }]}>
              Regras aprendidas & O que o Vito fez
            </Text>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </TouchableOpacity>
          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Conexões de Agentes (MCP)"
            onPress={() => (navigation as unknown as { navigate: (r: string) => void }).navigate('mcpAccess')}
            style={styles.linkRow}
            activeOpacity={0.7}
          >
            <Text style={[styles.linkText, { color: colors.ink }]}>
              Conexões de Agentes (MCP)
            </Text>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.resetBtn, { borderColor: colors.hairline }]}
          onPress={() => {
            setResetError('');
            setResetOpen(true);
          }}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Resetar memórias"
        >
          <Text style={[styles.resetBtnText, { color: colors.danger }]}>Resetar memórias</Text>
        </TouchableOpacity>
      </ScrollView>

      <VitoSheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        title="Novo fato ou preferência"
        subtitle="O Vito passa a considerar em todas as conversas"
      >
        <View style={styles.sheetBody}>
          <Text style={[styles.fieldLabel, { color: colors.ink }]}>Categoria</Text>
          <TextInput
            style={[styles.input, { backgroundColor: 'transparent', borderColor: colors.hairline, color: colors.ink }]}
            value={factCat}
            onChangeText={setFactCat}
          />
          <Text style={[styles.fieldLabel, { color: colors.ink, marginTop: 12 }]}>
            O que o Vito deve lembrar?
          </Text>
          <TextInput
            style={[styles.input, { backgroundColor: 'transparent', borderColor: colors.hairline, color: colors.ink }]}
            value={factText}
            onChangeText={setFactText}
            placeholder="Ex.: Não marcar reuniões às sextas depois das 16h"
            placeholderTextColor={colors.muted}
          />
          <PressableScale
            style={[styles.saveBtn, { backgroundColor: colors.ink }]}
            onPress={handleSaveFact}
            accessibilityRole="button"
          >
            <Text style={[styles.saveBtnText, { color: colors.bg }]}>Salvar na memória</Text>
          </PressableScale>
        </View>
      </VitoSheet>

      <ResetMemoriesSheet
        visible={resetOpen}
        onClose={() => {
          setResetOpen(false);
          setResetError('');
        }}
        onConfirm={handleResetMemories}
        loading={resetLoading}
        error={resetError}
      />

      {!!toast && (
        <View style={[styles.toast, { backgroundColor: colors.ink }]}>
          <Text style={[styles.toastText, { color: colors.bg }]}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, position: 'relative' },
  segWrap: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4, gap: 12 },
  linksGroup: { backgroundColor: 'transparent' },
  linkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 0, paddingVertical: 14, minHeight: 52 },
  linkText: { fontFamily: 'Inter_600SemiBold', fontSize: 15.5, fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 0 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 60 },
  card: { paddingHorizontal: 2, paddingVertical: 15, borderBottomWidth: StyleSheet.hairlineWidth, gap: 6 },
  cardHd: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  cardTitle: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600' },
  cardBody: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20 },
  metaRow: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  pillText: { fontFamily: 'Inter_500Medium', fontSize: 12.5 },
  factCard: { paddingHorizontal: 2, paddingVertical: 15, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 12 },
  factCol: { flex: 1, gap: 3 },
  factCat: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5 },
  factText: { fontFamily: 'Inter_600SemiBold', fontSize: 15.5, fontWeight: '600', lineHeight: 21 },
  empty: { fontFamily: 'Inter_400Regular', textAlign: 'center', marginTop: 32, fontSize: 14 },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 24 },
  fieldLabel: { fontFamily: 'Inter_500Medium', fontSize: 12.5, marginBottom: 6 },
  input: { height: 46, borderRadius: v6Radii.md, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 14.5 },
  saveBtn: { height: 46, borderRadius: v6Radii.pill, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  saveBtnText: { fontFamily: 'Inter_500Medium', fontSize: 14.5 },
  toast: { position: 'absolute', bottom: 24, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: v6Radii.pill },
  toastText: { fontFamily: 'Inter_500Medium', fontSize: 13 },
  resetBtn: { marginTop: 28, height: 44, borderRadius: v6Radii.pill, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  resetBtnText: { fontFamily: 'Inter_500Medium', fontSize: 13.5, fontWeight: '500' },
});
