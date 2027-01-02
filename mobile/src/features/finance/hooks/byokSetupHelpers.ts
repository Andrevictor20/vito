import { Linking } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { detectSwappedKeysCandidate, extractPluggyKeyCandidates, isPluggyUuid, normalizeKey } from '../utils/pluggyKeys';
import { authenticate, listItems, PluggyError } from '../services/pluggyService';
import { syncPluggyItem, type PluggySyncResult } from '../services/pluggySync';
import type { FinanceConnection } from '../types/finance';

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
  return banks.length > 0 ? banks : ['Pluggy Passport'];
}

export function formatByokError(err: unknown, fallback: string): string {
  if (err instanceof PluggyError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export async function openExternalUrlSafe(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url).catch(() => {});
  }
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

export function spliceItemIds(prev: string[], index: number, values: string[]): string[] {
  const next = [...prev];
  next.splice(index, 1, ...values);
  return Array.from(new Set(next));
}

export interface ClassifiedByokOutcome {
  succeeded: PluggySyncResult[];
  errorMessage?: string;
  partialWarning?: string;
}

export function classifyByokSyncOutcome(
  resultsList: PluggySyncResult[],
  explicitErrors: string[],
): ClassifiedByokOutcome {
  const succeeded = resultsList.filter((r) => !r.needsReconnect && r.accountsCount > 0);
  const failed = resultsList.filter((r) => r.needsReconnect || r.accountsCount === 0);

  if (succeeded.length === 0) {
    const reasons = [
      ...explicitErrors,
      ...failed.map((r) => {
        const label = r.institutionName || r.itemId.slice(0, 8) || 'Banco';
        return `${label}: ${r.errorMessage || 'Login falhou ou nenhuma conta foi retornada pelo Pluggy Passport.'}`;
      }),
    ].filter(Boolean);
    return {
      succeeded,
      errorMessage:
        reasons[0] ||
        'Não foi possível conectar nenhum banco. Verifique no Pluggy Passport se o login do banco está ativo e liberado em Acesso à API.',
    };
  }

  let partialWarning = '';
  if (failed.length > 0 || explicitErrors.length > 0) {
    const warnParts = [
      ...explicitErrors,
      ...failed.map((r) => `${r.institutionName || r.itemId.slice(0, 8)} (${r.errorMessage || 'falhou'})`),
    ];
    partialWarning = `Alguns bancos não puderam ser importados: ${warnParts.join(' · ')}`;
  }

  return { succeeded, partialWarning };
}

export async function syncPassportItemIds(
  validIds: string[],
  apiKey: string,
  apiKeyFromStore: () => Promise<string>,
  onCheckpoint: (count: number) => void,
): Promise<{ resultsList: PluggySyncResult[]; explicitErrors: string[] }> {
  const opts = { mode: 'manual' as const, onRefreshApiKey: apiKeyFromStore };
  const resultsList: PluggySyncResult[] = [];
  const explicitErrors: string[] = [];

  for (const id of validIds) {
    try {
      const res = await syncPluggyItem(apiKey, id, onCheckpoint, opts);
      resultsList.push(res);
    } catch (itemErr) {
      explicitErrors.push(formatByokError(itemErr, `Falha no Item ID ${id.slice(0, 8)}.`));
    }
  }
  return { resultsList, explicitErrors };
}

export async function authenticateWithSwapFallback(
  id: string,
  sec: string,
): Promise<{ finalId: string; finalSec: string; note: string; discoveredIds: string[] }> {
  let finalId = id;
  let finalSec = sec;
  let note = '';
  let apiKey = '';
  try {
    apiKey = await authenticate(finalId, finalSec);
  } catch (err) {
    const swapped = detectSwappedKeysCandidate(finalId, finalSec);
    if (err instanceof PluggyError && err.kind === 'invalid_keys' && swapped) {
      apiKey = await authenticate(swapped.clientId, swapped.clientSecret);
      finalId = swapped.clientId;
      finalSec = swapped.clientSecret;
      note = 'Ordem corrigida automaticamente (Client ID e Client Secret). ';
    } else {
      throw err;
    }
  }
  const discovered = await listItems(apiKey).catch(() => []);
  const discoveredIds = discovered.map((it) => normalizeKey(it.id)).filter(isPluggyUuid);
  return { finalId, finalSec, note, discoveredIds };
}
