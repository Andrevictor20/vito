import AsyncStorage from '@react-native-async-storage/async-storage';

export interface SnapshotEnvelope<T> {
  data: T;
  updatedAtMs: number;
}

export interface LocalSnapshotStore {
  read<T>(key: string): Promise<SnapshotEnvelope<T> | null>;
  write<T>(key: string, data: T): Promise<void>;
  remove(key: string): Promise<void>;
}

const PREFIX = '@vito2:snapshot:';

/**
 * Implementação OTA-safe sobre AsyncStorage (Regra L-005).
 * Pronta para substituição transparente por react-native-mmkv no Plano 05.
 */
export const asyncStorageSnapshotStore: LocalSnapshotStore = {
  async read<T>(key: string): Promise<SnapshotEnvelope<T> | null> {
    try {
      const raw = await AsyncStorage.getItem(PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SnapshotEnvelope<T>;
      if (typeof parsed?.updatedAtMs !== 'number') return null;
      return parsed;
    } catch {
      return null;
    }
  },

  async write<T>(key: string, data: T): Promise<void> {
    try {
      const env: SnapshotEnvelope<T> = { data, updatedAtMs: Date.now() };
      await AsyncStorage.setItem(PREFIX + key, JSON.stringify(env));
    } catch {
      // Cache local é best-effort e nunca deve bloquear o fluxo principal.
    }
  },

  async remove(key: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(PREFIX + key);
    } catch {
      // noop
    }
  },
};

export function formatUpdatedAgo(updatedAtMs: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - updatedAtMs) / 1000));
  if (diffSec < 60) return 'Atualizado agora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Atualizado há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  return `Atualizado há ${diffHours} h`;
}
