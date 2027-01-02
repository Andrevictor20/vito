import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  DeviceEventEmitter,
  Keyboard,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSharedValue } from 'react-native-reanimated';
import { AdaptivePager, AdaptivePagerRef } from '../components/common/AdaptivePager';
import { ErrorBoundary } from '../components/common/ErrorBoundary';
import { DOCK_TABS, FloatingTabBar, type DockTabType } from '../components/common/FloatingTabBar';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../services/api';
import { notificationsInboxStore } from '../features/notifications/services/notificationsInboxStore';
import { chatPromptBus, dataSync, pagerSwipeLockBus, tabNavigationBus } from '../services/dataSync';
import { realtimeSyncManager } from '../services/realtimeSyncManager';
import { ChatScreenRef } from '../features/chat/screens/ChatScreen';
import { FinanceLensScreen } from '../features/finance/screens/FinanceLensScreen';
import { ProfileScreen } from '../features/profile/screens/ProfileScreen';
import { hapticFeedback } from '../theme/motion';
import {
  VfxCelebrationOverlay,
  useReduceMotion,
} from '../theme/vitoMotion';
import {
  determineBackAction,
  popTabHistory,
  pushTabHistory,
  shouldPreventSwipe,
  type MainTabType,
} from '../utils/navigation/pagerNavigation';
import { PlansTabScreen } from './PlansTabScreen';
import { type PlanosSubTab } from './AgendaTabScreen';
import { useHomeDataContext } from './HomeDataProvider';
import {
  BotsTabScreen,
  ChatTabScreen,
  getDockIndex,
  getDockTabAt,
  getInitials,
  isDockTab,
  tryNavigateStackRoute,
  useRadarPushSync,
} from './MainTabViews';
import { MainTabOverlays, type OverlaySubScreen } from './MainTabOverlays';

const MemoChatTabScreen = React.memo(ChatTabScreen);
const MemoPlansTabScreen = React.memo(PlansTabScreen);
const MemoBotsTabScreen = React.memo(BotsTabScreen);
const MemoFinanceLensScreen = React.memo(FinanceLensScreen);
const MemoProfileScreen = React.memo(ProfileScreen);

