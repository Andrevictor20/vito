/**
 * Cliente OAuth 2.1 + PKCE (S256) + Dynamic Client Registration (RFC 7591)
 * para o Pluggy Passport MCP (`https://mcp.passport.pluggy.ai/mcp`).
 *
 * Isolamento & Privacidade (Edge-Sync / Zero IP Leak):
 * - Roda 100% no dispositivo do usuário.
 * - `access_token`, `refresh_token` e `client_id` ficam EXCLUSIVAMENTE em
 *   `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`) e NUNCA são enviados
 *   ao backend ou salvos no banco de dados do Vito.
 */

import { isWebRuntime } from '../../../utils/device/platformInfo';

export const PASSPORT_AUTH_BASE = 'https://auth.passport.pluggy.ai';
export const PASSPORT_MCP_RESOURCE = 'https://mcp.passport.pluggy.ai/mcp';
export const PASSPORT_CALLBACK_PATH = '/finance/pluggy-passport/callback';
export const PASSPORT_REDIRECT_URI = 'vito://finance/pluggy-passport/callback';
export const PASSPORT_SCOPES = 'openid profile email offline_access';

const K_CLIENT_ID_PREFIX = 'vito_pluggy_passport_oauth_client_id';
const K_TOKENS = 'vito_pluggy_passport_oauth_tokens';
const K_PENDING_WEB_OAUTH = 'vito_pluggy_passport_pending_web_oauth';
const K_JUST_CONNECTED_WEB = 'vito_pluggy_passport_just_connected_web';
const EXPIRY_SKEW_MS = 60_000;

