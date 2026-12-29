import type { User } from '../types';

/**
 * Digest FNV-1a 32-bit em hex para deduplicar URLs de callback OAuth
 * sem persistir access/refresh tokens em texto claro no AsyncStorage.
 */
export function hashOAuthCallbackUrl(rawUrl: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < rawUrl.length; i += 1) {
    hash ^= rawUrl.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export interface CallbackStorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const LAST_OAUTH_CALLBACK_DIGEST_KEY = '@vito_last_oauth_cb_digest';

export class OAuthCallbackTracker {
  private memoryDigests = new Set<string>();

  /**
   * Marca uma URL de callback OAuth como consumida apenas na primeira chamada.
   * Retorna `true` se o chamador obteve exclusividade; `false` se duplicada/rejogada.
   */
  async claim(rawUrl: string | null | undefined, storage?: CallbackStorageLike): Promise<boolean> {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    const digest = hashOAuthCallbackUrl(rawUrl.trim());
    if (this.memoryDigests.has(digest)) {
      return false;
    }

    if (storage) {
      try {
        const persisted = await storage.getItem(LAST_OAUTH_CALLBACK_DIGEST_KEY);
        if (persisted === digest) {
          this.memoryDigests.add(digest);
          return false;
        }
      } catch {
        // Ignora falha de leitura no fallback
      }
    }

    this.memoryDigests.add(digest);
    if (storage) {
      await storage.setItem(LAST_OAUTH_CALLBACK_DIGEST_KEY, digest).catch(() => {});
    }
    return true;
  }

  /** Marca como consumida de forma síncrona (ex.: antes de retorno de browser OAuth). */
  claimSync(rawUrl: string | null | undefined, storage?: CallbackStorageLike): boolean {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    const digest = hashOAuthCallbackUrl(rawUrl.trim());
    if (this.memoryDigests.has(digest)) {
      return false;
    }
    this.memoryDigests.add(digest);
    if (storage) {
      void storage.setItem(LAST_OAUTH_CALLBACK_DIGEST_KEY, digest).catch(() => {});
    }
    return true;
  }

  isClaimedSync(rawUrl: string | null | undefined): boolean {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    return this.memoryDigests.has(hashOAuthCallbackUrl(rawUrl.trim()));
  }
}

export const sharedOAuthCallbackTracker = new OAuthCallbackTracker();

/**
 * Valida se o payload de autenticação contém usuário válido e token não corrompido
 * antes de gravar no storage ou promover a navegação para a área autenticada.
 */
export function hasValidAuthSessionPayload(payload: {
  user?: Partial<User> | null;
  accessToken?: string | null;
  token?: string | null;
}): boolean {
  const userId = payload?.user?.id;
  if (typeof userId !== 'string' || userId.trim() === '' || userId === 'undefined' || userId === 'null') {
    return false;
  }
  const rawToken = (payload.accessToken ?? payload.token ?? '').trim();
  if (!rawToken || rawToken === 'undefined' || rawToken === 'null') {
    return false;
  }
  return true;
}

/**
 * Decide no bootstrap se a sessão em cache pode entrar otimisticamente antes de /auth/me.
 * Re-avalia os tokens atuais (pós ensureFreshToken) para não entrar com refresh token já limpo.
 */
export function canRestoreCachedSession(params: {
  cachedUser: Partial<User> | null;
  currentAccessToken: string | null;
  currentRefreshToken: string | null;
  accessTokenExpired: boolean;
}): boolean {
  if (!params.cachedUser?.id) return false;
  if (params.currentRefreshToken) return true;
  if (!params.currentAccessToken) return false;
  return !params.accessTokenExpired;
}
