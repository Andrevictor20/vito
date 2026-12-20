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
import { AmbientGlassWash, VitoGlassSurface } from '../../../components/glass';
import { useTheme } from '../../../context/ThemeContext';
import { api } from '../../../services/api';
import { googleAuthService } from '../../../services/googleAuthService';
import { calendarSyncService } from '../../calendar/services/calendarApi';
import { GenericConnectSheet } from '../components/GenericConnectSheet';
import { IntegrationDetailSheet, IntegrationSuggestSheet } from '../components/IntegrationDetailSheet';
import { IntegrationsDirectorySections } from '../components/IntegrationsDirectorySections';
import {
  DEFAULT_VAULT_PROVIDERS,
  filterVaultProvidersForUI,
  mergeVaultProviders,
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

const EMPTY_COMPOSIO: ComposioCatalogResponse = { configured: false, categories: [], items: [] };

export const IntegrationsScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const [query, setQuery] = useState('');
  const [calConnected, setCalConnected] = useState(false);
  const [gmailConnected, setGmailConnected] = useState(false);
  const [gmailEmail, setGmailEmail] = useState('');
  const [workspaceConnected, setWorkspaceConnected] = useState(false);
  const [workspaceEmail, setWorkspaceEmail] = useState('');
  const [waConnected, setWaConnected] = useState(false);
  const [activeApp, setActiveApp] = useState<IntegrationItem | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestName, setSuggestName] = useState('');
  const [calModal, setCalModal] = useState(false);
  const [gmailModal, setGmailModal] = useState(false);
  const [waModal, setWaModal] = useState(false);
  const [vaultProviders, setVaultProviders] = useState<IntegrationProviderSpec[]>(DEFAULT_VAULT_PROVIDERS);
  const [composioCatalog, setComposioCatalog] = useState<ComposioCatalogResponse>(EMPTY_COMPOSIO);
  const [refreshing, setRefreshing] = useState(false);
  const [mcpServers, setMcpServers] = useState<Array<{ id: string; slug: string; display_name: string; url: string }>>([]);
  const [vaultSheetProvider, setVaultSheetProvider] = useState<IntegrationProviderSpec | null>(null);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((p) => (p === msg ? '' : p)), 2500);
  };

  const loadStatuses = useCallback(async () => {
    setRefreshing(true);
    try {
      const [cals, gm, ws, wa, vp, mcps, comp] = await Promise.all([
        calendarSyncService.listIntegrations().catch(() => []),
        api.getGmailStatus().catch(() => ({ connected: false })),
        api.getWorkspaceStatus().catch(() => ({ connected: false })),
        api.getWhatsAppStatus().catch(() => ({ status: 'disconnected' })),
        api.listIntegrationProviders().catch(() => []),
        api.listMCPServers().catch(() => []),
        api.getComposioCatalog().catch(() => EMPTY_COMPOSIO),
      ]);
      setCalConnected(Array.isArray(cals) && cals.some((c) => c.status === 'active'));
      setGmailConnected(Boolean(gm?.connected));
      setGmailEmail((gm as { email?: string })?.email || '');
      setWorkspaceConnected(Boolean(ws?.connected));
      setWorkspaceEmail((ws as { email?: string })?.email || '');
      setWaConnected(wa?.status === 'connected');
      setComposioCatalog(comp && Array.isArray(comp.items) ? comp : EMPTY_COMPOSIO);
      setVaultProviders(filterVaultProvidersForUI(mergeVaultProviders(vp), Boolean(comp?.configured)));
      setMcpServers(Array.isArray(mcps) ? mcps : []);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadStatuses();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void loadStatuses();
    });
    return () => sub.remove();
  }, [loadStatuses]);

  const items = useMemo<IntegrationItem[]>(
    () => [
      {
        id: 'gcal',
        name: 'Google Agenda',
        desc: 'Eventos e horários livres',
        category: 'Essenciais',
        icon: 'calendar-today',
        color: '#0a7cff',
        connected: calConnected,
        detailSub: calConnected ? 'Sincronização ativa' : 'Eventos e horários livres',
        actions: ['Ver horários livres', 'Criar evento'],
      },
      {
        id: 'gmail',
        name: 'Gmail',
        desc: 'Faturas, boletos e voos',
        category: 'Essenciais',
        icon: 'mail-outline',
        color: '#ff2d46',
        connected: gmailConnected,
        detailSub: gmailEmail ? `${gmailEmail} · varredura ativa` : 'Varredura de boletos e voos',
        actions: ['Ler e-mails', 'Rascunhar resposta'],
      },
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
      {
        id: 'gdrive',
        name: 'Google Drive (Docs e Planilhas)',
        desc: 'Documentos, planilhas e Drive',
        category: 'Arquivos & Nuvem',
        icon: 'folder-open',
        color: '#0f9d58',
        connected: workspaceConnected,
        detailSub: workspaceEmail ? `${workspaceEmail} · Docs e Planilhas ativos` : 'Documentos, planilhas e Drive',
        actions: ['Buscar no Drive', 'Criar documento', 'Atualizar planilha'],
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
    [calConnected, gmailConnected, gmailEmail, workspaceConnected, workspaceEmail, waConnected, vaultProviders, composioCatalog]
  );

  const totalConnected = items.filter((i) => i.connected).length;
  const totalAvailable = items.length - totalConnected;

  const handleConnectAction = async (app: IntegrationItem) => {
    setActiveApp(null);
    if (app.composioSlug) {
      if (app.connected && app.composioAccountId) {
        try {
          await api.disconnectComposioApp(app.composioAccountId);
          await loadStatuses();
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
      } catch (err: any) {
        showToast(err?.message || `Falha ao conectar ${app.name}`);
      }
      return;
    }
    if (app.vaultSpec) {
      setVaultSheetProvider(app.vaultSpec);
      return;
    }
    if (app.id === 'gcal') return setCalModal(true);
    if (app.id === 'gmail') return setGmailModal(true);
    if (app.id === 'wa') return setWaModal(true);
    if (app.id === 'gdrive') {
      if (app.connected) {
        try {
          await api.disconnectWorkspace();
          await loadStatuses();
          showToast('Google Docs & Sheets desconectado');
        } catch {
          showToast('Falha ao desconectar Google Docs & Sheets');
        }
        return;
      }
      const token = api.getToken();
      if (!token) {
        showToast('Faça login novamente para conectar');
        return;
      }
      try {
        const res = await googleAuthService.connectWorkspace(api.getBaseUrl(), token);
        await loadStatuses();
        showToast(`Google Docs & Sheets conectado (${res.email || 'OK'})`);
      } catch (err: any) {
        if (!String(err?.message || '').includes('cancelad')) {
          showToast(err?.message || 'Falha ao conectar Google Docs & Sheets');
        }
      }
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <AmbientGlassWash />
      <SubScreenHeader
        title="Integrações"
        subtitle={`${totalConnected} conectadas · ${totalAvailable} disponíveis`}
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
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void loadStatuses()} tintColor={colors.ink} />
        }
      >
        <VitoGlassSurface variant="pill" borderRadius={22} style={styles.searchBox}>
          <ProtoUiIcon name="search" size={18} color={colors.muted} />
          <TextInput
            style={[styles.searchInput, { color: colors.ink }]}
            value={query}
            onChangeText={setQuery}
            placeholder={`Buscar entre ${items.length} integrações`}
            placeholderTextColor={colors.muted}
          />
          {!!query && (
            <TouchableOpacity onPress={() => setQuery('')}>
              <ProtoUiIcon name="close" size={16} color={colors.muted} />
            </TouchableOpacity>
          )}
        </VitoGlassSurface>

        <IntegrationsDirectorySections
          items={items}
          query={query}
          onSelectApp={(item) => setActiveApp(item)}
        />

        <View style={styles.section}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Conexões avançadas</Text>
            <TouchableOpacity
              onPress={() => {
                const mcpSpec = vaultProviders.find((v) => v.provider_key === 'mcp_custom');
                if (mcpSpec) setVaultSheetProvider(mcpSpec);
              }}
            >
              <Text style={{ color: colors.acc, fontSize: 13, fontWeight: '600' }}>+ Adicionar conexão</Text>
            </TouchableOpacity>
          </View>
          {mcpServers.length > 0 ? (
            <VitoGlassSurface variant="card" borderRadius={22} style={styles.card}>
              {mcpServers.map((srv, idx) => (
                <View key={srv.id} style={[styles.row, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline }]}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]}>{srv.display_name}</Text>
                    <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={1}>{srv.url}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={async () => {
                      await api.deleteMCPServer(srv.id).catch(() => {});
                      await loadStatuses();
                      showToast(`${srv.display_name} removido`);
                    }}
                  >
                    <Text style={{ color: colors.red, fontSize: 12, fontWeight: '600' }}>Remover</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </VitoGlassSurface>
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
            .catch((err: any) => showToast(err?.message || 'Falha ao iniciar conexão'));
        }}
        onDisconnectComposioAccount={(accountId, label) => {
          void api
            .disconnectComposioApp(accountId)
            .then(async () => {
              await loadStatuses();
              setActiveApp(null);
              showToast(`${label} removida`);
            })
            .catch(() => showToast(`Falha ao remover ${label}`));
        }}
        onReload={loadStatuses}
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
        onClose={() => { setCalModal(false); loadStatuses(); }}
        onDataChanged={loadStatuses}
      />
      <GmailConnectModal
        visible={gmailModal}
        onClose={() => { setGmailModal(false); loadStatuses(); }}
        onStatusChanged={loadStatuses}
      />
      <WhatsAppConnectModal
        visible={waModal}
        onClose={() => { setWaModal(false); loadStatuses(); }}
        onStatusChanged={loadStatuses}
      />
      <GenericConnectSheet
        visible={!!vaultSheetProvider}
        provider={vaultSheetProvider}
        onClose={() => setVaultSheetProvider(null)}
        onConnected={(msg) => {
          void loadStatuses();
          showToast(msg);
        }}
      />
    </SafeAreaView>
  );
};
