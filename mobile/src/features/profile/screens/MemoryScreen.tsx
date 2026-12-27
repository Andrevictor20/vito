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
import { AmbientGlassWash, LiquidSegmentedControl, VitoGlassSurface } from '../../../components/glass';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { api } from '../../../services/api';
import { PressableScale } from '../../../theme/vitoMotion';
import { MemoriesApi, MemoriesResponse } from '../services/memoriesApi';

type MemTab = 'themes' | 'episodes' | 'facts';

const MEMORY_CATEGORY_MAP: Record<string, string> = {
  FINANCE: 'Finanças',
  FINANCAS: 'Finanças',
  APP_FEATURES: 'Recursos do app',
  USER_ROUTINE: 'Rotina',
  ROUTINE: 'Rotina',
  TECHNOLOGY: 'Tecnologia',
  TECH: 'Tecnologia',
  WORK: 'Trabalho',
  PERSONAL: 'Pessoal',
  HEALTH: 'Saúde',
  PREFERENCE: 'Preferências',
  PREFERENCES: 'Preferências',
  CONTACT: 'Contatos',
  CONTACTS: 'Contatos',
  TRAVEL: 'Viagens',
  STUDY: 'Estudos',
  SHOPPING: 'Compras',
  FAMILY: 'Família',
  GOALS: 'Metas',
  GENERAL: 'Geral',
  PRODUCTIVITY: 'Produtividade',
  CALENDAR: 'Agenda',
  TASKS: 'Tarefas',
};

const MEMORY_CHANNEL_MAP: Record<string, string> = {
  app: 'Aplicativo',
  app_mobile: 'Aplicativo',
  mobile: 'Aplicativo',
  whatsapp: 'WhatsApp',
  voice: 'Voz',
  web: 'Web',
  telegram: 'Telegram',
  bot: 'Rotina',
};

