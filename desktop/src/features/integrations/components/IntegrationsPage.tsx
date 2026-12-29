import React, { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import type { GmailStatus, IntegrationProviderSpec, WhatsAppStatus } from '@/types';
import { IntegrationsSettingsTab } from './IntegrationsSettingsTab';

export const IntegrationsPage: React.FC = () => {
  const [waStatus, setWaStatus] = useState<WhatsAppStatus | null>(null);
  const [gmailStatus, setGmailStatus] = useState<GmailStatus | null>(null);
  const [wsStatus, setWsStatus] = useState<{ connected: boolean; email?: string } | null>(null);
  const [vaultProviders, setVaultProviders] = useState<IntegrationProviderSpec[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    try {
      const [wa, gmail, ws, providers] = await Promise.all([
        api.getWhatsAppStatus().catch(() => null),
        api.getGmailStatus().catch(() => null),
        api.getWorkspaceStatus().catch(() => null),
        api.listIntegrationProviders().catch(() => []),
      ]);
      setWaStatus(wa);
      setGmailStatus(gmail);
      setWsStatus(ws);
      setVaultProviders(providers);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshVault = useCallback(() => {
    api
      .listIntegrationProviders()
      .then(setVaultProviders)
      .catch(() => {});
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  return (
    <div className="flex-1 overflow-y-auto px-6 lg:px-8 py-6 bg-[var(--bg-surface)]">
      <div className="max-w-[1120px] mx-auto space-y-5">
        <div className="pb-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Conecte canais, calendários, arquivos, serviços externos e servidores MCP.
          </p>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
            Permissões granulares por app
          </span>
        </div>

        {loading ? (
          <div className="space-y-3">
            <div className="h-24 rounded-2xl bg-[var(--bg-surface-alt)] animate-pulse" />
            <div className="h-44 rounded-2xl bg-[var(--bg-surface-alt)] animate-pulse" />
          </div>
        ) : (
          <IntegrationsSettingsTab
            waStatus={waStatus}
            gmailStatus={gmailStatus}
            wsStatus={wsStatus}
            onWsStatusChange={setWsStatus}
            vaultProviders={vaultProviders}
            onRefreshVault={refreshVault}
          />
        )}
      </div>
    </div>
  );
};
