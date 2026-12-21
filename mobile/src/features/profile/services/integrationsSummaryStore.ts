import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../../../services/api';
import { calendarSyncService } from '../../calendar/services/calendarApi';
import type { IntegrationProviderSpec } from '../../../types';
import {
  computeIntegrationsCounts,
  type ComputeIntegrationsInput,
  type ComputedIntegrationsCounts,
  type ConnectorSummaryItem,
} from './integrationsCounts';
import {
  DEFAULT_VAULT_PROVIDERS,
  filterVaultProvidersForUI,
  mergeVaultProviders,
  type ComposioCatalogResponse,
} from '../screens/defaultVaultProviders';

export {
  computeIntegrationsCounts,
  type ComputeIntegrationsInput,
  type ComputedIntegrationsCounts,
  type ConnectorSummaryItem,
};

export const INTEGRATIONS_CACHE_KEY = '@vito_integrations_snapshot_v1';
export const PROFILE_CACHE_KEY = '@vito_profile_snapshot_v1';

export const EMPTY_COMPOSIO_CATALOG: ComposioCatalogResponse = {
  configured: false,
  categories: [],
  items: [],
};

export interface IntegrationsSnapshot {
  calConnected: boolean;
  waConnected: boolean;
  vaultProviders: IntegrationProviderSpec[];
  composioCatalog: ComposioCatalogResponse;
  mcpServers: Array<{ id: string; slug: string; display_name: string; url: string }>;
  totalConnected: number;
  totalAvailable: number;
  totalCount: number;
  connectors: ConnectorSummaryItem[];
  updatedAt: number;
}

export interface ProfileSnapshot {
  autonomyLabel?: string;
  voiceLabel?: string;
  memorySummary?: string;
  sessionsCount?: number | null;
  planLabel?: string;
  planCta?: string;
  userPhone?: string;
  updatedAt: number;
}

let memoryIntegrationsSnapshot: IntegrationsSnapshot | null = null;
let memoryProfileSnapshot: ProfileSnapshot | null = null;
let inflightIntegrationsPromise: Promise<IntegrationsSnapshot> | null = null;
const integrationsListeners = new Set<(snap: IntegrationsSnapshot) => void>();

function notifyIntegrationsListeners(snap: IntegrationsSnapshot): void {
  integrationsListeners.forEach((listener) => {
    try {
      listener(snap);
    } catch {
      // ignora listener isolado com erro
    }
  });
}

export function subscribeIntegrationsSnapshot(
  listener: (snap: IntegrationsSnapshot) => void
): () => void {
  integrationsListeners.add(listener);
  return () => {
    integrationsListeners.delete(listener);
  };
}

export function getCachedIntegrationsSnapshotSync(): IntegrationsSnapshot | null {
  return memoryIntegrationsSnapshot;
}