function formatMemoryCategory(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return 'Geral';
  const upper = clean.toUpperCase().replace(/[\s-]+/g, '_');
  if (MEMORY_CATEGORY_MAP[upper]) return MEMORY_CATEGORY_MAP[upper];
  const spaced = clean.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

function formatMemoryChannel(raw?: string): string {
  const clean = (raw || '').trim().toLowerCase();
  if (!clean) return 'Conversa';
  if (MEMORY_CHANNEL_MAP[clean]) return MEMORY_CHANNEL_MAP[clean];
  return formatMemoryCategory(raw);
}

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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <AmbientGlassWash />
      <SubScreenHeader
        title="Memória do Vito"
        subtitle="O que o Vito sabe sobre mim"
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
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => (navigation as any).navigate('vitoMemory')}
          style={{
            marginBottom: 10,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.line,
            backgroundColor: colors.surf,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Text style={{ color: colors.ink, fontSize: 13, fontWeight: '600' }}>
            Regras aprendidas & O que o Vito fez
          </Text>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => (navigation as unknown as { navigate: (r: string) => void }).navigate('mcpAccess')}
          style={{
            marginBottom: 10,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.line,
            backgroundColor: colors.surf,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Text style={{ color: colors.ink, fontSize: 13, fontWeight: '600' }}>
            Conexões de Agentes (MCP)
          </Text>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </TouchableOpacity>
        <LiquidSegmentedControl
          size="sm"
          value={tab}
          onChange={(id) => setTab(id as MemTab)}
          options={[
            { id: 'themes', label: `Temas (${data.themes.length})` },
            { id: 'episodes', label: `Episódios (${data.episodes.length})` },
            { id: 'facts', label: `Fatos (${data.facts.length})` },
          ]}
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
              <VitoGlassSurface key={t.id} variant="card" borderRadius={20} style={styles.card}>
                <View style={styles.cardHd}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>
                    {t.theme_title?.includes('_')
                      ? formatMemoryCategory(t.theme_title)
                      : t.theme_title}
                  </Text>
                  <TouchableOpacity onPress={() => handleDeleteTheme(t.theme_slug)} hitSlop={8}>
                    <ProtoUiIcon name="delete-outline" size={20} color={colors.muted} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.cardBody, { color: colors.muted }]}>{t.consolidated_summary}</Text>
                <VitoGlassSurface variant="chip" borderRadius={999} style={styles.pill}>
                  <Text style={[styles.pillText, { color: colors.ink }]}>
                    {t.fact_count} fatos · {t.episode_count} episódios
                  </Text>
                </VitoGlassSurface>
              </VitoGlassSurface>
            ))
          )
        ) : tab === 'episodes' ? (
          data.episodes.length === 0 ? (
            <Text style={[styles.empty, { color: colors.muted }]}>
              Nenhum episódio registrado ainda.
            </Text>
          ) : (
            data.episodes.map((ep) => (
              <VitoGlassSurface key={ep.id} variant="card" borderRadius={20} style={styles.card}>
                <View style={styles.cardHd}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>
                    {ep.title?.includes('_') ? formatMemoryCategory(ep.title) : ep.title}
                  </Text>
                  <TouchableOpacity onPress={() => handleDeleteEpisode(ep.id)} hitSlop={8}>
                    <ProtoUiIcon name="delete-outline" size={20} color={colors.muted} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.cardBody, { color: colors.muted }]}>{ep.narrative_summary}</Text>
                <View style={styles.metaRow}>
                  <VitoGlassSurface variant="chip" borderRadius={999} style={styles.pill}>
                    <Text style={[styles.pillText, { color: colors.ink }]}>
                      Canal: {formatMemoryChannel(ep.channel)}
                    </Text>
                  </VitoGlassSurface>
                  <VitoGlassSurface variant="chip" borderRadius={999} style={styles.pill}>
                    <Text style={[styles.pillText, { color: colors.ink }]}>Importância: {ep.importance}/5</Text>
                  </VitoGlassSurface>
                </View>
              </VitoGlassSurface>
            ))
          )
        ) : data.facts.length === 0 ? (
          <Text style={[styles.empty, { color: colors.muted }]}>
            Nenhum fato aprendido ainda.
          </Text>
        ) : (
          data.facts.map((f) => (
            <VitoGlassSurface key={f.id} variant="card" borderRadius={20} style={styles.factCard}>
              <View style={styles.factCol}>
                <Text style={[styles.factCat, { color: colors.blue }]}>
                  {formatMemoryCategory(f.category)}
                </Text>
                <Text style={[styles.factText, { color: colors.ink }]}>{f.content}</Text>
              </View>
              <TouchableOpacity onPress={() => handleDeleteFact(f.id)} hitSlop={8}>
                <ProtoUiIcon name="delete-outline" size={20} color={colors.muted} />
              </TouchableOpacity>
            </VitoGlassSurface>
          ))
        )}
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
            style={[styles.input, { backgroundColor: colors.surf, borderColor: colors.line, color: colors.ink }]}
            value={factCat}
            onChangeText={setFactCat}
          />
          <Text style={[styles.fieldLabel, { color: colors.ink, marginTop: 12 }]}>
            O que o Vito deve lembrar?
          </Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.surf, borderColor: colors.line, color: colors.ink }]}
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
  segWrap: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 4 },
  content: { padding: 20, paddingBottom: 60, gap: 10 },
  card: { padding: 16, gap: 8 },
  cardHd: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  cardTitle: { flex: 1, fontFamily: 'Geist_600SemiBold', fontSize: 15 },
  cardBody: { fontFamily: 'Geist', fontSize: 13.5, lineHeight: 19 },
  metaRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontFamily: 'Geist_500Medium', fontSize: 12 },
  factCard: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  factCol: { flex: 1, gap: 3 },
  factCat: { fontFamily: 'Geist_600SemiBold', fontSize: 11.5 },
  factText: { fontFamily: 'Geist', fontSize: 14, fontWeight: '500', lineHeight: 19 },
  empty: { textAlign: 'center', marginTop: 32, fontSize: 14 },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 24 },
  fieldLabel: { fontFamily: 'Geist_600SemiBold', fontSize: 12.5, marginBottom: 6 },
  input: { height: 46, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, fontSize: 14.5 },
  saveBtn: { height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  saveBtnText: { fontFamily: 'Geist_600SemiBold', fontSize: 14.5 },
  toast: { position: 'absolute', bottom: 24, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  toastText: { fontFamily: 'Geist_600SemiBold', fontSize: 13 },
});
