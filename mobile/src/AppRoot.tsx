import React, { useCallback, useState, useEffect, useRef } from 'react';
import { Linking, StyleSheet, View, Platform, StatusBar as RNStatusBar } from 'react-native';
import * as Haptics from 'expo-haptics';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { NavigationContainer, NavigatorScreenParams, type LinkingOptions } from '@react-navigation/native';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MascotSkinProvider, useMascotSkin } from './context/MascotSkinContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { RootNavigator } from './navigation/RootNavigator';
import { navigationRef } from './navigation/navigationRef';
import { tokens } from './theme/tokens';
import { api, DEFAULT_SERVER_URL, CLOUDFLARE_SERVER_URL, PI_SERVER_URL, isCloudServer } from './services/api';
import { isGoogleOAuthCallbackUrl } from './services/googleOAuthCallback';
import {
  completePendingPassportWebOAuth,
  isPassportOAuthCallbackUrl,
} from './features/finance/services/passportMcpOAuth';
import { tabNavigationBus } from './services/dataSync';
import { notificationService } from './features/notifications/services/notificationService';
import { UpdateBanner } from './components/common/UpdateBanner';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { PrivacyScreenShield } from './components/common/PrivacyScreenShield';
import { SplashScreen } from './features/auth/screens/SplashScreen';
import { requestFirstLoginNativePermissions } from './features/auth/services/nativePermissionsBootstrap';
import { hasPromptedPostLoginPerms } from './features/auth/utils/onboardingStorage';

export type MainTabParamList = {
  chat: undefined;
  calendar: undefined;
  tasks: undefined;
  finance: undefined;
  triggers: undefined;
  booking: undefined;
  profile: undefined;
};

export type RootStackParamList = {
  auth: undefined;
  main: NavigatorScreenParams<MainTabParamList>;
  aiProviders: undefined;
  integrations: undefined;
  feed: undefined;
  routineDetail2: { routineId?: string };
};

const linking: LinkingOptions<RootStackParamList> = {
  prefixes: [
    'vito://',
    'https://vito.rasppi.cloud',
    ...(typeof window !== 'undefined' && window.location?.origin ? [window.location.origin] : []),
  ],
  async getInitialURL() {
    const url = await Linking.getInitialURL();
    if (!url || isGoogleOAuthCallbackUrl(url) || isPassportOAuthCallbackUrl(url)) return null;
    tabNavigationBus.navigateFromUrl(url);
    return url;
  },
  subscribe(listener) {
    const sub = Linking.addEventListener('url', ({ url }) => {
      if (!isGoogleOAuthCallbackUrl(url) && !isPassportOAuthCallbackUrl(url)) {
        tabNavigationBus.navigateFromUrl(url);
        listener(url);
      }
    });
    return () => sub.remove();
  },
  config: {
    screens: {
      auth: 'auth',
      main: {
        screens: {
          chat: 'chat',
          calendar: 'calendar',
          tasks: 'tasks',
          finance: 'finance',
          triggers: 'routines',
          booking: 'booking',
          profile: 'profile',
        },
      },
    },
  },
};

