import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useNavigation } from '@react-navigation/native';
import { tokens } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { api } from '../../../services/api';
import { dataSync } from '../../../services/dataSync';
import { notificationsInboxStore } from '../services/notificationsInboxStore';
import type {
  InboxNotification,
  InboxNotificationAction,
} from '../services/notificationsApi';
import { VitoMascot } from '../../../components/common/VitoMascot';
import {
  AnimatedListItem,
  AnimatedPillTabs,
  AnimatedToast,
} from '../../../theme/microInteractions';
import { NotificationItemCard } from '../components/NotificationItemCard';
import {
  countUnreadNotifications,
  filterNotifications,
  groupNotifications,
  NotificationFilter,
} from '../utils/notificationHelpers';
import { navigateToBooking, navigateToTab } from '../../../navigation/screensNav';
import { getTaskBucket } from '../../tasks/utils/taskBuckets';

export const NotificationsScreen: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const layout = useResponsiveLayout();
  const [items, setItems] = useState<InboxNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const mutationInFlightRef = useRef(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? '' : prev)), 2500);
  };

  const loadData = useCallback(async (silent = false) => {
    if (silent && mutationInFlightRef.current) {
      setRefreshing(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const merged = await notificationsInboxStore.loadMergedNotifications();
      if (!mutationInFlightRef.current) {
        setItems(merged);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    const unsub = dataSync.subscribe('refresh_notifications', () => {
      void loadData(true);
    });
    return unsub;
  }, [loadData]);

  const unreadCount = useMemo(() => countUnreadNotifications(items), [items]);
  const approveCount = useMemo(
    () => items.filter((i) => i.type === 'aprovar').length,
    [items]
  );
  const alertCount = useMemo(
    () => items.filter((i) => i.type === 'alerta').length,
    [items]
  );
  const infoCount = useMemo(
    () => items.filter((i) => i.type === 'info').length,
    [items]
  );
  const grouped = useMemo(
    () => groupNotifications(filterNotifications(items, filter)),
    [items, filter]
  );

  const handleBack = () => {
    hapticFeedback.light();
    if (onBack) onBack();
    else navigation.goBack();
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    hapticFeedback.selection();
    const prevItems = items;
    const unreadIds = items.filter((x) => x.is_unread).map((x) => x.id);
    mutationInFlightRef.current = true;
    setMarkingAll(true);
    setItems((prev) => prev.map((x) => ({ ...x, is_unread: false })));
    notificationsInboxStore.setUnreadCount(0);
    await notificationsInboxStore.markAllAsReadLocal(unreadIds);
    try {
      await api.inbox.markAllRead();
      showToast('Todas marcadas como lidas');
    } catch {
      setItems(prevItems);
      notificationsInboxStore.setUnreadCount(countUnreadNotifications(prevItems));
      Alert.alert('Erro', 'Não foi possível marcar as notificações como lidas.');
    } finally {
      mutationInFlightRef.current = false;
      setMarkingAll(false);
      dataSync.notify('refresh_notifications');
    }
  };

  const handleMarkOneRead = async (item: InboxNotification) => {
    if (!item.is_unread) return;
    hapticFeedback.selection();
    mutationInFlightRef.current = true;
    setItems((prev) => {
      const next = prev.map((x) => (x.id === item.id ? { ...x, is_unread: false } : x));
      notificationsInboxStore.setUnreadCount(countUnreadNotifications(next));
      return next;
    });
    await notificationsInboxStore.markAsReadLocal(item.id);
    try {
      await api.inbox.markRead(item.id);
      showToast('Marcada como lida');
    } catch {
      // Mantém estado local em caso de item sintético/offline
    } finally {
      mutationInFlightRef.current = false;
    }
  };

  const handleDismissOne = async (item: InboxNotification) => {
    hapticFeedback.light();
    mutationInFlightRef.current = true;
    setItems((prev) => {
      const next = prev.filter((x) => x.id !== item.id);
      notificationsInboxStore.setUnreadCount(countUnreadNotifications(next));
      return next;
    });
    await notificationsInboxStore.dismissLocal(item.id);
    try {
      await api.inbox.dismiss(item.id);
      showToast('Notificação dispensada');
    } catch {
      // Mantém remoção local em caso de item sintético/offline
    } finally {
      mutationInFlightRef.current = false;
    }
  };

  const handleAction = async (item: InboxNotification, act: InboxNotificationAction) => {
    const actionKey = act.action || act.id || 'read';
    setBusyId(item.id);
    try {
      if (
        actionKey === 'bot_approve' ||
        actionKey === 'bot_reject' ||
        actionKey === 'approve' ||
        actionKey === 'deny' ||
        actionKey === 'allow_once' ||
        actionKey === 'always_allow'
      ) {
        const isReject = actionKey === 'bot_reject' || actionKey === 'deny';
        const decision = actionKey === 'always_allow' ? 'always_allow' : isReject ? 'deny' : 'allow_once';
        const botId = item.bot_id || act.value || '';
        const confId = item.source_id || '';
        try {
          if (botId && confId && item.id.startsWith('bot-')) {
            await api.resolveBotPending(botId, confId, decision);
          } else {
            await api.inbox.performAction(item.id, actionKey);
          }
          setItems((prev) => {
            const next = prev.filter((x) => x.id !== item.id);
            notificationsInboxStore.setUnreadCount(countUnreadNotifications(next));
            return next;
          });
          dataSync.notify('refresh_bots');
          showToast(isReject ? 'Ação recusada' : 'Ação do bot aprovada');
        } catch {
          Alert.alert('Erro', 'Não foi possível processar a aprovação agora.');
        }
        return;
      }

      if (actionKey === 'reschedule_overdue' || actionKey === 'reschedule_today') {
        try {
          if (item.id === 'tasks-atr') {
            const endOfDay = new Date();
            endOfDay.setHours(23, 59, 59, 0);
            const todos = await api.getTodos('pending');
            const overdue = (todos || []).filter((t) => getTaskBucket(t.due_date) === 'atr');
            await Promise.all(
              overdue.map((t) => api.updateTodo(t.id, { due_date: endOfDay.toISOString() }))
            );
          } else {
            await api.inbox.performAction(item.id, 'reschedule_today');
          }
          setItems((prev) => {
            const next = prev.filter((x) => x.id !== item.id);
            notificationsInboxStore.setUnreadCount(countUnreadNotifications(next));
            return next;
          });
          dataSync.notify('refresh_todos');
          showToast('Tarefas atrasadas reagendadas para hoje');
        } catch {
          Alert.alert('Erro', 'Não foi possível reagendar as tarefas atrasadas.');
        }
        return;
      }

      if (actionKey === 'go_tasks' || actionKey === 'view_tasks') {
        if (item.id !== 'tasks-atr') {
          await api.inbox.performAction(item.id, 'view_tasks').catch(() => {});
        }
        setItems((prev) => {
          const next = prev.map((x) => (x.id === item.id ? { ...x, is_unread: false } : x));
          notificationsInboxStore.setUnreadCount(countUnreadNotifications(next));
          return next;
        });
        handleBack();
        navigateToTab('tasks');
        return;
      }

      if (actionKey === 'go_booking') {
        await api.inbox.performAction(item.id, 'open').catch(() => {});
        setItems((prev) => {
          const next = prev.map((x) => (x.id === item.id ? { ...x, is_unread: false } : x));
          notificationsInboxStore.setUnreadCount(countUnreadNotifications(next));
          return next;
        });
        handleBack();
        navigateToBooking();
        return;
      }

      try {
        const res = await api.inbox.performAction(item.id, actionKey);
        const keepAsRead = res?.status === 'opened' || res?.status === 'read';
        setItems((prev) => {
          const next = keepAsRead
            ? prev.map((x) => (x.id === item.id ? { ...x, is_unread: false } : x))
            : prev.filter((x) => x.id !== item.id);
          notificationsInboxStore.setUnreadCount(countUnreadNotifications(next));
          return next;
        });
        if (res?.navigate_to) {
          handleBack();
          if (res.navigate_to === 'booking') {
            navigateToBooking();
          } else if (
            res.navigate_to === 'finance' ||
            res.navigate_to === 'calendar' ||
            res.navigate_to === 'tasks' ||
            res.navigate_to === 'triggers' ||
            res.navigate_to === 'chat'
          ) {
            navigateToTab(res.navigate_to);
          }
        }
      } catch {
        Alert.alert('Erro', 'Não foi possível executar esta ação agora.');
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]}>
      <View style={[styles.sbar, { borderBottomColor: colors.hairline }]}>
        <TouchableOpacity
          style={[styles.rb, { backgroundColor: colors.surfaceElevated }]}
          onPress={handleBack}
          accessibilityLabel="Voltar"
        >
          <ProtoUiIcon name="arrow-back" size={19} color={colors.ink} />
        </TouchableOpacity>
        <View style={styles.ttl}>
          <Text style={[styles.h1, { color: colors.ink }]}>Notificações</Text>
          <Text style={[styles.sub, { color: colors.muted }]}>
            {unreadCount
              ? `${unreadCount} ${unreadCount === 1 ? 'não lida' : 'não lidas'}`
              : 'Tudo em dia'}
          </Text>
        </View>
        {items.length > 0 && (
          <TouchableOpacity
            style={[
              styles.clearBtn,
              {
                backgroundColor: unreadCount > 0 ? colors.ink : colors.surfaceElevated,
                opacity: markingAll ? 0.65 : 1,
              },
            ]}
            onPress={handleMarkAllRead}
            disabled={markingAll || unreadCount === 0}
            accessibilityLabel="Marcar todas como lidas"
          >
            <ProtoUiIcon
              name="done-all"
              size={14}
              color={unreadCount > 0 ? colors.bg : colors.muted}
            />
            <Text
              style={[
                styles.clearBtnText,
                { color: unreadCount > 0 ? colors.bg : colors.muted },
              ]}
            >
              {unreadCount > 0 ? 'Marcar lidas' : 'Lidas'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={[styles.chipsWrap, getCenteredContentStyle(layout)]}>
        <AnimatedPillTabs
          options={[
            { id: 'all' as NotificationFilter, label: 'Tudo', count: items.length },
            { id: 'aprovar' as NotificationFilter, label: 'Aprovar', count: approveCount },
            { id: 'alerta' as NotificationFilter, label: 'Alertas', count: alertCount },
            { id: 'info' as NotificationFilter, label: 'Avisos', count: infoCount },
          ]}
          activeId={filter}
          onSelect={setFilter}
          containerColor={colors.surf}
          activeColor={colors.surfaceElevated}
          activeTextColor={colors.ink}
          inactiveTextColor={colors.muted}
        />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, getCenteredContentStyle(layout)]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData(true);
            }}
            tintColor={colors.ink}
          />
        }
      >
        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} size="small" color={colors.ink} />
        ) : grouped.length === 0 ? (
          <View style={styles.emptyWrap}>
            <VitoMascot size={72} state="success" animated />
            <Text style={[styles.emptyTitle, { color: colors.ink }]}>Tudo em dia!</Text>
            <Text style={[styles.emptySub, { color: colors.muted }]}>
              O Vito avisa aqui assim que surgir uma aprovação, alerta ou resumo importante.
            </Text>
          </View>
        ) : (
          grouped.map((g) => (
            <View key={g.group} style={styles.groupBlock}>
              <Text style={[styles.groupHeader, { color: colors.muted }]}>
                {g.group}
              </Text>
              {g.items.map((item, idx) => (
                <AnimatedListItem key={item.id} index={idx}>
                  <NotificationItemCard
                    item={item}
                    busy={busyId === item.id}
                    onAction={handleAction}
                    onMarkRead={handleMarkOneRead}
                    onDismiss={handleDismissOne}
                  />
                </AnimatedListItem>
              ))}
            </View>
          ))
        )}
      </ScrollView>

      <AnimatedToast
        message={toastMsg}
        backgroundColor={colors.ink}
        textColor={colors.bg}
        bottomOffset={28}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  sbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rb: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ttl: { flex: 1 },
  h1: {
    fontSize: 22,
    letterSpacing: -0.4,
    fontFamily: tokens.typography.family.semibold,
  },
  sub: { fontFamily: 'Outfit_400Regular', fontSize: 12.5, marginTop: 1 },
  clearBtn: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  clearBtnText: { fontFamily: 'Outfit_600SemiBold', fontSize: 12.5 },
  chipsWrap: { paddingHorizontal: 16, marginTop: 12, marginBottom: 4 },
  scrollContent: { padding: 16, paddingBottom: 80 },
  groupBlock: { marginTop: 8, marginBottom: 6 },
  groupHeader: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 8,
    marginLeft: 6,
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 56,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyTitle: { fontFamily: 'Outfit_600SemiBold', fontSize: 18, marginTop: 6 },
  emptySub: { fontFamily: 'Outfit_400Regular', fontSize: 13.5, textAlign: 'center', lineHeight: 20, maxWidth: 260 },
});
