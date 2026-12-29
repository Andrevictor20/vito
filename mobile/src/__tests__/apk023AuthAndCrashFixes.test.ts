import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  OAuthCallbackTracker,
  canRestoreCachedSession,
  hasValidAuthSessionPayload,
  hashOAuthCallbackUrl,
  type CallbackStorageLike,
} from '../services/authSessionGuard';

const MOBILE_ROOT = path.resolve(__dirname, '../..');

function createMemoryStorage(): CallbackStorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    async getItem(key: string) {
      return data.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

describe('APK 0.2.3 regression guards: auth loop & clear-data worklet crash', () => {
  it('deduplicates OAuth callback URLs across listeners and app reloads without storing raw tokens', async () => {
    const storage = createMemoryStorage();
    const url = 'vito://oauth/callback?access_token=secret.jwt.token&refresh_token=vrt_123';

    const tracker1 = new OAuthCallbackTracker();
    assert.equal(await tracker1.claim(url, storage), true);
    // Simultaneous global Linking listener must be rejected:
    assert.equal(await tracker1.claim(url, storage), false);

    // After ErrorBoundary / Updates.reloadAsync / Activity recreation, Linking.getInitialURL() replays:
    const trackerAfterReload = new OAuthCallbackTracker();
    assert.equal(await trackerAfterReload.claim(url, storage), false);

    // Distinct new login callback URL is accepted cleanly:
    const freshUrl = 'vito://oauth/callback?access_token=new.jwt.token&refresh_token=vrt_456';
    assert.equal(await trackerAfterReload.claim(freshUrl, storage), true);

    // Persisted digest does not contain sensitive tokens:
    const digest = hashOAuthCallbackUrl(freshUrl);
    assert.match(digest, /^[0-9a-f]{8}$/);
    const serialized = Array.from(storage.data.values()).join('|');
    assert.equal(serialized.includes('secret.jwt.token'), false);
    assert.equal(serialized.includes('vrt_123'), false);
  });

  it('rejects malformed auth payloads and stale expired cached sessions', () => {
    assert.equal(hasValidAuthSessionPayload({ user: { id: 'u1' }, accessToken: 'a.b.c' }), true);
    assert.equal(hasValidAuthSessionPayload({ user: { id: 'undefined' }, accessToken: 'a.b.c' }), false);
    assert.equal(hasValidAuthSessionPayload({ user: { id: 'u1' }, accessToken: 'undefined' }), false);
    assert.equal(hasValidAuthSessionPayload({ user: null, accessToken: 'a.b.c' }), false);

    // Regression: when ensureFreshToken() wiped tokens on 401, bootstrap previously used stale refreshToken
    assert.equal(
      canRestoreCachedSession({
        cachedUser: { id: 'u1' },
        currentAccessToken: null,
        currentRefreshToken: null,
        accessTokenExpired: true,
      }),
      false,
    );
    assert.equal(
      canRestoreCachedSession({
        cachedUser: { id: 'u1' },
        currentAccessToken: 'expired.jwt.token',
        currentRefreshToken: null,
        accessTokenExpired: true,
      }),
      false,
    );
    assert.equal(
      canRestoreCachedSession({
        cachedUser: { id: 'u1' },
        currentAccessToken: null,
        currentRefreshToken: 'vrt_valid',
        accessTokenExpired: true,
      }),
      true,
    );
  });

  it('keeps CountUpText worklet free of synchronous non-worklet JS calls (clear-data crash fix)', () => {
    const src = fs.readFileSync(
      path.join(MOBILE_ROOT, 'src/features/auth/components/onboardingArtParts.tsx'),
      'utf8',
    );
    const reactionStart = src.indexOf('export const CountUpText');
    assert.ok(reactionStart > 0);
    const countUpSlice = src.slice(reactionStart, reactionStart + 900);
    const scheduleCallMatch = countUpSlice.match(/scheduleOnRN\(([^)]+)\)/);
    assert.ok(scheduleCallMatch, 'CountUpText deve agendar atualização na thread JS via scheduleOnRN');
    assert.equal(
      scheduleCallMatch[1].includes('formatBrlCurrency('),
      false,
      'formatBrlCurrency não pode ser executada sincronamente dentro da UI worklet (causa force-close no Android após apagar dados)',
    );
  });

  it('prevents SplashScreen timer reset loops, OAuth deep-link leaks into React Navigation, and R8 bridge stripping', () => {
    const splashSrc = fs.readFileSync(
      path.join(MOBILE_ROOT, 'src/features/auth/screens/SplashScreen.tsx'),
      'utf8',
    );
    assert.equal(splashSrc.includes('onFinishRef'), true);
    assert.equal(splashSrc.includes('emitFinish'), true);

    const appRootSrc = fs.readFileSync(path.join(MOBILE_ROOT, 'src/AppRoot.tsx'), 'utf8');
    assert.equal(appRootSrc.includes('isGoogleOAuthCallbackUrl'), true);
    assert.equal(appRootSrc.includes('handleSplashFinish'), true);

    const onboardingSrc = fs.readFileSync(
      path.join(MOBILE_ROOT, 'src/features/auth/screens/OnboardingScreen.tsx'),
      'utf8',
    );
    assert.equal(onboardingSrc.includes('if (api.getToken())'), true);

    const proguardSrc = fs.readFileSync(
      path.join(MOBILE_ROOT, 'android/app/proguard-rules.pro'),
      'utf8',
    );
    assert.equal(proguardSrc.includes('-keep class com.andrevmp.vito.** { *; }'), true);
  });
});
