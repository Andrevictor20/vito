import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppState,
  Linking,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../icons/ProtoUiIcons';
import { useNavigation } from '@react-navigation/native';
import { HeaderRoundButton, SubScreenHeader } from '../../../components/common/Header';
import { VitoSkeleton } from '../../../components/ui/VitoSkeleton';
import { useTheme } from '../../../context/ThemeContext';
import { navigateToScreen } from '../../../navigation/screensNav';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { api } from '../../../services/api';
import { useProfileAiModel } from '../hooks/useProfileAiModel';
import { AiSection } from '../components/AiSection';
import { ModelPickerSheet } from '../components/ai/ModelPickerSheet';
import {
  EMPTY_COMPOSIO_CATALOG,
  getCachedIntegrationsSnapshot,
  getCachedIntegrationsSnapshotSync,
  invalidateIntegrationsSnapshot,
  refreshIntegrationsSnapshot,
} from '../services/integrationsSummaryStore';
import { GenericConnectSheet } from '../components/GenericConnectSheet';
import { IntegrationDetailSheet, IntegrationSuggestSheet } from '../components/IntegrationDetailSheet';
import { IntegrationsDirectorySections } from '../components/IntegrationsDirectorySections';
import {
  DEFAULT_VAULT_PROVIDERS,
  type ComposioCatalogResponse,
} from './defaultVaultProviders';
import type { IntegrationProviderSpec } from '../../../types';
import { integrationsStyles as styles } from './IntegrationsScreen.styles';
import { CalendarSyncSettingsModal } from '../components/CalendarSyncSettingsModal';
import { GmailConnectModal } from '../components/GmailConnectModal';
import { WhatsAppConnectModal } from '../components/WhatsAppConnectModal';

interface IntegrationItem {
  id: string;
  name: string;
  desc: string;
  category: string;
  icon: ProtoUiIconName;
  color: string;
  connected: boolean;
  actions: string[];
  detailSub?: string;
  logo?: string;
  vaultSpec?: IntegrationProviderSpec;
  composioSlug?: string;
  composioAccountId?: string;
  composioAccounts?: import('./defaultVaultProviders').ComposioAccountSummary[];
}

