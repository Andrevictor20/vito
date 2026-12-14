import React, { useEffect, useState } from 'react';
import { Calendar, Link2, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../../services/api';
import type { GmailStatus, IntegrationProviderSpec, MCPServerRecord, WhatsAppStatus } from '../../types';
import { Button } from '../ui/Button';
import { GenericConnectSheet } from './GenericConnectSheet';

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
  const [syncingCalendar, setSyncingCalendar] = useState(false);
  const [calendarSyncSuccess, setCalendarSyncSuccess] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<IntegrationProviderSpec | null>(null);
  const [mcpServers, setMcpServers] = useState<MCPServerRecord[]>([]);

  const loadMCPServers = () => {
    api.listMCPServers().then(setMcpServers).catch(() => {});
  };

  useEffect(() => {
    loadMCPServers();
  }, [vaultProviders]);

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
    connected: boolean;
    soon: boolean;
    provider?: IntegrationProviderSpec;
  };

  const coreItems: IntegrationRow[] = [
    { id: 'gcal', name: 'Google Agenda', desc: 'Eventos e horários livres', connected: true, soon: false },
    { id: 'gmail', name: 'Gmail', desc: 'Boletos, faturas e voos', connected: Boolean(gmailStatus?.connected), soon: false },
    { id: 'wa', name: 'WhatsApp', desc: 'Mensagens e avisos', connected: Boolean(waStatus?.connected), soon: false },
    {
      id: 'gdrive',
      name: 'Google Docs & Sheets (Drive)',
      desc: wsStatus?.email ? `${wsStatus.email} · Docs, Sheets e Drive` : 'Documentos, planilhas e Drive',
      connected: Boolean(wsStatus?.connected),
      soon: false,
    },
  ];

  const vaultItems: IntegrationRow[] = vaultProviders.map((p) => ({
    id: p.provider_key,
    name: p.display_name,
    desc: p.description,
    connected: Boolean(p.connected),
    soon: !p.available,
    provider: p,
  }));

  const q = intQuery.trim().toLowerCase();
  const allItems = [...coreItems, ...vaultItems].filter(
    (x) => !q || `${x.name} ${x.desc}`.toLowerCase().includes(q)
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
                const vaultSpec = 'provider' in it ? it.provider : undefined;
                return (
                  <div key={it.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {vaultSpec ? (
                        <Link2 size={18} className="text-[var(--blue)] shrink-0" />
                      ) : (
                        <Calendar size={18} className="text-[var(--blue)] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <b className="text-sm block truncate">{it.name}</b>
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
