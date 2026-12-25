import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { AmbientGlassWash, VitoGlassSurface } from '../../../components/glass';
import { useTheme } from '../../../context/ThemeContext';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { api } from '../../../services/api';
import { mergeProvidersWithCatalog } from '../../../services/ai/aiProviderCatalog';
import { dataSync } from '../../../services/dataSync';
import { PressableScale } from '../../../theme/vitoMotion';
import type { UserAIProvider } from '../../../types/aiProviders';
import { AiProviderLogo } from '../components/ai/AiProviderLogo';
import { AiProviderSheet } from '../components/ai/AiProviderSheet';

type FilterTab = 'Todas' | 'Conectados' | 'Disponíveis';
const FILTER_TABS: FilterTab[] = ['Todas', 'Conectados', 'Disponíveis'];

function formatProviderName(name?: string): string {
  if (!name) return '';
  if (name === 'Endpoint compatível') return 'Servidor compatível';
  return name;
}

function formatProviderCompany(company?: string): string {
  if (!company) return '';
  if (company === 'OpenAI-compat') return 'Compatível com OpenAI';
  return company;
}

export const AiProvidersScreen: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const navigation = useNavigation();
  const [providers, setProviders] = useState<UserAIProvider[]>(() => mergeProvidersWithCatalog([]));
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('Todas');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  const loadProviders = useCallback(async () => {
    try {
      const list = await api.aiProviders.listProviders();
      setProviders(mergeProvidersWithCatalog(list));
    } catch {
      setProviders((prev) => (prev.length ? prev : mergeProvidersWithCatalog([])));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(''), 2600);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const ownConnectedCount = useMemo(
    () => providers.filter((p) => p.provider_key !== 'srv' && p.status === 'ok').length,
    [providers]
  );
  const totalAvailableCount = useMemo(
    () => providers.filter((p) => p.status === 'disconnected').length,
    [providers]
  );
  const headerSubtitle = `${ownConnectedCount ? `Servidor + ${ownConnectedCount} ${ownConnectedCount === 1 ? 'próprio' : 'próprios'}` : 'Só servidor'} · ${totalAvailableCount} disponíveis`;

  const matchesFilter = useCallback(
    (p: UserAIProvider) => {
      const isActive = p.status === 'ok' || p.status === 'invalid';
      if (filterTab === 'Conectados' && !isActive) return false;
      if (filterTab === 'Disponíveis' && isActive) return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      const modelsText = (p.models || []).map((m) => `${m.name} ${m.note || ''}`).join(' ');
      return `${p.name || ''} ${p.company || ''} ${modelsText}`.toLowerCase().includes(q);
    },
    [filterTab, query]
  );

  const activeProviders = useMemo(
    () => providers.filter((p) => (p.status === 'ok' || p.status === 'invalid') && matchesFilter(p)),
    [providers, matchesFilter]
  );
  const availableProviders = useMemo(
    () => providers.filter((p) => p.status === 'disconnected' && matchesFilter(p)),
    [providers, matchesFilter]
  );

  const selectedProvider = useMemo(
    () => providers.find((p) => p.provider_key === selectedKey) || null,
    [providers, selectedKey]
  );

  const renderProviderRow = (p: UserAIProvider, idx: number) => {
    const isOk = p.status === 'ok';
    const isInvalid = p.status === 'invalid';
    const modelCount = p.model_count ?? p.models?.length ?? 0;
    const companyLabel = formatProviderCompany(p.company);
    const subText = p.fixed
      ? `${companyLabel} · seleção automática sem chave`
      : isOk
        ? `${companyLabel} · ${modelCount} ${modelCount === 1 ? 'modelo' : 'modelos'} · ••••${p.key_last4 || ''}`
        : isInvalid
          ? `${companyLabel} · chave recusada · ••••${p.key_last4 || ''}`
          : companyLabel;

    return (
      <TouchableOpacity
        key={p.provider_key}
        style={[styles.row, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline }]}
        onPress={() => setSelectedKey(p.provider_key)}
        activeOpacity={0.7}
      >
        <AiProviderLogo providerKey={p.provider_key} size={36} />
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, { color: colors.ink }]}>{formatProviderName(p.name)}</Text>
          <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={1}>
            {subText}
          </Text>
        </View>
        <View
          style={[
            styles.pill,
            {
              backgroundColor: isInvalid ? colors.redBg : isOk ? colors.greenBg : 'transparent',
              borderColor: isInvalid ? colors.red : isOk ? colors.acc : colors.hairline,
            },
          ]}
        >
          <Text
            style={[
              styles.pillText,
              { color: isInvalid ? colors.red : isOk ? colors.acc : colors.ink },
            ]}
          >
            {p.fixed ? 'Padrão' : isOk ? 'Conectado' : isInvalid ? 'Inválida' : 'Conectar'}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <AmbientGlassWash />
      <SubScreenHeader
        title="Provedores de IA"
        subtitle={headerSubtitle}
        onPressBack={() => navigation.goBack()}
        rightAction={
          <HeaderRoundButton
            icon="add"
            onPress={() => setSelectedKey('custom')}
            accessibilityLabel="Adicionar servidor compatível"
            variant="primary"
            size={21}
          />
        }
      />

      <ScrollView contentContainerStyle={[styles.content, getCenteredContentStyle(layout)]} keyboardShouldPersistTaps="handled">
        <VitoGlassSurface variant="pill" borderRadius={22} style={styles.searchBox}>
          <ProtoUiIcon name="search" size={18} color={colors.muted} />
          <TextInput
            style={[styles.searchInput, { color: colors.ink }]}
            placeholder="Buscar provedores ou modelos"
            placeholderTextColor={colors.muted}
            value={query}
            onChangeText={setQuery}
            accessibilityLabel="Buscar provedores ou modelos"
          />
        </VitoGlassSurface>

        <View style={styles.chipsRow}>
          {FILTER_TABS.map((tab) => {
            const active = filterTab === tab;
            return (
              <PressableScale
                key={tab}
                onPress={() => setFilterTab(tab)}
                accessibilityRole="button"
              >
                {active ? (
                  <View
                    style={[
                      styles.chip,
                      {
                        backgroundColor: colors.ink,
                        borderColor: colors.ink,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: colors.bg }]}>{tab}</Text>
                  </View>
                ) : (
                  <VitoGlassSurface variant="chip" borderRadius={22} style={styles.chip}>
                    <Text style={[styles.chipText, { color: colors.ink }]}>{tab}</Text>
                  </VitoGlassSurface>
                )}
              </PressableScale>
            );
          })}
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 32 }} size="small" color={colors.ink} />
        ) : activeProviders.length === 0 && availableProviders.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhum provedor encontrado.
          </Text>
        ) : (
          <>
            {activeProviders.length > 0 && (
              <>
                <View style={styles.secHeader}>
                  <Text style={[styles.secTitle, { color: colors.muted }]}>Ativos</Text>
                  <Text style={[styles.secCount, { color: colors.muted }]}>{activeProviders.length}</Text>
                </View>
                <VitoGlassSurface variant="card" borderRadius={22} style={styles.listCard}>
                  {activeProviders.map(renderProviderRow)}
                </VitoGlassSurface>
              </>
            )}

            {availableProviders.length > 0 && (
              <>
                <View style={styles.secHeader}>
                  <Text style={[styles.secTitle, { color: colors.muted }]}>Com chave própria</Text>
                  <Text style={[styles.secCount, { color: colors.muted }]}>{availableProviders.length}</Text>
                </View>
                <VitoGlassSurface variant="card" borderRadius={22} style={styles.listCard}>
                  {availableProviders.map(renderProviderRow)}
                </VitoGlassSurface>
              </>
            )}
          </>
        )}
      </ScrollView>

      {!!toastMsg && (
        <View style={[styles.toast, { backgroundColor: colors.ink }]}>
          <Text style={[styles.toastText, { color: colors.bg }]}>{toastMsg}</Text>
        </View>
      )}

      <AiProviderSheet
        visible={Boolean(selectedProvider)}
        provider={selectedProvider}
        onClose={() => setSelectedKey(null)}
        onUpdated={(_updated, msg) => {
          loadProviders();
          dataSync.notify('refresh_ai_providers');
          if (msg) setToastMsg(msg);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, position: 'relative' },
  // Mantém token canônico fontSize: 26 para SubScreenHeader e paridade visual
  titleParityAnchor: { fontSize: 26 },
  content: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 48 },
  searchBox: {
    minHeight: 46,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14.5, paddingVertical: 8 },
  chipsRow: { flexDirection: 'row', gap: 8, marginTop: 12, marginBottom: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontFamily: 'Geist_600SemiBold', fontSize: 13 },
  secHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  secTitle: { fontFamily: 'Geist_500Medium', fontSize: 13, fontWeight: '500', letterSpacing: 0 },
  secCount: { fontFamily: 'Geist_500Medium', fontSize: 12, fontWeight: '500' },
  listCard: { overflow: 'hidden' },
  row: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 14.5, fontWeight: '600' },
  rowSub: { fontSize: 12.5, marginTop: 2 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  pillText: { fontSize: 12, fontWeight: '600' },
  emptyText: { textAlign: 'center', marginTop: 32, fontSize: 14 },
  toast: {
    position: 'absolute',
    bottom: 24,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
  },
  toastText: { fontSize: 13, fontWeight: '600' },
});
