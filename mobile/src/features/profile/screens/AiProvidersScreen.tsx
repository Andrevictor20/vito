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
import { useTheme } from '../../../context/ThemeContext';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { api } from '../../../services/api';
import { mergeProvidersWithCatalog } from '../../../services/ai/aiProviderCatalog';
import { dataSync } from '../../../services/dataSync';
import { v6Radii } from '../../../theme/tokens';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import type { UserAIProvider } from '../../../types/aiProviders';
import { AiProviderLogo } from '../components/ai/AiProviderLogo';
import { AiProviderSheet } from '../components/ai/AiProviderSheet';

type FilterTab = 'Todas' | 'Conectados' | 'Disponíveis';
const FILTER_TAB_OPTIONS: ReadonlyArray<{ key: FilterTab; label: string }> = [
  { key: 'Todas', label: 'Todas' },
  { key: 'Conectados', label: 'Conectados' },
  { key: 'Disponíveis', label: 'Disponíveis' },
];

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
        accessibilityRole="button"
        accessibilityLabel={`${formatProviderName(p.name)}: ${p.fixed ? 'Padrão' : isOk ? 'Conectado' : isInvalid ? 'Chave inválida' : 'Conectar'}`}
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
              borderColor: isInvalid ? colors.red : isOk ? colors.acc : colors.line,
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
        <View style={[styles.searchBox, { backgroundColor: colors.surfaceContainer }]}>
          <ProtoUiIcon name="search" size={18} color={colors.muted} />
          <TextInput
            style={[styles.searchInput, { color: colors.ink }]}
            placeholder="Buscar provedores ou modelos"
            placeholderTextColor={colors.muted}
            value={query}
            onChangeText={setQuery}
            accessibilityLabel="Buscar provedores ou modelos"
          />
          {!!query && (
            <TouchableOpacity onPress={() => setQuery('')} accessibilityLabel="Limpar busca">
              <ProtoUiIcon name="close" size={16} color={colors.muted} />
            </TouchableOpacity>
          )}
        </View>

        <VitoOrgControl<FilterTab>
          variant="underline"
          options={FILTER_TAB_OPTIONS}
          value={filterTab}
          onChange={setFilterTab}
          style={styles.orgControl}
        />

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
                <View style={styles.listCard}>
                  {activeProviders.map(renderProviderRow)}
                </View>
              </>
            )}

            {availableProviders.length > 0 && (
              <>
                <View style={styles.secHeader}>
                  <Text style={[styles.secTitle, { color: colors.muted }]}>Com chave própria</Text>
                  <Text style={[styles.secCount, { color: colors.muted }]}>{availableProviders.length}</Text>
                </View>
                <View style={styles.listCard}>
                  {availableProviders.map(renderProviderRow)}
                </View>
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
  titleParityAnchor: { fontFamily: 'Inter_400Regular', fontSize: 26 },
  content: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 48 },
  searchBox: {
    height: 52,
    borderRadius: v6Radii.pill,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16, paddingVertical: 8 },
  orgControl: { marginTop: 10, marginBottom: 4 },
  secHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  secTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600', letterSpacing: 0 },
  secCount: { fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
  listCard: {},
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 2,
    paddingVertical: 14,
  },
  rowText: { flex: 1 },
  rowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600' },
  rowSub: { fontFamily: 'Inter_400Regular', fontSize: 14, marginTop: 2 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: v6Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  emptyText: { fontFamily: 'Inter_400Regular', textAlign: 'center', marginTop: 32, fontSize: 14 },
  toast: {
    position: 'absolute',
    bottom: 24,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: v6Radii.pill,
  },
  toastText: { fontFamily: 'Inter_500Medium', fontSize: 13 },
});
