import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { BlurView } from 'expo-blur';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { VitoMascot } from '../../../components/common/VitoMascot';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { MOTION_CURVES, springs } from '../../../theme/motion';
import { PressableScale, useReduceMotion } from '../../../theme/vitoMotion';
import { chatHistoryDrawerStyles as styles } from './ChatHistoryDrawer.styles';
import type { ConversationSession } from '../../../types';
import {
  type ChatDrawerFilter,
  filterSessionsByDrawer,
  findEmptyOrErrorSessions,
  groupSessionsByDate,
} from '../utils/chatHistoryGrouping';
import { ChatHistoryBanners } from './ChatHistoryBanners';
import { ChatHistoryConversationList } from './ChatHistoryDrawerSections';

interface ChatHistoryDrawerProps {
  visible: boolean;
  onClose: () => void;
  onNewChat: () => void;
  conversations: ConversationSession[];
  onSelectConversation: (id: string) => void;
  onDeleteConversation?: (id: string) => void;
  onTogglePin?: (id: string) => void;
  onToggleArchive?: (id: string) => void;
  pendingCount?: number;
  onRetrySync?: () => void;
  activeConversationId?: string;
}

export const ChatHistoryDrawer: React.FC<ChatHistoryDrawerProps> = ({
  visible,
  onClose,
  onNewChat,
  conversations,
  onSelectConversation,
  onDeleteConversation,
  onTogglePin,
  onToggleArchive,
  pendingCount,
  onRetrySync,
  activeConversationId,
}) => {
  const { width: windowWidth } = useWindowDimensions();
  const panelWidth = Math.min(windowWidth * 0.84, 330);
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const slide = useSharedValue(visible ? 0 : -panelWidth);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);

  const [searchQuery, setSearchQuery] = useState('');
  const [drawerFilter, setDrawerFilter] = useState<ChatDrawerFilter>('all');
  const [cleanupDismissed, setCleanupDismissed] = useState(false);
  const [rowSwiping, setRowSwiping] = useState(false);

  useEffect(() => {
    cancelAnimation(slide);
    cancelAnimation(backdropOpacity);

    if (visible) {
      if (!mounted) {
        setMounted(true);
      }
      if (reduceMotion) {
        slide.value = 0;
        backdropOpacity.value = 1;
        return;
      }
      slide.value = withSpring(0, springs.drawer);
      backdropOpacity.value = withTiming(1, {
        duration: 240,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      });
      return;
    }

    if (!mounted) return;
    if (reduceMotion) {
      slide.value = -panelWidth;
      backdropOpacity.value = 0;
      setMounted(false);
      return;
    }

    backdropOpacity.value = withTiming(0, {
      duration: 200,
      easing: Easing.bezier(0.32, 0.72, 0, 1),
    });
    slide.value = withTiming(
      -panelWidth,
      {
        duration: 210,
        easing: Easing.bezier(0.32, 0.72, 0, 1),
      },
      (finished) => {
        if (finished) {
          scheduleOnRN(setMounted, false);
        }
      }
    );
  }, [visible, mounted, reduceMotion, slide, backdropOpacity, panelWidth]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!rowSwiping)
        .activeOffsetX([-20, 1000])
        .failOffsetY([-12, 12])
        .onUpdate((e) => {
          slide.value = Math.min(0, Math.max(-panelWidth, e.translationX));
          backdropOpacity.value = Math.max(0, 1 + slide.value / panelWidth);
        })
        .onEnd((e) => {
          const shouldClose = e.translationX < -panelWidth * 0.3 || e.velocityX < -600;
          if (shouldClose) {
            scheduleOnRN(onClose);
          } else {
            slide.value = withSpring(0, { ...springs.drawer, velocity: e.velocityX });
            backdropOpacity.value = withTiming(1, { duration: 180 });
          }
        }),
    [backdropOpacity, onClose, panelWidth, rowSwiping, slide]
  );

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slide.value }],
  }));

  const filteredConversations = useMemo(
    () => filterSessionsByDrawer(conversations, searchQuery, drawerFilter),
    [conversations, searchQuery, drawerFilter]
  );

  const pinnedConversations = useMemo(
    () => (drawerFilter === 'all' ? filteredConversations.filter((c) => c.pinned) : []),
    [filteredConversations, drawerFilter]
  );
  const unpinnedConversations = useMemo(
    () => (drawerFilter === 'all' ? filteredConversations.filter((c) => !c.pinned) : filteredConversations),
    [filteredConversations, drawerFilter]
  );
  const unpinnedGroups = useMemo(() => groupSessionsByDate(unpinnedConversations), [unpinnedConversations]);
  const emptyOrErrorSessions = useMemo(() => findEmptyOrErrorSessions(conversations), [conversations]);

  const showCleanupBanner =
    !cleanupDismissed &&
    !!onDeleteConversation &&
    emptyOrErrorSessions.length > 0 &&
    conversations.length > emptyOrErrorSessions.length;

  const showPending = (pendingCount ?? 0) > 0;
  const canDeleteRow = !!onDeleteConversation && conversations.length > 1;

  const handleCleanEmptyConversations = () => {
    if (!onDeleteConversation) return;
    emptyOrErrorSessions.forEach((session) => onDeleteConversation(session.id));
    setCleanupDismissed(true);
  };

  if (!mounted) return null;

  const topPad = Platform.OS === 'android'
    ? Math.max((RNStatusBar.currentHeight || 0) + 12, 36)
    : Math.max(insets.top + 8, 36);

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root} pointerEvents={visible ? 'box-none' : 'none'}>
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
          {Platform.OS === 'ios' ? (
            <BlurView
              intensity={20}
              tint={isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <View style={[styles.backdrop, Platform.OS === 'android' && { backgroundColor: 'rgba(0, 0, 0, 0.48)' }]} />
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={onClose}
            accessibilityLabel="Fechar histórico"
          />
        </Animated.View>

        <GestureDetector gesture={panGesture}>
          <Animated.View style={[styles.panel, { width: panelWidth, borderRightColor: colors.line }, panelStyle]}>
            <View
              style={[
                styles.panelSurface,
                {
                  backgroundColor: colors.bg,
                  paddingTop: topPad,
                  paddingBottom: Math.max(insets.bottom, 16),
                  paddingLeft: Math.max(insets.left, 0) + 18,
                  paddingRight: 16,
                },
              ]}
            >
              <View style={[styles.headerRow, { alignItems: 'center' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <VitoMascot size={28} state="idle" animated />
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 20, letterSpacing: -0.4, color: colors.ink }}>
                    vito
                  </Text>
                </View>
                <PressableScale
                  onPress={onClose}
                  accessibilityLabel="Fechar conversas"
                  accessibilityRole="button"
                  style={[styles.closeBtn, { borderRadius: 999, borderWidth: 0, backgroundColor: 'transparent', width: 34, height: 34 }]}
                >
                  <ProtoUiIcon name="close" size={18} color={colors.muted} />
                </PressableScale>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
                <View
                  style={[
                    styles.searchBox,
                    {
                      flex: 1,
                      marginTop: 0,
                      height: 40,
                      paddingHorizontal: 12,
                      borderRadius: 999,
                      borderBottomWidth: 0,
                      borderWidth: 0,
                      backgroundColor: colors.surfaceContainerHigh,
                    },
                  ]}
                >
                  <ProtoUiIcon name="search" size={16} color={colors.muted} />
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Pesquisar..."
                    placeholderTextColor={colors.muted}
                    style={[styles.searchInput, { color: colors.ink, fontSize: 14 }]}
                    returnKeyType="search"
                    autoCorrect={false}
                    accessibilityLabel="Pesquisar conversas"
                  />
                  {searchQuery.length > 0 && (
                    <TouchableOpacity
                      onPress={() => setSearchQuery('')}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Limpar busca"
                      accessibilityRole="button"
                    >
                      <ProtoUiIcon name="close" size={15} color={colors.muted} />
                    </TouchableOpacity>
                  )}
                </View>

                <PressableScale
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: colors.ink,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  onPress={() => { onClose(); onNewChat(); }}
                  accessibilityLabel="Iniciar nova conversa"
                  accessibilityRole="button"
                >
                  <ProtoUiIcon name="edit" size={17} color={colors.onPrimary} />
                </PressableScale>
              </View>

              <View style={{ marginTop: 10 }}>
                <VitoOrgControl<ChatDrawerFilter>
                  variant="segmented"
                  fullWidth
                  value={drawerFilter}
                  onChange={setDrawerFilter}
                  options={[
                    { key: 'all', label: 'Todas' },
                    { key: 'pinned', label: 'Fixadas' },
                    { key: 'archived', label: 'Arquivadas' },
                  ]}
                />
              </View>

          <ChatHistoryBanners
            showPending={showPending}
            pendingCount={pendingCount}
            onRetrySync={onRetrySync}
            showCleanupBanner={showCleanupBanner}
            emptyOrErrorCount={emptyOrErrorSessions.length}
            onCleanEmptyConversations={handleCleanEmptyConversations}
            onDismissCleanup={() => setCleanupDismissed(true)}
          />

          <ChatHistoryConversationList
            searchQuery={searchQuery}
            filter={drawerFilter}
            filteredCount={filteredConversations.length}
            pinnedConversations={pinnedConversations}
            unpinnedGroups={unpinnedGroups}
            activeConversationId={activeConversationId}
            canDeleteRow={canDeleteRow}
            rowSwiping={rowSwiping}
            onSelectConversation={onSelectConversation}
            onClose={onClose}
            onTogglePin={onTogglePin}
            onToggleArchive={onToggleArchive}
            onDeleteConversation={onDeleteConversation}
            onSwipeStateChange={setRowSwiping}
          />
            </View>
          </Animated.View>
        </GestureDetector>
      </View>
    </Modal>
  );
};
