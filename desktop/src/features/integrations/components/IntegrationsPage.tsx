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
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-4xl mx-auto space-y-5">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-primary)]">Integrações</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Conecte canais, calendários, serviços externos e servidores MCP.
          </p>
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
