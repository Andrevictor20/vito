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
import { AmbientGlassWash } from '../components/glass';
import { HeaderRoundButton, SubScreenHeader } from '../components/common/Header';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../services/api';
import { notificationsInboxStore } from '../features/notifications/services/notificationsInboxStore';
import { chatPromptBus, dataSync, pagerSwipeLockBus, tabNavigationBus } from '../services/dataSync';
import { BookingScreen } from '../features/calendar/screens/BookingScreen';
import { ChatScreenRef } from '../features/chat/screens/ChatScreen';
import { FinanceScreen } from '../features/finance/screens/FinanceScreen';
import { NotificationsScreen } from '../features/notifications/screens/NotificationsScreen';
import { ProfileScreen } from '../features/profile/screens/ProfileScreen';
import { hapticFeedback } from '../theme/motion';
import { SectionTransition } from '../components/common/SectionTransition';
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
import { AgendaTabScreen, type PlanosSubTab } from './AgendaTabScreen';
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

type OverlaySubScreen = 'booking' | 'profile' | 'notifications' | null;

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
    const unsubStore = notificationsInboxStore.subscribe((count) => {
      setUnreadNotificationsCount(Math.max(0, count));
    });
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer) return;
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void refreshUnreadCount();
      }, 5000);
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

  const fireTabSideEffects = useCallback(
    (tab: MainTabType) => {
      if (tab === 'calendar' || tab === 'tasks') {
        home.loadData(true);
      } else if (tab === 'finance') {
        dataSync.notify('refresh_finance');
      } else if (tab === 'triggers') {
        dataSync.notify('refresh_triggers');
      } else if (tab === 'booking') {
        dataSync.notify('refresh_bookings');
      }
    },
    [home]
  );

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
        if (!tryNavigateStackRoute('profile')) {
          setOverlaySubScreen('profile');
        }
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
    const sub = DeviceEventEmitter.addListener('vito:open-finance', () => {
      handleSelectTab('finance');
    });
    return () => sub.remove();
  }, [handleSelectTab]);

  const handleOpenNotifications = useCallback(() => {
    if (tryNavigateStackRoute('notifications')) return;
    setOverlaySubScreen('notifications');
    DeviceEventEmitter.emit('vito:open-notifications');
  }, []);

  const handleOpenProfile = useCallback(() => {
    if (tryNavigateStackRoute('profile')) return;
    setOverlaySubScreen('profile');
  }, []);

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
    return tabNavigationBus.subscribe((tab) => {
      handleSelectTab(tab);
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
  useEffect(() => {
    if (targetScreen && targetScreen !== activeTab) {
      handleSelectTab(targetScreen);
    }
  }, [targetScreen, activeTab, handleSelectTab]);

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
      <AmbientGlassWash />
      <AdaptivePager
        ref={pagerRef}
        style={styles.pager}
        initialPage={0}
        scrollEnabled={pagerScrollEnabled}
        onPageSelected={handlePageSelected}
        progressSV={pagerProgress}
      >
        <View key="0" style={[styles.pageWrapper, { width: containerWidth }]} collapsable={false}>
          <ErrorBoundary
            fallbackTitle="Algo deu errado nesta aba"
            fallbackMessage="Você pode tentar recarregar apenas esta aba ou continuar usando as outras normalmente."
          >
            <ChatTabScreen
              chatRef={chatRef}
              onKeyboardStateChange={setKeyboardOpen}
              unreadNotificationsCount={unreadNotificationsCount}
              profileInitials={profileInitials}
              onOpenNotifications={handleOpenNotifications}
              onOpenProfile={handleOpenProfile}
            />
          </ErrorBoundary>
        </View>

        <View key="1" style={[styles.pageWrapper, { width: containerWidth }]} collapsable={false}>
          <ErrorBoundary
            fallbackTitle="Algo deu errado nesta aba"
            fallbackMessage="Você pode tentar recarregar apenas esta aba ou continuar usando as outras normalmente."
          >
            <AgendaTabScreen
              onSubViewChange={setInAgendaSubView}
              onModalChange={setInAgendaModal}
              showSummaries={showSummaries}
              setShowSummaries={setShowSummaries}
              keyboardOpen={keyboardOpen}
              subTab={planosSubTab}
              onChangeSubTab={setPlanosSubTab}
              onBookingSubViewChange={setInBookingSubView}
            />
          </ErrorBoundary>
        </View>

        <View key="2" style={[styles.pageWrapper, { width: containerWidth }]} collapsable={false}>
          <ErrorBoundary
            fallbackTitle="Algo deu errado nesta aba"
            fallbackMessage="Você pode tentar recarregar apenas esta aba ou continuar usando as outras normalmente."
          >
            <FinanceScreen />
          </ErrorBoundary>
        </View>

        <View key="3" style={[styles.pageWrapper, { width: containerWidth }]} collapsable={false}>
          <ErrorBoundary
            fallbackTitle="Algo deu errado nesta aba"
            fallbackMessage="Você pode tentar recarregar apenas esta aba ou continuar usando as outras normalmente."
          >
            <BotsTabScreen onSubViewChange={setInTriggersSubView} />
          </ErrorBoundary>
        </View>
      </AdaptivePager>

      {/* Sub-telas pushed fora da dock: Booking (#open-book), Perfil (AV) e Notificações */}
      <SectionTransition
        visible={overlaySubScreen === 'booking'}
        mode="push"
        reduceMotion={reduceMotion}
        style={[styles.overlaySubScreen, { backgroundColor: colors.bg }]}
      >
        <AmbientGlassWash />
        <SubScreenHeader
          title="Agendamentos"
          subtitle="Links e votações de horário"
          onPressBack={() => setOverlaySubScreen(null)}
          rightAction={
            <HeaderRoundButton
              icon="add"
              variant="primary"
              onPress={() => {
                setOverlaySubScreen(null);
                handleSelectTab('chat');
              }}
              accessibilityLabel="Novo link"
              size={20}
            />
          }
        />
        <BookingScreen onSubViewChange={setInBookingSubView} />
      </SectionTransition>

      <SectionTransition
        visible={overlaySubScreen === 'profile'}
        mode="push"
        reduceMotion={reduceMotion}
        style={[styles.overlaySubScreen, { backgroundColor: colors.bg }]}
      >
        <AmbientGlassWash />
        <SubScreenHeader
          title="Perfil"
          subtitle="Conta, autonomia e integrações"
          onPressBack={() => setOverlaySubScreen(null)}
        />
        <ProfileScreen
          refreshing={home.refreshing}
          onRefresh={home.onRefresh}
          onDataChanged={home.loadData}
        />
      </SectionTransition>

      <SectionTransition
        visible={overlaySubScreen === 'notifications'}
        mode="push"
        reduceMotion={reduceMotion}
        style={[styles.overlaySubScreen, { backgroundColor: colors.bg }]}
      >
        <AmbientGlassWash />
        <NotificationsScreen onBack={() => setOverlaySubScreen(null)} />
      </SectionTransition>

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
  overlaySubScreen: {
    ...StyleSheet.absoluteFill,
    zIndex: 110,
  },
});