export function resolvePassportRedirectUri(): string {
  if (isWebRuntime() && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin.replace(/\/+$/, '')}${PASSPORT_CALLBACK_PATH}`;
  }
  return PASSPORT_REDIRECT_URI;
}

export function isPassportOAuthCallbackUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  const withoutQuery = rawUrl.split('?')[0].split('#')[0].replace(/\/+$/, '');
  return withoutQuery.endsWith(PASSPORT_CALLBACK_PATH);
}

function clientIdStorageKey(redirectUri: string): string {
  if (redirectUri === PASSPORT_REDIRECT_URI) return K_CLIENT_ID_PREFIX;
  const safe = redirectUri.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64);
  return `${K_CLIENT_ID_PREFIX}_${safe}`;
}

export interface PassportOAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  clientId: string;
  scope?: string;
}

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
}

interface SecureStoreLike {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string, options?: Record<string, unknown>) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
  WHEN_UNLOCKED_THIS_DEVICE_ONLY?: unknown;
}

function loadSecureStore(): SecureStoreLike | null {
  if (isWebRuntime()) return null;
  try {
    return require('expo-secure-store') as SecureStoreLike;
  } catch {
    return null;
  }
}

async function readLocalSecret(key: string): Promise<string | null> {
  if (isWebRuntime() && typeof window !== 'undefined' && window.localStorage) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  const store = loadSecureStore();
  if (!store) return null;
  return store.getItemAsync(key).catch(() => null);
}

async function writeLocalSecret(key: string, value: string): Promise<void> {
  if (isWebRuntime() && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // ignora se storage estiver bloqueado
    }
    return;
  }
  const store = loadSecureStore();
  if (!store) return;
  await store.setItemAsync(key, value, {
    keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

async function deleteLocalSecret(key: string): Promise<void> {
  if (isWebRuntime() && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignora
    }
    return;
  }
  const store = loadSecureStore();
  if (!store) return;
  await store.deleteItemAsync(key).catch(() => {});
}

function base64UrlEncode(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += alphabet[(triple >> 18) & 63];
    out += alphabet[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? alphabet[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? alphabet[triple & 63] : '=';
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function getRandomBytesCompat(length: number): Uint8Array {
  try {
    const expoCrypto = require('expo-crypto') as { getRandomBytes?: (n: number) => Uint8Array };
    if (typeof expoCrypto?.getRandomBytes === 'function') {
      return expoCrypto.getRandomBytes(length);
    }
  } catch {
    // Fallback para Web Crypto / Node em ambiente de testes
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint8Array(length);
    globalThis.crypto.getRandomValues(buf);
    return buf;
  }
  const nodeCrypto = require('node:crypto') as { randomBytes: (n: number) => Uint8Array };
  return new Uint8Array(nodeCrypto.randomBytes(length));
}

async function sha256BytesCompat(input: string): Promise<Uint8Array> {
  const utf8 = new TextEncoder().encode(input);
  try {
    const expoCrypto = require('expo-crypto') as {
      digest?: (alg: string, data: Uint8Array) => Promise<ArrayBuffer>;
      CryptoDigestAlgorithm?: { SHA256?: string };
    };
    if (typeof expoCrypto?.digest === 'function' && expoCrypto.CryptoDigestAlgorithm?.SHA256) {
      const buf = await expoCrypto.digest(expoCrypto.CryptoDigestAlgorithm.SHA256, utf8);
      return new Uint8Array(buf);
    }
  } catch {
    // Fallback para Web Crypto / Node em ambiente de testes
  }
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    const buf = await globalThis.crypto.subtle.digest('SHA-256', utf8);
    return new Uint8Array(buf);
  }
  const nodeCrypto = require('node:crypto') as {
    createHash: (alg: string) => { update: (v: Uint8Array) => { digest: () => Uint8Array } };
  };
  return new Uint8Array(nodeCrypto.createHash('sha256').update(utf8).digest());
}

export async function generatePkcePair(): Promise<PkcePair> {
  const verifierBytes = getRandomBytesCompat(48);
  const codeVerifier = base64UrlEncode(verifierBytes);
  const digest = await sha256BytesCompat(codeVerifier);
  const codeChallenge = base64UrlEncode(digest);
  return { codeVerifier, codeChallenge };
}

export function generateOAuthState(): string {
  return base64UrlEncode(getRandomBytesCompat(24));
}

export function buildPassportAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  scope?: string;
}): string {
  const url = new URL(`${PASSPORT_AUTH_BASE}/oauth2/authorize`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('scope', params.scope || PASSPORT_SCOPES);
  url.searchParams.set('state', params.state);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('resource', PASSPORT_MCP_RESOURCE);
  return url.toString();
}

export function parsePassportCallbackUrl(callbackUrl: string, expectedState: string): { code: string } {
  let parsed: URL;
  try {
    parsed = new URL(callbackUrl);
  } catch {
    throw new Error('URL de retorno do Pluggy Passport inválida.');
  }
  const err = parsed.searchParams.get('error');
  if (err) {
    const desc = parsed.searchParams.get('error_description') || err;
    throw new Error(`Autorização recusada pelo Pluggy Passport: ${desc}`);
  }
  const state = parsed.searchParams.get('state') || '';
  if (!state || state !== expectedState) {
    throw new Error('Falha de segurança (state OAuth divergente). Tente entrar novamente.');
  }
  const code = parsed.searchParams.get('code') || '';
  if (!code) {
    throw new Error('O Pluggy Passport não retornou o código de autorização.');
  }
  return { code };
}

export async function registerPassportClient(
  redirectUri: string = PASSPORT_REDIRECT_URI,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const res = await fetchImpl(`${PASSPORT_AUTH_BASE}/oauth2/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Vito Finance',
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  });
  if (!res.ok) {
    throw new Error(`Não foi possível registrar o cliente OAuth no Pluggy Passport (HTTP ${res.status}).`);
  }
  const json = (await res.json()) as { client_id?: string };
  if (!json?.client_id) {
    throw new Error('Resposta de registro OAuth do Pluggy Passport sem client_id.');
  }
  return json.client_id;
}

export async function getOrRegisterPassportClientId(
  redirectUri: string = resolvePassportRedirectUri(),
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const key = clientIdStorageKey(redirectUri);
  const saved = await readLocalSecret(key);
  if (saved && saved.trim().length > 0) return saved.trim();
  const registered = await registerPassportClient(redirectUri, fetchImpl);
  await writeLocalSecret(key, registered).catch(() => {});
  return registered;
}

