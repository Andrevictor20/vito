import AsyncStorage from '@react-native-async-storage/async-storage';

export interface SnapshotEnvelope<T> {
  data: T;
  updatedAtMs: number;
}

export interface LocalSnapshotStore {
  read<T>(key: string): Promise<SnapshotEnvelope<T> | null>;
  write<T>(key: string, data: T): Promise<void>;
  remove(key: string): Promise<void>;
  readonly backend: 'mmkv' | 'async-storage';
}

const PREFIX = '@vito2:snapshot:';

interface MMKVLike {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  delete(key: string): void;
}

let cachedMmkv: MMKVLike | null | undefined;

function getMmkvInstance(): MMKVLike | null {
  if (cachedMmkv !== undefined) return cachedMmkv;
  try {
    // Carregamento dinâmico protegido (Regra L-005): nunca quebra OTA, Web ou testes Node.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-mmkv') as { MMKV?: new (opts: { id: string }) => MMKVLike };
    if (mod?.MMKV) {
      cachedMmkv = new mod.MMKV({ id: 'vito2-snapshots' });
      return cachedMmkv;
    }
  } catch {
    // Módulo nativo ausente no runtime atual; usa AsyncStorage.
  }
  cachedMmkv = null;
  return null;
}

export function isMMKVAvailable(): boolean {
  return getMmkvInstance() !== null;
}

/**
 * SnapshotStore com backend MMKV (<50ms cold start em build nativo) e fallback automático
 * para AsyncStorage em OTA/Web/Node (Regra L-005).
 */
export const asyncStorageSnapshotStore: LocalSnapshotStore = {
  get backend(): 'mmkv' | 'async-storage' {
    return isMMKVAvailable() ? 'mmkv' : 'async-storage';
  },

  async read<T>(key: string): Promise<SnapshotEnvelope<T> | null> {
    try {
      const mmkv = getMmkvInstance();
      const raw = mmkv
        ? mmkv.getString(PREFIX + key) ?? null
        : await AsyncStorage.getItem(PREFIX + key);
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
      const serialized = JSON.stringify(env);
      const mmkv = getMmkvInstance();
      if (mmkv) {
        mmkv.set(PREFIX + key, serialized);
        return;
      }
      await AsyncStorage.setItem(PREFIX + key, serialized);
    } catch {
      // Cache local é best-effort e nunca deve bloquear o fluxo principal.
    }
  },

  async remove(key: string): Promise<void> {
    try {
      const mmkv = getMmkvInstance();
      if (mmkv) {
        mmkv.delete(PREFIX + key);
        return;
      }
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
