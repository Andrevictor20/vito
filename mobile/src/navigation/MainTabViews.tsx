import React, { useEffect, useState } from 'react';
import { DeviceEventEmitter, StyleSheet, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { DOCK_TABS, type DockTabType } from '../components/common/FloatingTabBar';
import { Header, HeaderRoundButton } from '../components/common/Header';
import { chatPromptBus, dataSync, tabNavigationBus } from '../services/dataSync';
import { runFinanceSync } from '../features/finance/services/financeSyncRunner';
import {
  handleFinancePushPayload,
  registerFinanceBackgroundTasks,
} from '../features/finance/services/financeBackgroundSync';
import { RoutinesScreen } from '../features/routines/screens/RoutinesScreen';
import { ChatScreen, ChatScreenRef } from '../features/chat/screens/ChatScreen';
import type { MainTabType } from '../utils/navigation/pagerNavigation';
import { useHomeDataContext } from './HomeDataProvider';
import { navigationRef } from './navigationRef';

export function isDockTab(tab: MainTabType): tab is DockTabType {
  return DOCK_TABS.some((item) => item.id === tab);
}

export function getDockIndex(tab: DockTabType): number {
  const idx = DOCK_TABS.findIndex((item) => item.id === tab);
  return idx >= 0 ? idx : 0;
}

export function getDockTabAt(index: number): DockTabType {
  if (index <= 0) return DOCK_TABS[0].id;
  if (index >= DOCK_TABS.length - 1) return DOCK_TABS[DOCK_TABS.length - 1].id;
  return DOCK_TABS[index].id;
}

export function getInitials(name?: string | null): string {
  const clean = (name || '').trim();
  if (!clean) return 'AV';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function tryNavigateStackRoute(routeName: string): boolean {
  if (!navigationRef.isReady()) return false;
  try {
    const nav = navigationRef as unknown as {
      navigate: (name: string, params?: Record<string, unknown>) => void;
      getRootState?: () => { routeNames?: string[] } | undefined;
      getState?: () => { routeNames?: string[] } | undefined;
    };
    const rootState = nav.getRootState?.();
    const state = rootState?.routeNames ? rootState : nav.getState?.();
    if (state?.routeNames && state.routeNames.includes(routeName)) {
      nav.navigate(routeName);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export const ChatTabScreen: React.FC<{
  chatRef: React.RefObject<ChatScreenRef | null>;
  onKeyboardStateChange: (open: boolean) => void;
  unreadNotificationsCount: number;
  profileInitials: string;
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}> = ({
  chatRef,
  onKeyboardStateChange,
  unreadNotificationsCount,
  profileInitials,
  onOpenNotifications,
  onOpenProfile,
}) => {
  const { loadData } = useHomeDataContext();

  return (
    <View style={tabStyles.tabRoot}>
      <Header
        activeTab="chat"
        title="Conversas"
        onPressNewChat={() => chatRef.current?.startNewChat()}
        onPressMenu={() => chatRef.current?.openHistory()}
        onPressNotifications={onOpenNotifications}
        onPressArtifacts={() => chatRef.current?.openArtifacts()}
        unreadNotificationsCount={unreadNotificationsCount}
        onPressProfile={onOpenProfile}
        profileInitials={profileInitials}
      />
      <ChatScreen
        ref={chatRef}
        onDataChanged={loadData}
        onKeyboardStateChange={onKeyboardStateChange}
      />
    </View>
  );
};

export const useRadarPushSync = (onSelectTab: (tab: MainTabType) => void) => {
  useEffect(() => {
    void registerFinanceBackgroundTasks().catch(() => {});

    const bootTimer = setTimeout(() => {
      void runFinanceSync({ mode: 'quick_sync', isBackground: true }).then((report) => {
        if (!report.skippedByLock && (report.totalAccounts > 0 || report.totalTransactions > 0)) {
          dataSync.notify('refresh_finance');
        }
      }).catch(() => {});
    }, 3500);

    const subReceived = Notifications.addNotificationReceivedListener((n) => {
      const data = (n.request?.content?.data || {}) as Record<string, unknown>;
      if (data.type === 'finance_pluggy_sync') {
        void handleFinancePushPayload(data).catch(() => {});
      }
      if (data.type === 'RADAR_TRIGGERED') {
        dataSync.notify('refresh_triggers');
      }
      if (
        data.type === 'booking_appointment' ||
        data.type === 'meeting_vote' ||
        data.type === 'meeting_confirmed'
      ) {
        dataSync.notify('refresh_bookings');
        dataSync.notify('refresh_events');
      }
    });
    const subResponse = Notifications.addNotificationResponseReceivedListener((resp) => {
      const data = (resp.notification.request?.content?.data || {}) as Record<string, unknown>;
      if (data.type === 'RADAR_TRIGGERED') {
        dataSync.notify('refresh_triggers');
        onSelectTab('triggers');
      }
      if (
        data.type === 'booking_appointment' ||
        data.type === 'meeting_vote' ||
        data.type === 'meeting_confirmed'
      ) {
        dataSync.notify('refresh_bookings');
        dataSync.notify('refresh_events');
        onSelectTab('booking');
      }
      if (data.type === 'chat_turn_done') {
        onSelectTab('chat');
        DeviceEventEmitter.emit('vito:chat-turn-done', data);
      }
    });
    return () => {
      clearTimeout(bootTimer);
      subReceived.remove();
      subResponse.remove();
    };
  }, [onSelectTab]);
};

export const BotsTabScreen: React.FC<{
  onSubViewChange: (inSubView: boolean) => void;
}> = ({ onSubViewChange }) => {
  const [inSubView, setInSubView] = useState(false);
  const [subtitle, setSubtitle] = useState('O que o Vito acompanha e faz por você');
  const [createRequestId, setCreateRequestId] = useState(0);

  const handleSubViewChange = (sub: boolean) => {
    setInSubView(sub);
    onSubViewChange(sub);
  };

  return (
    <View style={tabStyles.tabRoot}>
      <Header
        activeTab="triggers"
        align="left"
        subtitle={subtitle}
        hideTitle={inSubView}
        contextualActions={
          inSubView ? undefined : (
            <HeaderRoundButton
              icon="auto-awesome"
              variant="primary"
              onPress={() => setCreateRequestId((n) => n + 1)}
              accessibilityLabel="Nova rotina"
              size={20}
            />
          )
        }
      />
      <RoutinesScreen
        onSubViewChange={handleSubViewChange}
        onSubtitleChange={setSubtitle}
        createRequestId={createRequestId}
      />
    </View>
  );
};

const tabStyles = StyleSheet.create({
  tabRoot: { flex: 1 },
});