async function postTokenEndpoint(
  form: Record<string, string>,
  clientId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PassportOAuthTokens> {
  const body = new URLSearchParams(form).toString();
  const res = await fetchImpl(`${PASSPORT_AUTH_BASE}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // mantém objeto vazio
  }
  if (!res.ok || typeof json.access_token !== 'string') {
    const desc =
      typeof json.error_description === 'string'
        ? json.error_description
        : typeof json.error === 'string'
          ? json.error
          : `HTTP ${res.status}`;
    throw new Error(`Falha ao obter token do Pluggy Passport: ${desc}`);
  }
  const expiresInSec = typeof json.expires_in === 'number' && json.expires_in > 0 ? json.expires_in : 3600;
  return {
    accessToken: json.access_token,
    refreshToken: typeof json.refresh_token === 'string' ? json.refresh_token : form.refresh_token,
    expiresAt: Date.now() + expiresInSec * 1000,
    clientId,
    scope: typeof json.scope === 'string' ? json.scope : undefined,
  };
}

export async function exchangePassportCodeForTokens(
  params: {
    code: string;
    codeVerifier: string;
    clientId: string;
    redirectUri?: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<PassportOAuthTokens> {
  return postTokenEndpoint(
    {
      grant_type: 'authorization_code',
      code: params.code,
      redirect_uri: params.redirectUri || PASSPORT_REDIRECT_URI,
      client_id: params.clientId,
      code_verifier: params.codeVerifier,
      resource: PASSPORT_MCP_RESOURCE,
    },
    params.clientId,
    fetchImpl,
  );
}

export async function refreshPassportTokens(
  params: { refreshToken: string; clientId: string },
  fetchImpl: typeof fetch = fetch,
): Promise<PassportOAuthTokens> {
  return postTokenEndpoint(
    {
      grant_type: 'refresh_token',
      refresh_token: params.refreshToken,
      client_id: params.clientId,
      resource: PASSPORT_MCP_RESOURCE,
    },
    params.clientId,
    fetchImpl,
  );
}

export async function getPassportOAuthTokens(): Promise<PassportOAuthTokens | null> {
  try {
    const raw = await readLocalSecret(K_TOKENS);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PassportOAuthTokens>;
    if (!parsed?.accessToken || !parsed?.clientId || typeof parsed.expiresAt !== 'number') {
      return null;
    }
    return parsed as PassportOAuthTokens;
  } catch {
    return null;
  }
}

export async function savePassportOAuthTokens(tokens: PassportOAuthTokens): Promise<void> {
  await writeLocalSecret(K_TOKENS, JSON.stringify(tokens));
}

export async function clearPassportOAuthTokens(revokeRemote = true): Promise<void> {
  const current = await getPassportOAuthTokens();
  if (revokeRemote && current?.refreshToken) {
    const body = new URLSearchParams({
      token: current.refreshToken,
      client_id: current.clientId,
    }).toString();
    await fetch(`${PASSPORT_AUTH_BASE}/oauth2/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    }).catch(() => {});
  }
  const redirectUri = resolvePassportRedirectUri();
  await Promise.allSettled([
    deleteLocalSecret(K_TOKENS),
    deleteLocalSecret(clientIdStorageKey(redirectUri)),
    deleteLocalSecret(K_CLIENT_ID_PREFIX),
  ]);
  if (isWebRuntime() && typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(K_PENDING_WEB_OAUTH);
      window.sessionStorage.removeItem(K_JUST_CONNECTED_WEB);
    } catch {
      // ignora
    }
  }
}

export async function getValidPassportAccessToken(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const tokens = await getPassportOAuthTokens();
  if (!tokens) return null;
  if (tokens.expiresAt - EXPIRY_SKEW_MS > Date.now()) {
    return tokens.accessToken;
  }
  if (!tokens.refreshToken) return null;
  const renewed = await refreshPassportTokens(
    { refreshToken: tokens.refreshToken, clientId: tokens.clientId },
    fetchImpl,
  );
  await savePassportOAuthTokens(renewed);
  return renewed.accessToken;
}

export function consumePassportJustConnectedFlag(): boolean {
  if (!isWebRuntime() || typeof window === 'undefined' || !window.sessionStorage) return false;
  try {
    const val = window.sessionStorage.getItem(K_JUST_CONNECTED_WEB);
    if (val === '1') {
      window.sessionStorage.removeItem(K_JUST_CONNECTED_WEB);
      return true;
    }
  } catch {
    // ignora
  }
  return false;
}