export async function getCachedIntegrationsSnapshot(): Promise<IntegrationsSnapshot | null> {
  if (memoryIntegrationsSnapshot) return memoryIntegrationsSnapshot;
  try {
    const raw = await AsyncStorage.getItem(INTEGRATIONS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as IntegrationsSnapshot;
    if (parsed && typeof parsed.totalConnected === 'number' && Array.isArray(parsed.connectors)) {
      memoryIntegrationsSnapshot = parsed;
      return parsed;
    }
  } catch {
    // cache ausente ou corrompido
  }
  return null;
}

export async function refreshIntegrationsSnapshot(force = false): Promise<IntegrationsSnapshot> {
  if (inflightIntegrationsPromise && !force) {
    return inflightIntegrationsPromise;
  }

  const task = (async (): Promise<IntegrationsSnapshot> => {
    const prev = memoryIntegrationsSnapshot ?? (await getCachedIntegrationsSnapshot());
    const [calsRes, waRes, vpRes, mcpsRes, compRes] = await Promise.allSettled([
      calendarSyncService.listIntegrations(),
      api.getWhatsAppStatus(),
      api.listIntegrationProviders(),
      api.listMCPServers(),
      api.getComposioCatalog(),
    ]);

    const calConnected =
      calsRes.status === 'fulfilled'
        ? Array.isArray(calsRes.value) && calsRes.value.some((c) => c.status === 'active')
        : (prev?.calConnected ?? false);
    const waConnected =
      waRes.status === 'fulfilled'
        ? waRes.value?.status === 'connected'
        : (prev?.waConnected ?? false);
    const composioCatalog =
      compRes.status === 'fulfilled' && compRes.value && Array.isArray(compRes.value.items)
        ? compRes.value
        : (prev?.composioCatalog ?? EMPTY_COMPOSIO_CATALOG);
    const vaultProviders = filterVaultProvidersForUI(
      vpRes.status === 'fulfilled'
        ? mergeVaultProviders(vpRes.value)
        : (prev?.vaultProviders ?? DEFAULT_VAULT_PROVIDERS),
      Boolean(composioCatalog.configured)
    );
    const mcpServers =
      mcpsRes.status === 'fulfilled' && Array.isArray(mcpsRes.value)
        ? mcpsRes.value
        : (prev?.mcpServers ?? []);

    const counts = computeIntegrationsCounts({
      calConnected,
      waConnected,
      vaultProviders,
      composioCatalog,
    });

    const snapshot: IntegrationsSnapshot = {
      calConnected,
      waConnected,
      vaultProviders,
      composioCatalog,
      mcpServers,
      totalConnected: counts.totalConnected,
      totalAvailable: counts.totalAvailable,
      totalCount: counts.totalCount,
      connectors: counts.connectors,
      updatedAt: Date.now(),
    };

    memoryIntegrationsSnapshot = snapshot;
    notifyIntegrationsListeners(snapshot);
    void AsyncStorage.setItem(INTEGRATIONS_CACHE_KEY, JSON.stringify(snapshot)).catch(() => {});
    return snapshot;
  })();

  inflightIntegrationsPromise = task;
  try {
    return await task;
  } finally {
    if (inflightIntegrationsPromise === task) {
      inflightIntegrationsPromise = null;
    }
  }
}

export function invalidateIntegrationsSnapshot(): void {
  inflightIntegrationsPromise = null;
  void AsyncStorage.removeItem(INTEGRATIONS_CACHE_KEY).catch(() => {});
}

export async function getConnectedConnectorsList(): Promise<ConnectorSummaryItem[]> {
  const cached = await getCachedIntegrationsSnapshot();
  if (cached) {
    return cached.connectors.filter((c) => c.connected);
  }
  const fresh = await refreshIntegrationsSnapshot();
  return fresh.connectors.filter((c) => c.connected);
}

export function getDefaultIntegrationsSnapshot(): IntegrationsSnapshot {
  const counts = computeIntegrationsCounts({
    calConnected: false,
    waConnected: false,
    vaultProviders: DEFAULT_VAULT_PROVIDERS,
    composioCatalog: EMPTY_COMPOSIO_CATALOG,
  });
  return {
    calConnected: false,
    waConnected: false,
    vaultProviders: DEFAULT_VAULT_PROVIDERS,
    composioCatalog: EMPTY_COMPOSIO_CATALOG,
    mcpServers: [],
    totalConnected: counts.totalConnected,
    totalAvailable: counts.totalAvailable,
    totalCount: counts.totalCount,
    connectors: counts.connectors,
    updatedAt: 0,
  };
}

export function getCachedProfileSnapshotSync(): ProfileSnapshot | null {
  return memoryProfileSnapshot;
}

export async function getCachedProfileSnapshot(): Promise<ProfileSnapshot | null> {
  if (memoryProfileSnapshot) return memoryProfileSnapshot;
  try {
    const raw = await AsyncStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProfileSnapshot;
    if (parsed && typeof parsed === 'object') {
      memoryProfileSnapshot = parsed;
      return parsed;
    }
  } catch {
    // ignora cache inválido
  }
  return null;
}

export async function updateProfileSnapshot(
  partial: Omit<ProfileSnapshot, 'updatedAt'>
): Promise<void> {
  const next: ProfileSnapshot = {
    ...(memoryProfileSnapshot || { updatedAt: 0 }),
    ...partial,
    updatedAt: Date.now(),
  };
  memoryProfileSnapshot = next;
  void AsyncStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(next)).catch(() => {});
}
