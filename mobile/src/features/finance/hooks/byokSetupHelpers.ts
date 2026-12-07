import { Linking } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { extractPluggyKeyCandidates } from '../utils/pluggyKeys';
import { createConnectToken, PluggyError } from '../services/pluggyService';
import { syncPluggyItem, type PluggySyncResult } from '../services/pluggySync';
import type { FinanceConnection } from '../types/finance';
import * as store from '../services/byokStore';

export async function readFilteredClipboardKeys(
  clientId: string,
  clientSecret: string,
): Promise<string[]> {
  const raw = await Clipboard.getStringAsync().catch(() => '');
  return extractPluggyKeyCandidates(raw)
    .filter(
      (u) =>
        u.toLowerCase() !== clientId.toLowerCase() &&
        u.toLowerCase() !== clientSecret.toLowerCase(),
    )
    .slice(0, 2);
}

export function extractUniqueBankNames(
  resultsList: PluggySyncResult[],
  existingBanks: string[] = [],
): string[] {
  const banks = Array.from(
    new Set(
      [...resultsList.map((r) => r.institutionName), ...existingBanks].filter(
        (n) => Boolean(n && n.trim().length > 0),
      ),
    ),
  );
  return banks.length > 0 ? banks : ['Meu Pluggy'];
}

export function formatByokError(err: unknown, fallback: string): string {
  if (err instanceof PluggyError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function formatPluggyWidgetError(err: { message?: string; code?: string }): string {
  if (err.code === 'CONNECT_EMBED_ORIGIN_NOT_ALLOWED') {
    return 'A Pluggy bloqueou o widget embutido. No Pluggy Dashboard (Aplicações → Domínios permitidos do Connect), mantenha "Permitir uso fora de um site" ativado.';
  }
  if (err.code === 'CONNECT_CONFIG_UNAVAILABLE') {
    return 'Não foi possível carregar a configuração do Pluggy Connect. Verifique sua conexão e tente novamente.';
  }
  return err.message?.trim() || 'Não foi possível concluir a conexão no Pluggy Connect. Você pode tentar novamente ou abrir no navegador.';
}

export async function openExternalUrlSafe(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url).catch(() => {});
  }
}

export async function prepareConnectSession(
  apiKeyFromStore: () => Promise<string>,
  reconnectItemId?: string,
): Promise<{ apiKey: string; token: string }> {
  const apiKey = await apiKeyFromStore();
  const clientUserId = await store.getClientUserId();
  const token = await createConnectToken(apiKey, clientUserId, fetch, reconnectItemId);
  return { apiKey, token };
}

export async function syncSavedConnections(
  connections: FinanceConnection[],
  apiKeyFromStore: () => Promise<string>,
  onCheckpoint: (count: number) => void,
): Promise<PluggySyncResult[]> {
  const apiKey = await apiKeyFromStore();
  const resultsList: PluggySyncResult[] = [];
  for (const conn of connections) {
    resultsList.push(
      await syncPluggyItem(apiKey, conn.pluggy_item_id, onCheckpoint, {
        mode: 'manual',
        connectionId: conn.id,
        lastSyncAt: conn.last_sync_at,
        lastBankRefreshAt: conn.last_bank_refresh_at,
        onRefreshApiKey: apiKeyFromStore,
      }),
    );
  }
  return resultsList;
}