const MainNavigator: React.FC<{ fontsReady: boolean }> = ({ fontsReady }) => {
  const { user, isInitialLoading } = useAuth();
  const { isDark, colors } = useTheme();
  const { syncFromServer: syncMascotSkin } = useMascotSkin();
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [splashDone, setSplashDone] = useState(false);
  const handleSplashFinish = useCallback(() => setSplashDone(true), []);
  const syncedMascotUserRef = useRef<string | null>(null);
  const promptedPermsUserRef = useRef<string | null>(null);

  useEffect(() => {
    const currentId = user?.id ?? null;
    if (!currentId) {
      syncedMascotUserRef.current = null;
      promptedPermsUserRef.current = null;
      return;
    }

    if (syncedMascotUserRef.current !== currentId) {
      syncedMascotUserRef.current = currentId;
      void syncMascotSkin();
    }

    if (isInitialLoading || !splashDone || promptedPermsUserRef.current === currentId) {
      return;
    }
    promptedPermsUserRef.current = currentId;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    hasPromptedPostLoginPerms()
      .then((prompted) => {
        if (cancelled) return;
        if (!prompted) {
          timer = setTimeout(() => {
            if (!cancelled) {
              void requestFirstLoginNativePermissions();
            }
          }, 300);
        } else {
          notificationService.syncPushTokenWithBackend().catch(() => {});
        }
      })
      .catch(() => {
        notificationService.syncPushTokenWithBackend().catch(() => {});
      });

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [user?.id, isInitialLoading, splashDone]);

  useEffect(() => {
    // Sincroniza a URL ativa com a instância inicializada da API
    const current = api.getBaseUrl();
    if (current && current !== serverUrl) {
      setServerUrl(current);
    }
  }, [isInitialLoading]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    void completePendingPassportWebOAuth().then((res) => {
      if (res.status === 'completed') {
        tabNavigationBus.navigateFromUrl('vito://finance');
      }
    });
  }, []);

  const toggleServer = async () => {
    const nextUrl = isCloudServer(serverUrl) ? PI_SERVER_URL : CLOUDFLARE_SERVER_URL;
    setServerUrl(nextUrl);
    await api.setBaseUrl(nextUrl);
  };

  const appReady = fontsReady && !isInitialLoading;

  return (
    <View style={[styles.safeArea, { backgroundColor: colors.surface }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <UpdateBanner />
      {appReady && (
        <NavigationContainer linking={linking} ref={navigationRef}>
          <RootNavigator serverUrl={serverUrl} onToggleServer={toggleServer} />
        </NavigationContainer>
      )}
      {(!appReady || !splashDone) && (
        <SplashScreen autoDismiss={appReady} durationMs={1250} onFinish={handleSplashFinish} />
      )}
      <PrivacyScreenShield />
    </View>
  );
};

import {
  useFonts,
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  Outfit_700Bold,
  Outfit_800ExtraBold,
} from '@expo-google-fonts/outfit';
import { GeistMono_400Regular, GeistMono_500Medium, GeistMono_600SemiBold, GeistMono_700Bold } from '@expo-google-fonts/geist-mono';

export const AppRoot: React.FC = () => {
  const [fontsLoaded, fontError] = useFonts({
    Outfit: Outfit_400Regular,
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
    Outfit_800ExtraBold,
    // Aliases legados para garantir que todo componente que ainda referencia Inter renderize em Outfit
    Inter: Outfit_400Regular,
    Inter_400Regular: Outfit_400Regular,
    Inter_500Medium: Outfit_500Medium,
    Inter_600SemiBold: Outfit_600SemiBold,
    Inter_700Bold: Outfit_700Bold,
    Inter_800ExtraBold: Outfit_800ExtraBold,
    'Geist Mono': GeistMono_400Regular,
    GeistMono_400Regular,
    GeistMono_500Medium,
    GeistMono_600SemiBold,
    GeistMono_700Bold,
  });
  const [fontTimedOut, setFontTimedOut] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof document !== 'undefined' && !document.getElementById('vito-web-motion-css')) {
        const styleEl = document.createElement('style');
        styleEl.id = 'vito-web-motion-css';
        styleEl.textContent = `
          * { -webkit-tap-highlight-color: transparent; }
          html, body {
            overscroll-behavior-y: contain;
            font-family: 'Outfit', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
            -webkit-font-smoothing: antialiased;
            -moz-osx-font-smoothing: grayscale;
          }
          [role="button"], button, [role="tab"] {
            transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease, background-color 160ms ease;
          }
          [role="button"]:active, button:active, [role="tab"]:active {
            transform: scale(0.975);
          }
          ::view-transition-old(root), ::view-transition-new(root) {
            animation: none;
            mix-blend-mode: normal;
          }
          html.vt-switch::view-transition-new(root) { z-index: 2147483647; }
          @media (prefers-reduced-motion: reduce) {
            *, *::before, *::after {
              animation-duration: .01ms !important;
              transition-duration: .01ms !important;
            }
          }
        `;
        document.head.appendChild(styleEl);
      }
      return;
    }
    (globalThis as { __VITO_HAPTICS__?: unknown }).__VITO_HAPTICS__ = Haptics;
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const t = setTimeout(() => setFontTimedOut(true), 1500);
    return () => clearTimeout(t);
  }, [fontsLoaded, fontError]);

  const fontsReady = fontsLoaded || Boolean(fontError) || fontTimedOut;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ErrorBoundary>
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <ThemeProvider>
            <MascotSkinProvider>
              <AuthProvider>
                <MainNavigator fontsReady={fontsReady} />
              </AuthProvider>
            </MascotSkinProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: tokens.colors.surface,
    paddingTop: Platform.OS === 'android' ? (RNStatusBar.currentHeight || 0) : 0,
  },
});
