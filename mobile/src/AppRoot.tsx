import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, View, Platform, StatusBar as RNStatusBar } from 'react-native';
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
  prefixes: ['vito://', 'https://vito.rasppi.cloud'],
  config: {
    screens: {
      auth: 'auth',
      main: {
        screens: {
          chat: 'chat',
          calendar: 'agenda',
          tasks: 'tarefas',
          finance: 'financas',
          triggers: 'radares',
          booking: 'booking',
          profile: 'perfil',
        },
      },
    },
  },
};

const MainNavigator: React.FC = () => {
  const { user, isInitialLoading } = useAuth();
  const { isDark, colors } = useTheme();
  const { syncFromServer: syncMascotSkin } = useMascotSkin();
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [splashDone, setSplashDone] = useState(false);
  const prevUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    const currentId = user?.id ?? null;
    const prevId = prevUserIdRef.current;
    prevUserIdRef.current = currentId;

    if (!currentId) {
      return;
    }

    void syncMascotSkin();

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    hasPromptedPostLoginPerms()
      .then((prompted) => {
        if (cancelled) return;
        if (!prompted && !isInitialLoading && prevId === null) {
          timer = setTimeout(() => {
            if (!cancelled) {
              void requestFirstLoginNativePermissions();
            }
          }, 450);
        } else if (prompted) {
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
  }, [user?.id, isInitialLoading]);

  useEffect(() => {
    // Sincroniza a URL ativa com a instância inicializada da API
    const current = api.getBaseUrl();
    if (current && current !== serverUrl) {
      setServerUrl(current);
    }
  }, [isInitialLoading]);

  const toggleServer = async () => {
    const nextUrl = isCloudServer(serverUrl) ? PI_SERVER_URL : CLOUDFLARE_SERVER_URL;
    setServerUrl(nextUrl);
    await api.setBaseUrl(nextUrl);
  };

  return (
    <View style={[styles.safeArea, { backgroundColor: colors.surface }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <UpdateBanner />
      {!isInitialLoading && (
        <NavigationContainer linking={linking} ref={navigationRef}>
          <RootNavigator serverUrl={serverUrl} onToggleServer={toggleServer} />
        </NavigationContainer>
      )}
      {(isInitialLoading || !splashDone) && (
        <SplashScreen autoDismiss durationMs={1250} onFinish={() => setSplashDone(true)} />
      )}
      <PrivacyScreenShield />
    </View>
  );
};

import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import { GeistMono_400Regular, GeistMono_500Medium, GeistMono_600SemiBold, GeistMono_700Bold } from '@expo-google-fonts/geist-mono';

export const AppRoot: React.FC = () => {
  const [fontsLoaded, fontError] = useFonts({
    Inter: Inter_400Regular,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    'Geist Mono': GeistMono_400Regular,
    GeistMono_400Regular,
    GeistMono_500Medium,
    GeistMono_600SemiBold,
    GeistMono_700Bold,
  });
  const [fontTimedOut, setFontTimedOut] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    (globalThis as { __VITO_HAPTICS__?: unknown }).__VITO_HAPTICS__ = Haptics;
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const t = setTimeout(() => setFontTimedOut(true), 1500);
    return () => clearTimeout(t);
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError && !fontTimedOut) {
    return (
      <ThemeProvider>
        <SplashScreen autoDismiss={false} />
      </ThemeProvider>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ErrorBoundary>
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <ThemeProvider>
            <MascotSkinProvider>
              <AuthProvider>
                <MainNavigator />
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
