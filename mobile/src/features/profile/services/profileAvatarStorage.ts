import AsyncStorage from '@react-native-async-storage/async-storage';

const LEGACY_CUSTOM_AVATAR_KEY = '@vito_custom_avatar_uri';
const LEGACY_HIDE_GOOGLE_AVATAR_KEY = '@vito_hide_google_avatar';

function avatarKeysForUser(userId: string) {
  const safeId = userId.trim();
  return {
    customKey: `@vito_custom_avatar_uri_${safeId}`,
    hideGoogleKey: `@vito_hide_google_avatar_${safeId}`,
  };
}

export interface ProfileAvatarOverride {
  customUri: string | null;
  hideGoogle: boolean;
}

/**
 * Remove chaves globais legadas (que vazavam foto entre contas diferentes no mesmo aparelho).
 */
export async function clearLegacyGlobalAvatarStorage(): Promise<void> {
  try {
    await Promise.all([
      AsyncStorage.removeItem(LEGACY_CUSTOM_AVATAR_KEY),
      AsyncStorage.removeItem(LEGACY_HIDE_GOOGLE_AVATAR_KEY),
    ]);
  } catch {
    // noop
  }
}

export async function loadProfileAvatarOverride(
  userId?: string | null
): Promise<ProfileAvatarOverride> {
  await clearLegacyGlobalAvatarStorage();
  if (!userId || !userId.trim()) {
    return { customUri: null, hideGoogle: false };
  }
  try {
    const { customKey, hideGoogleKey } = avatarKeysForUser(userId);
    const [customUri, hideRaw] = await Promise.all([
      AsyncStorage.getItem(customKey),
      AsyncStorage.getItem(hideGoogleKey),
    ]);
    return {
      customUri: customUri || null,
      hideGoogle: hideRaw === 'true',
    };
  } catch {
    return { customUri: null, hideGoogle: false };
  }
}

export async function saveCustomAvatar(
  userId: string | null | undefined,
  uri: string
): Promise<void> {
  if (!userId || !userId.trim()) return;
  const { customKey, hideGoogleKey } = avatarKeysForUser(userId);
  await Promise.all([
    clearLegacyGlobalAvatarStorage(),
    AsyncStorage.setItem(customKey, uri),
    AsyncStorage.removeItem(hideGoogleKey),
  ]);
}

export async function clearCustomAvatar(userId: string | null | undefined): Promise<void> {
  if (!userId || !userId.trim()) return;
  const { customKey, hideGoogleKey } = avatarKeysForUser(userId);
  await Promise.all([
    clearLegacyGlobalAvatarStorage(),
    AsyncStorage.removeItem(customKey),
    AsyncStorage.setItem(hideGoogleKey, 'true'),
  ]);
}

export async function useGoogleAvatar(userId: string | null | undefined): Promise<void> {
  if (!userId || !userId.trim()) return;
  const { customKey, hideGoogleKey } = avatarKeysForUser(userId);
  await Promise.all([
    clearLegacyGlobalAvatarStorage(),
    AsyncStorage.removeItem(customKey),
    AsyncStorage.removeItem(hideGoogleKey),
  ]);
}

/**
 * Resolve URLs relativas do backend (ex.: `/api/v1/public/avatars/{userID}?v=...`)
 * contra a `baseUrl` ativa da API, preservando URLs absolutas (`http`, `https`, `data`, `file`).
 */
export function resolveMediaUrl(
  rawUrl: string | null | undefined,
  baseUrl?: string | null
): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('file:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    const cleanBase = (baseUrl || '').replace(/\/$/, '');
    return cleanBase ? `${cleanBase}${trimmed}` : trimmed;
  }
  return trimmed;
}

export function resolveEffectiveAvatarUrl(
  googleUrl: string | null | undefined,
  customUri: string | null | undefined,
  hideGoogle: boolean,
  baseUrl?: string | null
): string | null {
  if (customUri) return resolveMediaUrl(customUri, baseUrl);
  if (hideGoogle) return null;
  return resolveMediaUrl(googleUrl, baseUrl);
}
