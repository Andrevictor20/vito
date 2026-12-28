import AsyncStorage from '@react-native-async-storage/async-storage';

const CUSTOM_AVATAR_KEY = '@vito_custom_avatar_uri';
const HIDE_GOOGLE_AVATAR_KEY = '@vito_hide_google_avatar';

export interface ProfileAvatarOverride {
  customUri: string | null;
  hideGoogle: boolean;
}

export async function loadProfileAvatarOverride(): Promise<ProfileAvatarOverride> {
  try {
    const [customUri, hideRaw] = await Promise.all([
      AsyncStorage.getItem(CUSTOM_AVATAR_KEY),
      AsyncStorage.getItem(HIDE_GOOGLE_AVATAR_KEY),
    ]);
    return {
      customUri: customUri || null,
      hideGoogle: hideRaw === 'true',
    };
  } catch {
    return { customUri: null, hideGoogle: false };
  }
}

export async function saveCustomAvatar(uri: string): Promise<void> {
  await Promise.all([
    AsyncStorage.setItem(CUSTOM_AVATAR_KEY, uri),
    AsyncStorage.removeItem(HIDE_GOOGLE_AVATAR_KEY),
  ]);
}

export async function clearCustomAvatar(): Promise<void> {
  await Promise.all([
    AsyncStorage.removeItem(CUSTOM_AVATAR_KEY),
    AsyncStorage.setItem(HIDE_GOOGLE_AVATAR_KEY, 'true'),
  ]);
}

export async function useGoogleAvatar(): Promise<void> {
  await Promise.all([
    AsyncStorage.removeItem(CUSTOM_AVATAR_KEY),
    AsyncStorage.removeItem(HIDE_GOOGLE_AVATAR_KEY),
  ]);
}

export function resolveEffectiveAvatarUrl(
  googleUrl: string | null | undefined,
  customUri: string | null | undefined,
  hideGoogle: boolean
): string | null {
  if (customUri) return customUri;
  if (hideGoogle) return null;
  return googleUrl || null;
}