export const MainTabs: React.FC<{ route?: { params?: { screen?: MainTabType } } }> = ({ route }) => {
  const { colors } = useTheme();
  const { user } = useAuth();
  const home = useHomeDataContext();
  const reduceMotion = useReduceMotion();
  const isFocused = useIsFocused();

  const [activeTab, setActiveTab] = useState<DockTabType>('chat');
  const activeTabRef = useRef<DockTabType>('chat');
  const tabHistoryRef = useRef<MainTabType[]>([]);
  const isNavigatingBackRef = useRef(false);
  const [isSwipeLocked, setIsSwipeLocked] = useState(false);
  const [planosSubTab, setPlanosSubTab] = useState<PlanosSubTab>('day');
  const [overlaySubScreen, setOverlaySubScreen] = useState<OverlaySubScreen>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [inAgendaSubView, setInAgendaSubView] = useState(false);
  const [inAgendaModal, setInAgendaModal] = useState(false);
  const [showSummaries, setShowSummaries] = useState(false);
  const [inTriggersSubView, setInTriggersSubView] = useState(false);
  const [inBookingSubView, setInBookingSubView] = useState(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);

  const chatRef = useRef<ChatScreenRef>(null);
  const pagerRef = useRef<AdaptivePagerRef>(null);
  const pagerProgress = useSharedValue(0);
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(windowWidth || 390);
  const profileInitials = useMemo(() => getInitials(user?.name), [user?.name]);

  const refreshUnreadCount = useCallback(async () => {
    try {
      await notificationsInboxStore.refreshUnreadCount();
    } catch {
      try {
        const pending = await api.getPendingItems();
        setUnreadNotificationsCount(Array.isArray(pending) ? pending.length : 0);
      } catch {
        // Mantém último valor conhecido
      }
    }
  }, []);

  useEffect(() => {
    notificationsInboxStore.setUserScope(user?.id);
    if (!user?.id) {
      realtimeSyncManager.stop();
      return;
    }
    realtimeSyncManager.configure({
      refreshNotifications: () => notificationsInboxStore.refreshUnreadCount(),
    });
    realtimeSyncManager.setActiveTab(activeTabRef.current);
    realtimeSyncManager.start();
    void refreshUnreadCount();
    return () => {
      realtimeSyncManager.stop();
    };
  }, [user?.id, refreshUnreadCount]);

  useEffect(() => {
    const unsubStore = notificationsInboxStore.subscribe((count) => {
      setUnreadNotificationsCount(Math.max(0, count));
    });
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer) return;
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void refreshUnreadCount();
      }, 350);
    };
    void refreshUnreadCount();
    const unsubNotifs = dataSync.subscribe('refresh_notifications', scheduleRefresh);
    const unsubPending = dataSync.subscribe('refresh_pending', scheduleRefresh);
    const badgeSub = DeviceEventEmitter.addListener(
      'vito:notifications-unread',
      (count: unknown) => {
        if (typeof count === 'number' && Number.isFinite(count)) {
          notificationsInboxStore.setUnreadCount(Math.max(0, count));
        }
      }
    );
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      unsubStore();
      unsubNotifs();
      unsubPending();
      badgeSub.remove();
    };
  }, [refreshUnreadCount]);

  const sideEffectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fireTabSideEffects = useCallback(
    (tab: MainTabType) => {
      realtimeSyncManager.setActiveTab(tab);
      if (sideEffectTimerRef.current) {
        clearTimeout(sideEffectTimerRef.current);
      }
      // Adia o fetch silencioso para após a curva principal da animação (zero jank na troca).
      sideEffectTimerRef.current = setTimeout(() => {
        sideEffectTimerRef.current = null;
        if (tab === 'calendar' || tab === 'tasks') {
          home.loadData(true);
        } else if (tab === 'finance') {
          dataSync.notify('refresh_finance');
        } else if (tab === 'triggers') {
          dataSync.notify('refresh_triggers');
        } else if (tab === 'booking') {
          dataSync.notify('refresh_bookings');
        }
      }, 220);
    },
    [home]
  );

  useEffect(() => {
    return () => {
      if (sideEffectTimerRef.current) {
        clearTimeout(sideEffectTimerRef.current);
      }
    };
  }, []);

  const transitionActiveTab = useCallback(
    (nextDockTab: DockTabType, recordHistory: boolean) => {
      const prevTab = activeTabRef.current;
      if (prevTab === nextDockTab) return;
      if (recordHistory && !isNavigatingBackRef.current) {
        tabHistoryRef.current = pushTabHistory(tabHistoryRef.current, prevTab, nextDockTab);
      }
      activeTabRef.current = nextDockTab;
      setActiveTab(nextDockTab);
    },
    []
  );

  const handleSelectTab = useCallback(
    (tab: MainTabType, options?: { recordHistory?: boolean }) => {
      const recordHistory = options?.recordHistory !== false;
      if (tab === 'tasks') {
        setOverlaySubScreen(null);
        setPlanosSubTab('tasks');
        transitionActiveTab('calendar', recordHistory);
        pagerRef.current?.setPage(getDockIndex('calendar'));
        fireTabSideEffects('calendar');
        return;
      }
      if (tab === 'booking') {
        setOverlaySubScreen(null);
        setPlanosSubTab('booking');
        transitionActiveTab('calendar', recordHistory);
        pagerRef.current?.setPage(getDockIndex('calendar'));
        fireTabSideEffects('booking');
        return;
      }
      if (tab === 'profile') {
        setOverlaySubScreen(null);
        transitionActiveTab('profile', recordHistory);
        pagerRef.current?.setPage(getDockIndex('profile'));
        fireTabSideEffects('profile');
        return;
      }
      if (isDockTab(tab)) {
        setOverlaySubScreen(null);
        transitionActiveTab(tab, recordHistory);
        pagerRef.current?.setPage(getDockIndex(tab));
        fireTabSideEffects(tab);
      }
    },
    [fireTabSideEffects, transitionActiveTab]
  );

  useEffect(() => {
    const subFin = DeviceEventEmitter.addListener('vito:open-finance', () => {
      handleSelectTab('finance');
    });
    const subNotif = DeviceEventEmitter.addListener('vito:open-notifications-sheet', () => {
      setOverlaySubScreen('notifications');
    });
    return () => {
      subFin.remove();
      subNotif.remove();
    };
  }, [handleSelectTab]);

  const handleOpenNotifications = useCallback(() => {
    hapticFeedback.selection();
    setOverlaySubScreen('notifications');
    DeviceEventEmitter.emit('vito:open-notifications');
  }, []);

  const handleOpenProfile = useCallback(() => {
    hapticFeedback.selection();
    handleSelectTab('profile');
  }, [handleSelectTab]);

  const handlePageSelected = useCallback(
    (position: number) => {
      const newTab = getDockTabAt(position);
      if (newTab !== activeTabRef.current) {
        transitionActiveTab(newTab, true);
        hapticFeedback.selection();
        fireTabSideEffects(newTab);
      }
    },
    [fireTabSideEffects, transitionActiveTab]
  );

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const s2 = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

  useEffect(() => {
    const applyTarget = (tab: MainTabType, target?: { subTab?: 'day' | 'tasks' | 'booking'; chatMode?: 'voice' | 'text' }) => {
      if (target?.subTab) {
        setPlanosSubTab(target.subTab);
      }
      handleSelectTab(tab);
      if (target?.chatMode === 'voice') {
        DeviceEventEmitter.emit('vito:open-voice');
      }
    };
    const pending = tabNavigationBus.consumePendingAction();
    if (pending?.tab) {
      applyTarget(pending.tab, pending);
    }
    return tabNavigationBus.subscribe((tab, target) => {
      applyTarget(tab, target);
    });
  }, [handleSelectTab]);

  useEffect(() => {
    return chatPromptBus.subscribe((prompt) => {
      if (typeof prompt === 'string') {
        chatRef.current?.submitExternalPrompt(prompt);
      } else if (prompt && typeof prompt === 'object' && 'question' in prompt) {
        chatRef.current?.askAssistantQuestion(prompt.question, prompt.focusMode, prompt.botId);
      }
      handleSelectTab('chat');
    });
  }, [handleSelectTab]);

  useRadarPushSync(handleSelectTab);

  const targetScreen = route?.params?.screen;
  const lastAppliedRouteScreenRef = useRef<MainTabType | undefined>(undefined);
  useEffect(() => {
    if (targetScreen && targetScreen !== lastAppliedRouteScreenRef.current) {
      lastAppliedRouteScreenRef.current = targetScreen;
      handleSelectTab(targetScreen);
    }
  }, [targetScreen, handleSelectTab]);

  useEffect(() => {
    return pagerSwipeLockBus.subscribe((locked) => setIsSwipeLocked(locked));
  }, []);

  useEffect(() => {
    const onBackPress = () => {
      if (!isFocused) {
        return false;
      }
      if (overlaySubScreen) {
        if (overlaySubScreen === 'booking' && inBookingSubView) {
          return false;
        }
        setOverlaySubScreen(null);
        return true;
      }
      const hasModal = inAgendaModal;
      const hasSub = inAgendaSubView || inTriggersSubView || inBookingSubView;
      const action = determineBackAction({
        activeTab: activeTabRef.current,
        hasSubScreen: hasSub,
        hasModal,
        tabHistory: tabHistoryRef.current,
      });

      if (action.type === 'CLOSE_SUBSCREEN') {
        if (showSummaries) {
          setShowSummaries(false);
          return true;
        }
        return false;
      }
      if (action.type === 'CLOSE_MODAL') {
        return false;
      }
      if (action.type === 'NAVIGATE_TO_TAB') {
        while (tabHistoryRef.current.length > 0) {
          const popped = popTabHistory(tabHistoryRef.current);
          tabHistoryRef.current = popped.nextHistory;
          if (popped.targetTab === action.targetTab) break;
        }
        isNavigatingBackRef.current = true;
        handleSelectTab(action.targetTab, { recordHistory: false });
        isNavigatingBackRef.current = false;
        return true;
      }
      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [
    isFocused,
    overlaySubScreen,
    inAgendaModal,
    inAgendaSubView,
    inTriggersSubView,
    inBookingSubView,
    showSummaries,
    handleSelectTab,
  ]);

  const pagerScrollEnabled =
    !isSwipeLocked &&
    !shouldPreventSwipe({
      isKeyboardOpen: keyboardOpen,
      hasModal: inAgendaModal,
      hasSubScreen:
        Boolean(overlaySubScreen) ||
        inAgendaSubView ||
        inTriggersSubView ||
        inBookingSubView ||
        showSummaries,
    });

  return (
    <View
      style={[styles.mainTabsContainer, { backgroundColor: colors.bg }]}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - containerWidth) > 1) {
          setContainerWidth(w);
        }
      }}
    >
      <AdaptivePager
        ref={pagerRef}
        style={styles.pager}
        initialPage={0}
        scrollEnabled={pagerScrollEnabled}
        onPageSelected={handlePageSelected}
        progressSV={pagerProgress}
      >
        <View key="0" style={[styles.pageWrapper, { width: containerWidth }]} collapsable={false}>
          <ErrorBoundary fallbackTitle="Algo deu errado nesta aba" fallbackMessage="Você pode tentar recarregar apenas esta aba ou continuar usando as outras normalmente.">
            <MemoChatTabScreen chatRef={chatRef} onKeyboardStateChange={setKeyboardOpen} unreadNotificationsCount={unreadNotificationsCount} profileInitials={profileInitials} onOpenNotifications={handleOpenNotifications} onOpenProfile={handleOpenProfile} />
          </ErrorBoundary>
        </View>
        <View key="1" style={[styles.pageWrapper, { width: containerWidth }]} collapsable={false}>
          <ErrorBoundary fallbackTitle="Algo deu errado nesta aba" fallbackMessage="Você pode tentar recarregar apenas esta aba ou continuar usando as outras normalmente.">
            <MemoPlansTabScreen />
          </ErrorBoundary>
        </View>
        <View key="2" style={[styles.pageWrapper, { width: containerWidth }]} collapsable={false}>
          <ErrorBoundary fallbackTitle="Algo deu errado nesta aba" fallbackMessage="Você pode tentar recarregar apenas esta aba ou continuar usando as outras normalmente.">
            <MemoBotsTabScreen onSubViewChange={setInTriggersSubView} />
          </ErrorBoundary>
        </View>
        <View key="3" style={[styles.pageWrapper, { width: containerWidth }]} collapsable={false}>
          <ErrorBoundary fallbackTitle="Algo deu errado nesta aba" fallbackMessage="Você pode tentar recarregar apenas esta aba ou continuar usando as outras normalmente.">
            <MemoFinanceLensScreen />
          </ErrorBoundary>
        </View>
        <View key="4" style={[styles.pageWrapper, { width: containerWidth }]} collapsable={false}>
          <ErrorBoundary fallbackTitle="Algo deu errado nesta aba" fallbackMessage="Você pode tentar recarregar apenas esta aba ou continuar usando as outras normalmente.">
            <MemoProfileScreen refreshing={home.refreshing} onRefresh={home.onRefresh} onDataChanged={home.loadData} showBackHeader={false} />
          </ErrorBoundary>
        </View>
      </AdaptivePager>

      <MainTabOverlays
        overlaySubScreen={overlaySubScreen}
        reduceMotion={reduceMotion}
        backgroundColor={colors.bg}
        refreshing={home.refreshing}
        onRefresh={home.onRefresh}
        onDataChanged={home.loadData}
        onClose={() => setOverlaySubScreen(null)}
        onOpenChat={() => handleSelectTab('chat')}
        onBookingSubViewChange={setInBookingSubView}
      />

      <FloatingTabBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        pagerProgress={pagerProgress}
        visible={!keyboardOpen && overlaySubScreen === null && !inAgendaSubView && !inTriggersSubView}
      />

      <VfxCelebrationOverlay />
    </View>
  );
};

const styles = StyleSheet.create({
  mainTabsContainer: {
    flex: 1,
    position: 'relative',
  },
  pager: {
    flex: 1,
  },
  pageWrapper: {
    flex: 1,
  },
});