export const IntegrationsScreen: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const navigation = useNavigation();
  const aiModel = useProfileAiModel();
  const [query, setQuery] = useState('');
  const initialSnap = getCachedIntegrationsSnapshotSync();
  const [calConnected, setCalConnected] = useState(initialSnap?.calConnected ?? false);
  const [waConnected, setWaConnected] = useState(initialSnap?.waConnected ?? false);
  const [activeApp, setActiveApp] = useState<IntegrationItem | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestName, setSuggestName] = useState('');
  const [calModal, setCalModal] = useState(false);
  const [waModal, setWaModal] = useState(false);
  const [vaultProviders, setVaultProviders] = useState<IntegrationProviderSpec[]>(
    initialSnap?.vaultProviders ?? DEFAULT_VAULT_PROVIDERS
  );
  const [composioCatalog, setComposioCatalog] = useState<ComposioCatalogResponse>(
    initialSnap?.composioCatalog ?? EMPTY_COMPOSIO_CATALOG
  );
  const [refreshing, setRefreshing] = useState(false);
  const [mcpServers, setMcpServers] = useState<Array<{ id: string; slug: string; display_name: string; url: string }>>(
    initialSnap?.mcpServers ?? []
  );
  const [vaultSheetProvider, setVaultSheetProvider] = useState<IntegrationProviderSpec | null>(null);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((p) => (p === msg ? '' : p)), 2500);
  };

  const applySnapshot = useCallback((snap: {
    calConnected: boolean;
    waConnected: boolean;
    vaultProviders: IntegrationProviderSpec[];
    composioCatalog: ComposioCatalogResponse;
    mcpServers: Array<{ id: string; slug: string; display_name: string; url: string }>;
  }) => {
    setCalConnected(snap.calConnected);
    setWaConnected(snap.waConnected);
    setComposioCatalog(snap.composioCatalog);
    setVaultProviders(snap.vaultProviders);
    setMcpServers(snap.mcpServers);
  }, []);

  const loadStatuses = useCallback(async (force = false) => {
    setRefreshing(true);
    try {
      const snap = await refreshIntegrationsSnapshot(force);
      applySnapshot(snap);
    } finally {
      setRefreshing(false);
    }
  }, [applySnapshot]);

  useEffect(() => {
    let active = true;
    void getCachedIntegrationsSnapshot().then((cached) => {
      if (active && cached) applySnapshot(cached);
    });
    void loadStatuses();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void loadStatuses(true);
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [applySnapshot, loadStatuses]);

  const hasComposioGCal = useMemo(
    () =>
      Boolean(composioCatalog.configured) &&
      Array.isArray(composioCatalog.items) &&
      composioCatalog.items.some((ci) => ci.slug === 'googlecalendar'),
    [composioCatalog]
  );

  const items = useMemo<IntegrationItem[]>(
    () => [
      ...(hasComposioGCal
        ? []
        : [
            {
              id: 'gcal',
              name: 'Google Agenda',
              desc: 'Eventos e horários livres',
              category: 'Essenciais',
              icon: 'calendar-today' as ProtoUiIconName,
              color: '#0a7cff',
              connected: calConnected,
              detailSub: calConnected ? 'Sincronização ativa' : 'Eventos e horários livres',
              actions: ['Ver horários livres', 'Criar evento'],
            },
          ]),
      {
        id: 'wa',
        name: 'WhatsApp',
        desc: 'Mensagens e avisos',
        category: 'Essenciais',
        icon: 'chat-bubble-outline',
        color: '#0aa55c',
        connected: waConnected,
        detailSub: waConnected ? 'Sessão ativa e pronta' : 'Mensagens e avisos',
        actions: ['Enviar mensagem', 'Avisos no WhatsApp'],
      },
      ...vaultProviders
        .filter((vp) => vp.provider_key !== 'mcp_custom')
        .map((vp): IntegrationItem => ({
          id: vp.provider_key,
          name: vp.display_name,
          desc: vp.description,
          category: 'Essenciais',
          icon: 'extension',
          color: '#2563eb',
          connected: Boolean(vp.connected),
          detailSub: vp.account_label ? `${vp.account_label} · ativo` : vp.description,
          actions: ['Consultar dados', 'Executar pelo Vito'],
          vaultSpec: vp,
        })),
      ...(composioCatalog.configured
        ? composioCatalog.items.map((ci): IntegrationItem => ({
            id: `composio_${ci.slug}`,
            name: ci.display_name,
            desc: ci.description,
            category: ci.category,
            icon: 'extension',
            color: '#2563eb',
            connected: ci.connected,
            detailSub: ci.connected
              ? (ci.account_count || 0) > 1
                ? `${ci.account_count} contas conectadas via Composio`
                : 'Conectado via Composio OAuth'
              : ci.description,
            actions: ['Consultar dados', 'Múltiplas contas', 'Confirmação de ações'],
            logo: ci.logo,
            composioSlug: ci.slug,
            composioAccountId: ci.connected_account_id,
            composioAccounts: ci.accounts || [],
          }))
        : []),
    ],
    [calConnected, waConnected, vaultProviders, composioCatalog, hasComposioGCal]
  );

  const totalConnected = items.filter((i) => i.connected).length;
  const totalAvailable = items.length - totalConnected;

  const handleConnectAction = async (app: IntegrationItem) => {
    setActiveApp(null);
    if (app.composioSlug) {
      if (app.connected && app.composioAccountId) {
        try {
          await api.disconnectComposioApp(app.composioAccountId);
          invalidateIntegrationsSnapshot();
          await loadStatuses(true);
          showToast(`${app.name} desconectado`);
        } catch {
          showToast(`Falha ao desconectar ${app.name}`);
        }
        return;
      }
      try {
        const res = await api.connectComposioApp(app.composioSlug);
        if (res?.redirect_url) {
          await Linking.openURL(res.redirect_url);
          showToast('Conclua a autorização no navegador e volte ao Vito');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : undefined;
        showToast(msg || `Falha ao conectar ${app.name}`);
      }
      return;
    }
    if (app.vaultSpec) {
      setVaultSheetProvider(app.vaultSpec);
      return;
    }
    if (app.id === 'gcal') return setCalModal(true);
    if (app.id === 'wa') return setWaModal(true);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <SubScreenHeader
        title="Conexões"
        subtitle={`${totalConnected} ativas · ${totalAvailable} disponíveis`}
        onPressBack={() => navigation.goBack()}
        rightAction={
          <HeaderRoundButton
            icon="add"
            onPress={() => setSuggestOpen(true)}
            accessibilityLabel="Sugerir integração"
            variant="primary"
            size={22}
          />
        }
      />

      <ScrollView
        contentContainerStyle={[styles.content, getCenteredContentStyle(layout)]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void loadStatuses(true)} tintColor={colors.ink} />
        }
      >
        <View style={[styles.searchBox, { backgroundColor: colors.surfaceContainerHigh }]}>
          <ProtoUiIcon name="search" size={20} color={colors.muted} />
          <TextInput
            style={[styles.searchInput, { color: colors.ink }]}
            value={query}
            onChangeText={setQuery}
            placeholder={`Buscar entre ${items.length} integrações`}
            placeholderTextColor={colors.muted}
          />
          {!!query && (
            <TouchableOpacity onPress={() => setQuery('')}>
              <ProtoUiIcon name="close" size={18} color={colors.muted} />
            </TouchableOpacity>
          )}
        </View>

        {!initialSnap && refreshing ? (
          <View style={{ gap: 12, marginTop: 12 }}>
            <VitoSkeleton height={64} borderRadius={16} />
            <VitoSkeleton height={64} borderRadius={16} />
            <VitoSkeleton height={64} borderRadius={16} />
          </View>
        ) : (
          <IntegrationsDirectorySections
            items={items}
            query={query}
            onSelectApp={(item) => setActiveApp(item)}
          />
        )}

        <View style={{ marginTop: 4 }}>
          <AiSection
            providers={aiModel.providers}
            defaultModelName={aiModel.defaultModelName}
            onPressProviders={() => navigateToScreen('aiProviders')}
            onPressDefaultModel={() => aiModel.setPickerVisible(true)}
          />
        </View>

        <View style={styles.section}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Conexões avançadas</Text>
            <TouchableOpacity
              onPress={() => {
                const mcpSpec = vaultProviders.find((v) => v.provider_key === 'mcp_custom');
                if (mcpSpec) setVaultSheetProvider(mcpSpec);
              }}
            >
              <Text style={{ color: colors.acc, fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' }}>+ Adicionar conexão</Text>
            </TouchableOpacity>
          </View>
          {mcpServers.length > 0 ? (
            <View style={styles.card}>
              {mcpServers.map((srv, idx) => (
                <View key={srv.id} style={[styles.row, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline }]}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]}>{srv.display_name}</Text>
                    <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={1}>{srv.url}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={async () => {
                      await api.deleteMCPServer(srv.id).catch(() => {});
                      invalidateIntegrationsSnapshot();
                      await loadStatuses(true);
                      showToast(`${srv.display_name} removido`);
                    }}
                  >
                    <Text style={{ color: colors.red, fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' }}>Remover</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[styles.empty, { color: colors.muted, paddingVertical: 8 }]}>
              Nenhuma conexão personalizada adicionada ainda.
            </Text>
          )}
        </View>
      </ScrollView>

      {!!toast && (
        <View style={[styles.toast, { backgroundColor: colors.ink }]}>
          <Text style={[styles.toastText, { color: colors.bg }]}>{toast}</Text>
        </View>
      )}

      <IntegrationDetailSheet
        activeApp={activeApp}
        onClose={() => setActiveApp(null)}
        onConnectAction={(item) => void handleConnectAction(item as IntegrationItem)}
        onConnectComposio={(slug, alias) => {
          setActiveApp(null);
          void api
            .connectComposioApp(slug, alias)
            .then((res) => {
              if (res?.redirect_url) {
                void Linking.openURL(res.redirect_url);
                showToast('Conclua a autorização no navegador e volte ao Vito');
              }
            })
            .catch((err: unknown) => {
              const msg = err instanceof Error ? err.message : undefined;
              showToast(msg || 'Falha ao iniciar conexão');
            });
        }}
        onDisconnectComposioAccount={(accountId, label) => {
          void api
            .disconnectComposioApp(accountId)
            .then(async () => {
              invalidateIntegrationsSnapshot();
              await loadStatuses(true);
              setActiveApp(null);
              showToast(`${label} removida`);
            })
            .catch(() => showToast(`Falha ao remover ${label}`));
        }}
        onReload={async () => {
          invalidateIntegrationsSnapshot();
          await loadStatuses(true);
        }}
        showToast={showToast}
      />
      <IntegrationSuggestSheet
        visible={suggestOpen}
        suggestName={suggestName}
        onChangeName={setSuggestName}
        onClose={() => setSuggestOpen(false)}
        showToast={showToast}
      />

      <CalendarSyncSettingsModal
        visible={calModal}
        onClose={() => { setCalModal(false); void loadStatuses(true); }}
        onDataChanged={() => { invalidateIntegrationsSnapshot(); void loadStatuses(true); }}
      />
      <WhatsAppConnectModal
        visible={waModal}
        onClose={() => { setWaModal(false); void loadStatuses(true); }}
        onStatusChanged={() => { invalidateIntegrationsSnapshot(); void loadStatuses(true); }}
      />
      <GenericConnectSheet
        visible={!!vaultSheetProvider}
        provider={vaultSheetProvider}
        onClose={() => setVaultSheetProvider(null)}
        onConnected={(msg) => {
          invalidateIntegrationsSnapshot();
          void loadStatuses(true);
          showToast(msg);
        }}
      />
      <ModelPickerSheet
        visible={aiModel.pickerVisible}
        onClose={() => aiModel.setPickerVisible(false)}
        scopeLabel="Padrão do Vito"
        allowInherit={false}
        selectedModel={aiModel.defaultModel}
        selectedEffort={aiModel.defaultEffort}
        groups={aiModel.modelGroups}
        onSelectModel={aiModel.selectDefaultModel}
        onSelectEffort={aiModel.selectDefaultEffort}
        onManageProviders={() => {
          aiModel.setPickerVisible(false);
          navigateToScreen('aiProviders');
        }}
      />
    </SafeAreaView>
  );
};
