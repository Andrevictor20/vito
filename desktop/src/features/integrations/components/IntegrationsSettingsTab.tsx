import React, { useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { api } from '@/services/api';
import type {
  ComposioCatalogResponse,
  GmailStatus,
  IntegrationProviderSpec,
  MCPServerRecord,
  WhatsAppStatus,
} from '@/types';
import { Button } from '@/components/ui/Button';
import { GenericConnectSheet } from './GenericConnectSheet';
import { IntegrationsDirectoryDesktop, type DesktopIntegrationRow } from './IntegrationsDirectoryDesktop';

const COMPOSIO_REPLACED_VAULT_KEYS = new Set([
  'google_maps',
  'notion',
  'linear',
  'slack',
  'trello',
  'microsoft',
]);
const EMPTY_COMPOSIO: ComposioCatalogResponse = { configured: false, categories: [], items: [] };

export interface IntegrationsSettingsTabProps {
  waStatus: WhatsAppStatus | null;
  gmailStatus: GmailStatus | null;
  wsStatus: { connected: boolean; email?: string } | null;
  onWsStatusChange: (status: { connected: boolean; email?: string }) => void;
  vaultProviders: IntegrationProviderSpec[];
  onRefreshVault: () => void;
}

export const IntegrationsSettingsTab: React.FC<IntegrationsSettingsTabProps> = ({
  waStatus,
  vaultProviders,
  onRefreshVault,
}) => {
  const [intQuery, setIntQuery] = useState('');
  const [syncingCalendar, setSyncingCalendar] = useState(false);
  const [calendarSyncSuccess, setCalendarSyncSuccess] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<IntegrationProviderSpec | null>(null);
  const [mcpServers, setMcpServers] = useState<MCPServerRecord[]>([]);
  const [composioCatalog, setComposioCatalog] = useState<ComposioCatalogResponse>(EMPTY_COMPOSIO);
  const [busyComposioSlug, setBusyComposioSlug] = useState<string | null>(null);

  const loadMCPServers = () => {
    api.listMCPServers().then(setMcpServers).catch(() => {});
  };

  const loadComposioCatalog = () => {
    api.getComposioCatalog().then((res) => setComposioCatalog(res || EMPTY_COMPOSIO)).catch(() => {});
  };

  useEffect(() => {
    loadMCPServers();
    loadComposioCatalog();
  }, [vaultProviders]);

  useEffect(() => {
    const onFocus = () => loadComposioCatalog();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const handleSyncCalendarNow = async () => {
    setSyncingCalendar(true);
    setCalendarSyncSuccess(false);
    try {
      await api.syncCalendar('google');
      setCalendarSyncSuccess(true);
      setTimeout(() => setCalendarSyncSuccess(false), 3000);
    } finally {
      setSyncingCalendar(false);
    }
  };

  const hasComposioGCal =
    Boolean(composioCatalog.configured) &&
    composioCatalog.items.some((c) => c.slug === 'googlecalendar');

  const coreItems: DesktopIntegrationRow[] = [
    ...(hasComposioGCal
      ? []
      : [{ id: 'gcal', name: 'Google Agenda', desc: 'Eventos e horários livres', category: 'Essenciais', connected: true }]),
    { id: 'wa', name: 'WhatsApp', desc: 'Mensagens e avisos', category: 'Essenciais', connected: Boolean(waStatus?.connected) },
  ];

  const visibleVaultProviders = vaultProviders.filter((p) => {
    if (p.provider_key === 'google_maps' || p.provider_key === 'mcp_custom') return false;
    if (composioCatalog.configured && COMPOSIO_REPLACED_VAULT_KEYS.has(p.provider_key)) return false;
    return true;
  });

  const vaultItems: DesktopIntegrationRow[] = visibleVaultProviders.map((p) => ({
    id: p.provider_key,
    name: p.display_name,
    desc: p.description,
    category: 'Essenciais',
    connected: Boolean(p.connected),
    provider: p,
  }));

  const composioItems: DesktopIntegrationRow[] = composioCatalog.configured
    ? composioCatalog.items.map((c) => ({
        id: `composio_${c.slug}`,
        name: c.display_name,
        desc: c.description,
        category: c.category,
        connected: Boolean(c.connected),
        logo: c.logo,
        composio: c,
      }))
    : [];

  const allItems: DesktopIntegrationRow[] = [...coreItems, ...vaultItems, ...composioItems];

  const renderAction = (it: DesktopIntegrationRow) => {
    if (it.composio) {
      const c = it.composio;
      const busy = busyComposioSlug === c.slug;
      const startLink = async (alias?: string) => {
        setBusyComposioSlug(c.slug);
        try {
          const res = await api.connectComposioApp(c.slug, alias);
          if (res?.redirect_url) window.open(res.redirect_url, '_blank', 'noopener,noreferrer');
        } finally {
          setBusyComposioSlug(null);
        }
      };
      if (!c.connected) {
        return (
          <button
            type="button"
            disabled={busy}
            onClick={() => void startLink()}
            className="px-3 py-1 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50 bg-[var(--text-primary)] text-[var(--bg-surface)] transition-[color,background-color,transform] duration-200 motion-reduce:transition-none active:scale-95"
          >
            {busy ? '...' : 'Conectar'}
          </button>
        );
      }
      return (
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={busy}
            title="Adicionar outra conta"
            onClick={() => void startLink()}
            className="px-2 py-1 rounded-full text-[11px] font-semibold cursor-pointer disabled:opacity-50 bg-[var(--bg-surface-alt)] text-[var(--text-primary)] border border-[var(--border-hairline)] transition-[color,background-color,transform] duration-200 motion-reduce:transition-none active:scale-95"
          >
            + Conta
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (!c.connected_account_id) return;
              setBusyComposioSlug(c.slug);
              try {
                await api.disconnectComposioApp(c.connected_account_id);
                loadComposioCatalog();
              } finally {
                setBusyComposioSlug(null);
              }
            }}
            className="px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer disabled:opacity-50 bg-[var(--green-bg)] text-[var(--emerald)] transition-[color,background-color,transform] duration-200 motion-reduce:transition-none active:scale-95"
          >
            {busy ? '...' : (c.account_count || 1) > 1 ? `Desconectar (${c.account_count})` : 'Desconectar'}
          </button>
        </div>
      );
    }
    if (it.provider) {
      return (
        <button
          type="button"
          onClick={() => setSelectedProvider(it.provider || null)}
          className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition-[color,background-color,transform] duration-200 motion-reduce:transition-none active:scale-95 ${
            it.connected ? 'bg-[var(--green-bg)] text-[var(--emerald)]' : 'bg-[var(--text-primary)] text-[var(--bg-surface)]'
          }`}
        >
          {it.connected ? 'Configurar' : 'Conectar'}
        </button>
      );
    }
    return (
      <span
        className={`px-3 py-1 rounded-full text-xs font-semibold transition-[color,background-color,transform] duration-200 motion-reduce:transition-none ${
          it.connected ? 'bg-[var(--green-bg)] text-[var(--emerald)]' : 'bg-[var(--bg-surface-alt)] text-[var(--text-secondary)]'
        }`}
      >
        {it.connected ? 'Conectado' : 'Conectar'}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <input
          value={intQuery}
          onChange={(e) => setIntQuery(e.target.value)}
          placeholder={`Buscar entre ${allItems.length} integrações...`}
          className="flex-1 h-10 px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)]"
        />
        <Button
          variant="outline"
          size="sm"
          pill
          disabled={syncingCalendar}
          onClick={handleSyncCalendarNow}
          leftIcon={<RefreshCw size={14} className={syncingCalendar ? 'animate-spin' : ''} />}
        >
          {calendarSyncSuccess ? 'Sincronizado!' : 'Sincronizar agenda'}
        </Button>
      </div>

      <IntegrationsDirectoryDesktop items={allItems} query={intQuery} renderAction={renderAction} />

      <GenericConnectSheet
        provider={selectedProvider}
        open={selectedProvider !== null}
        onClose={() => setSelectedProvider(null)}
        onConnected={() => {
          onRefreshVault();
          loadMCPServers();
        }}
      />

      <div className="space-y-2 pt-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Servidores MCP conectados ({mcpServers.length})
          </h3>
          {vaultProviders.some((p) => p.provider_key === 'mcp_custom') && (
            <button
              type="button"
              onClick={() => {
                const spec = vaultProviders.find((p) => p.provider_key === 'mcp_custom');
                if (spec) setSelectedProvider(spec);
              }}
              className="text-xs font-semibold text-[var(--emerald)] hover:underline cursor-pointer"
            >
              + Adicionar MCP
            </button>
          )}
        </div>
        {mcpServers.length > 0 ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
            {mcpServers.map((srv) => (
              <div key={srv.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <b className="text-sm text-[var(--text-primary)] block truncate">{srv.display_name}</b>
                  <span className="text-xs text-[var(--text-secondary)] block truncate">{srv.url}</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteMCPServer(srv.id).catch(() => {});
                    loadMCPServers();
                  }}
                  aria-label={`Remover ${srv.display_name}`}
                  className="px-2.5 py-1.5 rounded-xl border border-red-500/30 text-xs font-semibold text-red-500 flex items-center gap-1 transition-[color,background-color,transform] duration-200 motion-reduce:transition-none active:scale-95"
                >
                  <Trash2 size={13} />
                  <span>Remover</span>
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 text-xs text-[var(--text-secondary)]">
            Nenhum servidor MCP remoto cadastrado.
          </div>
        )}
      </div>
    </div>
  );
};
