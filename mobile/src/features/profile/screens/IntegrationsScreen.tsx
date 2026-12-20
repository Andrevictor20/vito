import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppState,
  Image,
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
import { BrandLogo } from '../../../icons/IconRegistry';
import { useNavigation } from '@react-navigation/native';
import { HeaderRoundButton, SubScreenHeader } from '../../../components/common/Header';
import { AmbientGlassWash, VitoGlassSurface } from '../../../components/glass';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import { PressableScale } from '../../../theme/vitoMotion';
import { api } from '../../../services/api';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import { googleAuthService } from '../../../services/googleAuthService';
import { calendarSyncService } from '../../calendar/services/calendarApi';
import { GenericConnectSheet } from '../components/GenericConnectSheet';
import { IntegrationDetailSheet, IntegrationSuggestSheet } from '../components/IntegrationDetailSheet';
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
}

const EMPTY_COMPOSIO: ComposioCatalogResponse = { configured: false, categories: [], items: [] };

export const IntegrationsScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const [query, setQuery] = useState('');
  const [selectedCat, setSelectedCat] = useState<string>('Todas');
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
        category: 'Agenda',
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
        category: 'E-mail',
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
        category: 'Mensagens',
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
        category: 'Arquivos',
        icon: 'folder-open',
        color: '#0f9d58',
        connected: workspaceConnected,
        detailSub: workspaceEmail ? `${workspaceEmail} · Docs e Planilhas ativos` : 'Documentos, planilhas e Drive',
        actions: ['Buscar no Drive', 'Criar documento', 'Atualizar planilha'],
      },
      ...vaultProviders.map((vp): IntegrationItem => ({
        id: vp.provider_key,
        name: vp.display_name,
        desc: vp.description,
        category: vp.category || 'Projetos',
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
            detailSub: ci.connected ? 'Conectado via Composio OAuth' : ci.description,
            actions: ['Consultar dados', 'Executar ações com confirmação'],
            logo: ci.logo,
            composioSlug: ci.slug,
            composioAccountId: ci.connected_account_id,
          }))
        : []),
    ],
    [calConnected, gmailConnected, gmailEmail, workspaceConnected, workspaceEmail, waConnected, vaultProviders, composioCatalog]
  );

  const categories = useMemo(
    () => Array.from(new Set(['Todas', 'Agenda', 'E-mail', 'Mensagens', ...composioCatalog.categories])),
    [composioCatalog.categories]
  );
  const q = query.trim().toLowerCase();
  const matches = (it: IntegrationItem) =>
    (selectedCat === 'Todas' || it.category === selectedCat) &&
    (!q || `${it.name} ${it.desc} ${it.category}`.toLowerCase().includes(q));

  const connectedList = items.filter((i) => i.connected && matches(i));
  const availableList = items.filter((i) => !i.connected && matches(i));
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
            placeholder="Buscar integrações"
            placeholderTextColor={colors.muted}
          />
        </VitoGlassSurface>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {categories.map((cat) => {
            const active = selectedCat === cat;
            return (
              <PressableScale
                key={cat}
                onPress={() => {
                  hapticFeedback.selection();
                  setSelectedCat(cat);
                }}
                accessibilityRole="button"
              >
                {active ? (
                  <View style={[styles.chip, { backgroundColor: colors.ink, borderColor: colors.ink }]}>
                    <Text style={[styles.chipText, { color: colors.bg }]}>{cat}</Text>
                  </View>
                ) : (
                  <VitoGlassSurface variant="chip" borderRadius={999} style={styles.chip}>
                    <Text style={[styles.chipText, { color: colors.ink }]}>{cat}</Text>
                  </VitoGlassSurface>
                )}
              </PressableScale>
            );
          })}
        </ScrollView>

        {[
          { title: 'Conectadas', list: connectedList },
          { title: 'Disponíveis', list: availableList },
        ].map((sec) =>
          sec.list.length > 0 ? (
            <View key={sec.title} style={styles.section}>
              <View style={styles.secHeader}>
                <Text style={[styles.secTitle, { color: colors.ink }]}>{sec.title}</Text>
                <Text style={[styles.secCount, { color: colors.muted }]}>{sec.list.length}</Text>
              </View>
              <VitoGlassSurface variant="card" borderRadius={22} style={styles.card}>
                {sec.list.map((it, idx) => (
                  <TouchableOpacity
                    key={it.id}
                    style={[
                      styles.row,
                      idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                    ]}
                    onPress={() => setActiveApp(it)}
                  >
                    <View style={[styles.appIcon, { backgroundColor: withHexAlpha(colors.ink, 0.05) }]}>
                      {it.logo ? (
                        <Image source={{ uri: it.logo }} style={{ width: 22, height: 22, borderRadius: 5 }} />
                      ) : (
                        <BrandLogo group="app" id={it.id} size={22} color={it.color} />
                      )}
                    </View>
                    <View style={styles.rowText}>
                      <Text style={[styles.rowTitle, { color: colors.ink }]}>{it.name}</Text>
                      <Text style={[styles.rowSub, { color: colors.muted }]}>{it.desc}</Text>
                    </View>
                    <View
                      style={[
                        styles.statusPill,
                        { backgroundColor: it.connected ? colors.greenBg : withHexAlpha(colors.ink, 0.06) },
                      ]}
                    >
                      <Text style={[styles.statusPillText, { color: it.connected ? colors.acc : colors.ink }]}>
                        {it.connected ? '✓ Conectado' : 'Conectar'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </VitoGlassSurface>
            </View>
          ) : null
        )}

        {connectedList.length === 0 && availableList.length === 0 && (
          <Text style={[styles.empty, { color: colors.muted }]}>Nenhuma integração encontrada.</Text>
        )}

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
