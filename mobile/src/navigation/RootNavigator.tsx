import React from 'react';
import { Easing, Platform, View } from 'react-native';
import {
  createStackNavigator,
  type StackCardStyleInterpolator,
  type StackNavigationProp,
} from '@react-navigation/stack';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { CircularThemeRevealOverlay } from '../theme/vitoMotion';
import { LoginScreen } from '../features/auth/screens/LoginScreen';
import { MainTabs } from './MainTabs';
import { HomeDataProvider } from './HomeDataProvider';
import { AiProvidersScreen } from '../features/profile/screens/AiProvidersScreen';
import { FeedScreen } from '../features/feed/screens/FeedScreen';
import { VitoSheet } from '../components/ui/VitoSheet';
import { ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RoutineDetailView } from '../features/routines/components/RoutineDetailView';
import { Routines2Api } from '../features/routines/services/routinesApi';
import { normalizeBot } from '../features/routines/utils/routineNormalizers';
import type { Bot } from '../features/routines/types/routines';
import { api } from '../services/api';
import { ProfileScreen } from '../features/profile/screens/ProfileScreen';
import { BookingScreen } from '../features/calendar/screens/BookingScreen';
import { StoreScreen } from '../features/store/screens/StoreScreen';
import { IntegrationsScreen } from '../features/profile/screens/IntegrationsScreen';
import { BehaviorScreen } from '../features/profile/screens/BehaviorScreen';
import { VoiceSettingsScreen } from '../features/profile/screens/VoiceSettingsScreen';
import { MemoryScreen } from '../features/profile/screens/MemoryScreen';
import { VitoMemoryScreen } from '../features/profile/screens/VitoMemoryScreen';
import { McpAccessScreen } from '../features/profile/screens/McpAccessScreen';
import { Plano05GlobalHosts } from '../components/ui/Plano05GlobalHosts';
import type { RootStackParamList } from '../AppRoot';
import type { StorePage } from './screensNav';

export type ScreensStackParamList = RootStackParamList & {
  notifications: undefined;
  profile: undefined;
  booking: undefined;
  store: { page?: StorePage } | undefined;
  integrations: undefined;
  behavior: undefined;
  voiceSettings: undefined;
  memory: { from?: 'profile' | 'behavior' } | undefined;
  vitoMemory: undefined;
  mcpAccess: undefined;
};

const Stack = createStackNavigator<ScreensStackParamList>();

export type AppNavigation = StackNavigationProp<ScreensStackParamList>;

interface RootNavigatorProps {
  serverUrl: string;
  onToggleServer: () => void;
}

const ProfileStackWrapper: React.FC = () => <ProfileScreen showBackHeader />;
const BookingStackWrapper: React.FC = () => <BookingScreen showBackHeader />;

const RoutineDetailRoute: React.FC<{ routineId: string; onBack: () => void }> = ({
  routineId,
  onBack,
}) => {
  const { colors } = useTheme();
  const [bot, setBot] = React.useState<Bot | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await new Routines2Api(api).fetchOverview(routineId);
        if (!active) return;
        setBot(
          normalizeBot({
            id: res.routine.id,
            title: res.routine.title,
            category: res.routine.category,
            goal: res.routine.goal_text,
            status: res.routine.enabled ? 'active' : 'paused',
            trigger_label: res.routine.schedule_label,
            quiet: res.routine.only_on_change,
            rules: res.routine.rules,
            last_run_at: res.runs[0]?.ran_at,
            last_line: res.runs[0]?.summary,
            last_outcome: res.runs[0]?.outcome,
          }),
        );
      } catch {
        try {
          const direct = await api.getBot(routineId);
          if (active) setBot(direct);
        } catch {
          if (active) setBot(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [routineId]);

  if (loading || !bot) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.ink} />
      </SafeAreaView>
    );
  }

  return (
    <RoutineDetailView
      bot={bot}
      skills={[]}
      apps={[]}
      onBack={onBack}
      onToggle={async (target) => {
        const nextStatus = target.status === 'paused' ? 'active' : 'paused';
        const updated = await api.updateBot(target.id, { status: nextStatus });
        setBot(updated);
      }}
      onUpdateBot={async (id, payload) => {
        const updated = await api.updateBot(id, payload);
        setBot(updated);
      }}
      onDeleteBot={async (id) => {
        await api.deleteBot(id);
        onBack();
      }}
      onRunNow={async (id) => {
        await api.runBot(id);
        const refreshed = await api.getBot(id);
        setBot(refreshed);
      }}
      onRefreshBot={async (id) => {
        const refreshed = await api.getBot(id);
        setBot(refreshed);
        return refreshed;
      }}
      onUpdateActionPolicy={(botId, actionKey, policy, alwaysAsk) => {
        void api.updateBotAction(botId, actionKey, policy, alwaysAsk).then(setBot).catch(() => {});
      }}
      onAddAction={(botId, actionKey, policy, alwaysAsk) => {
        void api.addBotAction(botId, { action_key: actionKey, policy, always_ask: alwaysAsk }).then(setBot).catch(() => {});
      }}
      onAddSkill={(botId, skillKey) => {
        void api.addBotSkill(botId, skillKey).then(setBot).catch(() => {});
      }}
      onRemoveSkill={(botId, skillKey) => {
        void api.removeBotSkill(botId, skillKey).then(setBot).catch(() => {});
      }}
      onUpgradeSkill={(botId, skillKey) => {
        void api.upgradeBotSkill(botId, skillKey).then(setBot).catch(() => {});
      }}
    />
  );
};

