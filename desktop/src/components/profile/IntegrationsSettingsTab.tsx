import React, { useEffect, useState } from 'react';
import { Calendar, Link2, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../../services/api';
import type {
  ComposioCatalogItem,
  ComposioCatalogResponse,
  GmailStatus,
  IntegrationProviderSpec,
  MCPServerRecord,
  WhatsAppStatus,
} from '../../types';
import { Button } from '../ui/Button';
import { GenericConnectSheet } from './GenericConnectSheet';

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
  gmailStatus,
  wsStatus,
  onWsStatusChange,
  vaultProviders,
  onRefreshVault,
}) => {
  const [intQuery, setIntQuery] = useState('');
  const [selectedCat, setSelectedCat] = useState('Todas');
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

  type IntegrationRow = {
    id: string;
    name: string;
    desc: string;
    category: string;
    connected: boolean;
    soon: boolean;
    logo?: string;
    provider?: IntegrationProviderSpec;
    composio?: ComposioCatalogItem;
  };

  const coreItems: IntegrationRow[] = [
    { id: 'gcal', name: 'Google Agenda', desc: 'Eventos e horários livres', category: 'Core', connected: true, soon: false },
    { id: 'gmail', name: 'Gmail', desc: 'Boletos, faturas e voos', category: 'Core', connected: Boolean(gmailStatus?.connected), soon: false },
    { id: 'wa', name: 'WhatsApp', desc: 'Mensagens e avisos', category: 'Core', connected: Boolean(waStatus?.connected), soon: false },
    {
      id: 'gdrive',
      name: 'Google Docs & Sheets (Drive)',
      desc: wsStatus?.email ? `${wsStatus.email} · Docs, Sheets e Drive` : 'Documentos, planilhas e Drive',
      category: 'Core',
      connected: Boolean(wsStatus?.connected),
      soon: false,
    },
  ];

  const visibleVaultProviders = vaultProviders.filter((p) => {
    if (p.provider_key === 'google_maps') return false;
    if (composioCatalog.configured && COMPOSIO_REPLACED_VAULT_KEYS.has(p.provider_key)) return false;
    return true;
  });

  const vaultItems: IntegrationRow[] = visibleVaultProviders.map((p) => ({
    id: p.provider_key,
    name: p.display_name,
    desc: p.description,
    category: p.category || 'Core',
    connected: Boolean(p.connected),
    soon: !p.available,
    provider: p,
  }));

  const composioItems: IntegrationRow[] = composioCatalog.configured
    ? composioCatalog.items.map((c) => ({
        id: `composio_${c.slug}`,
        name: c.display_name,
        desc: c.description,
        category: c.category,
        connected: Boolean(c.connected),
        soon: false,
        logo: c.logo,
        composio: c,
      }))
    : [];

  const categories = Array.from(new Set(['Todas', 'Core', ...composioCatalog.categories]));
  const q = intQuery.trim().toLowerCase();
  const allItems = [...coreItems, ...vaultItems, ...composioItems].filter(
    (x) =>
      (selectedCat === 'Todas' || x.category === selectedCat) &&
      (!q || `${x.name} ${x.desc} ${x.category}`.toLowerCase().includes(q))
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <input
          value={intQuery}
          onChange={(e) => setIntQuery(e.target.value)}
          placeholder="Buscar integrações..."
          className="flex-1 h-10 px-4 rounded-xl border border-[var(--line)] bg-[var(--bg)] text-sm"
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

      <div className="flex flex-wrap gap-1.5">
        {categories.map((cat) => {
          const active = selectedCat === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCat(cat)}
              className={`px-3 h-8 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--ink)] text-[var(--bg)]'
                  : 'bg-[var(--bg)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {[
        { title: 'Conectadas', list: allItems.filter((x) => x.connected) },
        { title: 'Disponíveis', list: allItems.filter((x) => !x.connected && !x.soon) },
        { title: 'Em breve', list: allItems.filter((x) => x.soon) },
      ].map((sec) =>
        sec.list.length > 0 ? (
          <div key={sec.title} className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              {sec.title} ({sec.list.length})
            </h3>
            <div className="rounded-2xl bg-[var(--bg)] border border-[var(--line)] divide-y divide-[var(--line)]">
              {sec.list.map((it) => {
                const vaultSpec = it.provider;
                const composioItem = it.composio;
                return (
                  <div key={it.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {it.logo ? (
                        <img src={it.logo} alt={it.name} className="w-5 h-5 rounded object-contain shrink-0" />
                      ) : vaultSpec || composioItem ? (
                        <Link2 size={18} className="text-[var(--blue)] shrink-0" />
                      ) : (
                        <Calendar size={18} className="text-[var(--blue)] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <b className="text-sm truncate">{it.name}</b>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--surf)] text-[var(--muted)] shrink-0">
                            {it.category}
                          </span>
                        </div>
                        <span className="text-xs text-[var(--muted)] block truncate">{it.desc}</span>
                      </div>
                    </div>
                    {it.id === 'gdrive' ? (
                      <button
                        type="button"
                        onClick={async () => {
                          if (it.connected) {
                            await api.disconnectWorkspace().catch(() => {});
                            onWsStatusChange({ connected: false });
                            return;
                          }
                          const redirect = `${window.location.origin}/oauth/callback`;
                          const res = await api.getWorkspaceAuthUrl(redirect).catch(() => null);
                          if (res?.url) {
                            window.open(res.url, '_blank', 'noopener,noreferrer');
                          }
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                          it.connected ? 'bg-[var(--green-bg)] text-[var(--acc)]' : 'bg-[var(--ink)] text-[var(--bg)]'
                        }`}
                      >
                        {it.connected ? 'Conectado (desconectar)' : 'Conectar'}
                      </button>
                    ) : composioItem ? (
                      <button
                        type="button"
                        disabled={busyComposioSlug === composioItem.slug}
                        onClick={async () => {
                          setBusyComposioSlug(composioItem.slug);
                          try {
                            if (composioItem.connected && composioItem.connected_account_id) {
                              await api.disconnectComposioApp(composioItem.connected_account_id);
                              loadComposioCatalog();
                              return;
                            }
                            const res = await api.connectComposioApp(composioItem.slug);
                            if (res?.redirect_url) {
                              window.open(res.redirect_url, '_blank', 'noopener,noreferrer');
                            }
                          } finally {
                            setBusyComposioSlug(null);
                          }
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                          composioItem.connected ? 'bg-[var(--green-bg)] text-[var(--acc)]' : 'bg-[var(--ink)] text-[var(--bg)]'
                        }`}
                      >
                        {busyComposioSlug === composioItem.slug
                          ? '...'
                          : composioItem.connected
                            ? 'Desconectar'
                            : 'Conectar'}
                      </button>
                    ) : vaultSpec ? (
                      <button
                        type="button"
                        onClick={() => setSelectedProvider(vaultSpec)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                          it.connected ? 'bg-[var(--green-bg)] text-[var(--acc)]' : 'bg-[var(--ink)] text-[var(--bg)]'
                        }`}
                      >
                        {it.connected ? 'Configurar' : 'Conectar'}
                      </button>
                    ) : (
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-semibold ${
                          it.connected ? 'bg-[var(--green-bg)] text-[var(--acc)]' : 'bg-[var(--surf)] text-[var(--muted)]'
                        }`}
                      >
                        {it.soon ? 'Avisar-me' : it.connected ? 'Conectado' : 'Conectar'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null
      )}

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
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
            Servidores MCP conectados ({mcpServers.length})
          </h3>
          {vaultProviders.some((p) => p.provider_key === 'mcp_custom') && (
            <button
              type="button"
              onClick={() => {
                const spec = vaultProviders.find((p) => p.provider_key === 'mcp_custom');
                if (spec) setSelectedProvider(spec);
              }}
              className="text-xs font-semibold text-[var(--acc)] hover:underline cursor-pointer"
            >
              + Adicionar MCP
            </button>
          )}
        </div>
        {mcpServers.length > 0 ? (
          <div className="rounded-2xl bg-[var(--bg)] border border-[var(--line)] divide-y divide-[var(--line)]">
            {mcpServers.map((srv) => (
              <div key={srv.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <b className="text-sm block truncate">{srv.display_name}</b>
                  <span className="text-xs text-[var(--muted)] block truncate">{srv.url}</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteMCPServer(srv.id).catch(() => {});
                    loadMCPServers();
                  }}
                  aria-label={`Remover ${srv.display_name}`}
                  className="px-2.5 py-1.5 rounded-xl border border-red-500/30 text-xs font-semibold text-red-500 flex items-center gap-1"
                >
                  <Trash2 size={13} />
                  <span>Remover</span>
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl bg-[var(--bg)] border border-[var(--line)] p-4 text-xs text-[var(--muted)]">
            Nenhum servidor MCP remoto cadastrado.
          </div>
        )}
      </div>
    </div>
  );
};