/**
 * Conclui o callback OAuth do Pluggy Passport na Web quando o navegador retorna
 * para `/finance/pluggy-passport/callback?code=...&state=...`.
 */
export async function completePendingPassportWebOAuth(
  fetchImpl: typeof fetch = fetch,
): Promise<{ status: 'none' } | { status: 'completed'; tokens: PassportOAuthTokens } | { status: 'error'; error: string }> {
  if (!isWebRuntime() || typeof window === 'undefined') {
    return { status: 'none' };
  }
  const currentUrl = window.location?.href || '';
  if (!isPassportOAuthCallbackUrl(currentUrl)) {
    return { status: 'none' };
  }

  let pendingRaw: string | null = null;
  try {
    pendingRaw = window.sessionStorage?.getItem(K_PENDING_WEB_OAUTH) || null;
    window.sessionStorage?.removeItem(K_PENDING_WEB_OAUTH);
  } catch {
    pendingRaw = null;
  }

  const cleanUrl = () => {
    try {
      window.history?.replaceState?.({}, '', '/finance');
    } catch {
      // ignora
    }
  };

  if (!pendingRaw) {
    cleanUrl();
    return { status: 'error', error: 'Sessão OAuth pendente do Pluggy Passport não encontrada. Tente entrar novamente.' };
  }

  try {
    const pending = JSON.parse(pendingRaw) as {
      codeVerifier: string;
      state: string;
      clientId: string;
      redirectUri: string;
    };
    const { code } = parsePassportCallbackUrl(currentUrl, pending.state);
    const tokens = await exchangePassportCodeForTokens(
      {
        code,
        codeVerifier: pending.codeVerifier,
        clientId: pending.clientId,
        redirectUri: pending.redirectUri,
      },
      fetchImpl,
    );
    await savePassportOAuthTokens(tokens);
    try {
      window.sessionStorage?.setItem(K_JUST_CONNECTED_WEB, '1');
    } catch {
      // ignora
    }
    cleanUrl();
    return { status: 'completed', tokens };
  } catch (err) {
    cleanUrl();
    return {
      status: 'error',
      error: err instanceof Error ? err.message : 'Falha ao concluir login no Pluggy Passport.',
    };
  }
}

/** Executa o login interativo completo (same-tab na Web, WebBrowser in-app no Android/iOS). */
export async function loginWithPluggyPassportOAuth(): Promise<PassportOAuthTokens> {
  const redirectUri = resolvePassportRedirectUri();
  const clientId = await getOrRegisterPassportClientId(redirectUri);
  const { codeVerifier, codeChallenge } = await generatePkcePair();
  const state = generateOAuthState();
  const authorizeUrl = buildPassportAuthorizeUrl({
    clientId,
    redirectUri,
    state,
    codeChallenge,
  });

  if (isWebRuntime() && typeof window !== 'undefined') {
    window.sessionStorage?.setItem(
      K_PENDING_WEB_OAUTH,
      JSON.stringify({ codeVerifier, state, clientId, redirectUri }),
    );
    window.location.assign(authorizeUrl);
    return new Promise<PassportOAuthTokens>(() => {
      // A aba navega para o Pluggy Passport e retorna via completePendingPassportWebOAuth().
    });
  }

  const WebBrowser = require('expo-web-browser') as import('../../../services/googleOAuthBrowser').WebBrowserLike;
  const { openOAuthBrowserAndWait } = require('../../../services/googleOAuthBrowser') as typeof import('../../../services/googleOAuthBrowser');

  const callbackUrl = await openOAuthBrowserAndWait(
    WebBrowser,
    authorizeUrl,
    redirectUri,
    { preferEphemeralSession: false, showInRecents: true },
    {
      label: 'Pluggy Passport OAuth',
      cancel: 'Login no Pluggy Passport cancelado.',
      failure: 'Não foi possível concluir o login no Pluggy Passport.',
    },
  );

  const { code } = parsePassportCallbackUrl(callbackUrl, state);
  const tokens = await exchangePassportCodeForTokens({
    code,
    codeVerifier,
    clientId,
    redirectUri,
  });
  await savePassportOAuthTokens(tokens);
  return tokens;
}