/**
 * Transições de tela fiéis ao protótipo (#vito-motion):
 * - push: a tela nova entra de translateX(30) em 440ms ease-q; a anterior recua para -24px.
 * - pop: a tela que sai vai para translateX(30) em 400ms ease-q; a revelada entra de -22px.
 * Nenhuma animação nativa de plataforma é usada (animationEnabled é controlado pelo timing spec).
 */
const vitoCardInterpolator: StackCardStyleInterpolator = ({ current, next, closing }) => {
  if (next) {
    const translateX = next.progress.interpolate({
      inputRange: [0, 1],
      outputRange: closing ? [0, -20] : [0, -24],
    });
    const scale = next.progress.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 0.975],
    });
    const opacity = next.progress.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 0.86],
    });
    return { cardStyle: { opacity, transform: [{ translateX }, { scale }] } };
  }

  return {
    cardStyle: {
      opacity: current.progress.interpolate({
        inputRange: [0, 0.4, 1],
        outputRange: [0, 0.92, 1],
      }),
      transform: [
        {
          translateX: current.progress.interpolate({
            inputRange: [0, 1],
            outputRange: [64, 0],
          }),
        },
        {
          scale: current.progress.interpolate({
            inputRange: [0, 1],
            outputRange: [0.985, 1],
          }),
        },
      ],
    },
  };
};

const OPEN_SPEC = {
  animation: 'timing',
  config: { duration: 280, easing: Easing.bezier(0.22, 1, 0.36, 1) },
} as const;

const CLOSE_SPEC = {
  animation: 'timing',
  config: { duration: 205, easing: Easing.bezier(0.32, 0.72, 0, 1) },
} as const;

// MOB-02: AuthStack pública separada da área autenticada (MainTabs + sub-telas v5).
export const RootNavigator: React.FC<RootNavigatorProps> = ({ serverUrl, onToggleServer }) => {
  const { user } = useAuth();
  const { colors } = useTheme();

  const screenOptions = {
    headerShown: false,
    animationEnabled: true,
    gestureEnabled: false,
    detachPreviousScreen: Platform.OS === 'android',
    cardStyleInterpolator: vitoCardInterpolator,
    transitionSpec: { open: OPEN_SPEC, close: CLOSE_SPEC },
    cardStyle: { backgroundColor: colors.bg },
    cardShadowEnabled: false,
    cardOverlayEnabled: false,
  } as const;

  if (!user) {
    return (
      <View style={{ flex: 1 }}>
        <Stack.Navigator screenOptions={screenOptions}>
          <Stack.Screen name="auth">
            {() => <LoginScreen serverUrl={serverUrl} onToggleServer={onToggleServer} />}
          </Stack.Screen>
        </Stack.Navigator>
        <CircularThemeRevealOverlay />
        <Plano05GlobalHosts />
      </View>
    );
  }

  return (
    <HomeDataProvider>
      <View style={{ flex: 1 }}>
        <Stack.Navigator screenOptions={screenOptions}>
          <Stack.Screen name="main" component={MainTabs} />
          <Stack.Screen name="notifications" options={{ presentation: 'transparentModal' }}>
            {({ navigation }) => (
              <VitoSheet
                visible
                onClose={() => navigation.goBack()}
                title="Notificações"
                subtitle="Feed do Vito · o que mudou e o que pede decisão"
              >
                <FeedScreen
                  client={api}
                  variant="sheet"
                  onBack={() => navigation.goBack()}
                  onOpenChat={() => navigation.navigate('main')}
                />
              </VitoSheet>
            )}
          </Stack.Screen>
          <Stack.Screen name="feed">
            {({ navigation }) => (
              <FeedScreen
                client={api}
                onBack={() => navigation.goBack()}
                onOpenChat={() => navigation.navigate('main')}
              />
            )}
          </Stack.Screen>
          <Stack.Screen name="routineDetail2">
            {({ navigation, route }) => {
              const params = (route.params ?? {}) as { routineId?: string };
              return (
                <RoutineDetailRoute
                  routineId={params.routineId ?? ''}
                  onBack={() => navigation.goBack()}
                />
              );
            }}
          </Stack.Screen>
          <Stack.Screen name="profile" component={ProfileStackWrapper} />
          <Stack.Screen name="booking" component={BookingStackWrapper} />
          <Stack.Screen name="store" component={StoreScreen} />
          <Stack.Screen name="integrations" component={IntegrationsScreen} />
          <Stack.Screen name="aiProviders" component={AiProvidersScreen} />
          <Stack.Screen name="behavior" component={BehaviorScreen} />
          <Stack.Screen name="voiceSettings" component={VoiceSettingsScreen} />
          <Stack.Screen name="memory" component={MemoryScreen} />
          <Stack.Screen name="vitoMemory" component={VitoMemoryScreen} />
          <Stack.Screen name="mcpAccess" component={McpAccessScreen} />
        </Stack.Navigator>
        <CircularThemeRevealOverlay />
        <Plano05GlobalHosts />
      </View>
    </HomeDataProvider>
  );
};
