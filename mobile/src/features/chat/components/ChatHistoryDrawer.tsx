import React, { useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  Modal,
  Platform,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { VitoGlassSurface } from '../../../components/glass';
import { MOTION_CURVES, springs } from '../../../theme/motion';
import { v5Radii } from '../../../theme/tokens';
import { PressableScale, useReduceMotion } from '../../../theme/vitoMotion';
import { chatHistoryDrawerStyles as styles } from './ChatHistoryDrawer.styles';
import type { ConversationSession } from '../../../types';
import {
  filterSessionsByQuery,
  findEmptyOrErrorSessions,
  groupSessionsByDate,
} from '../utils/chatHistoryGrouping';
import { SwipeableConversationRow } from './SwipeableConversationRow';

interface ChatHistoryDrawerProps {
  visible: boolean;
  onClose: () => void;
  onNewChat: () => void;
  conversations: ConversationSession[];
  onSelectConversation: (id: string) => void;
  onDeleteConversation?: (id: string) => void;
  onTogglePin?: (id: string) => void;
  pendingCount?: number;
  onRetrySync?: () => void;
  onOpenArtifacts?: () => void;
}

const PANEL_WIDTH = Math.min(Dimensions.get('window').width * 0.86, 340);

export const ChatHistoryDrawer: React.FC<ChatHistoryDrawerProps> = ({
  visible,
  onClose,
  onNewChat,
  conversations,
  onSelectConversation,
  onDeleteConversation,
  onTogglePin,
  pendingCount,
  onRetrySync,
  onOpenArtifacts,
}) => {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const slide = useSharedValue(visible ? 0 : -PANEL_WIDTH);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);

  const [searchQuery, setSearchQuery] = useState('');
  const [cleanupDismissed, setCleanupDismissed] = useState(false);
  const [rowSwiping, setRowSwiping] = useState(false);

  useEffect(() => {
    cancelAnimation(slide);
    cancelAnimation(backdropOpacity);

    if (visible) {
      setMounted(true);
      if (reduceMotion) {
        slide.value = 0;
        backdropOpacity.value = 1;
        return;
      }
      slide.value = withSpring(0, springs.drawer);
      backdropOpacity.value = withTiming(1, {
        duration: 280,
        easing: Easing.bezier(...MOTION_CURVES.std),
      });
      return;
    }

    if (!mounted) return;
    if (reduceMotion) {
      slide.value = -PANEL_WIDTH;
      backdropOpacity.value = 0;
      setMounted(false);
      return;
    }

    backdropOpacity.value = withTiming(0, {
      duration: 220,
      easing: Easing.bezier(...MOTION_CURVES.in),
    });
    slide.value = withTiming(
      -PANEL_WIDTH,
      {
        duration: 240,
        easing: Easing.bezier(...MOTION_CURVES.in),
      },
      (finished) => {
        if (finished) {
          scheduleOnRN(setMounted, false);
        }
      }
    );
  }, [visible, mounted, reduceMotion, slide, backdropOpacity]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!rowSwiping)
        .activeOffsetX([-20, 1000])
        .failOffsetY([-12, 12])
        .onUpdate((e) => {
          slide.value = Math.min(0, Math.max(-PANEL_WIDTH, e.translationX));
          backdropOpacity.value = Math.max(0, 1 + slide.value / PANEL_WIDTH);
        })
        .onEnd((e) => {
          const shouldClose = e.translationX < -PANEL_WIDTH * 0.3 || e.velocityX < -600;
          if (shouldClose) {
            scheduleOnRN(onClose);
          } else {
            slide.value = withSpring(0, { ...springs.drawer, velocity: e.velocityX });
            backdropOpacity.value = withTiming(1, { duration: 180 });
          }
        }),
    [backdropOpacity, onClose, rowSwiping, slide]
  );

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slide.value }],
  }));

  const filteredConversations = useMemo(
    () => filterSessionsByQuery(conversations, searchQuery),
    [conversations, searchQuery]
  );

  const pinnedConversations = useMemo(
    () => filteredConversations.filter((c) => c.pinned),
    [filteredConversations]
  );
  const unpinnedConversations = useMemo(
    () => filteredConversations.filter((c) => !c.pinned),
    [filteredConversations]
  );
  const unpinnedGroups = useMemo(
    () => groupSessionsByDate(unpinnedConversations),
    [unpinnedConversations]
  );

  const emptyOrErrorSessions = useMemo(
    () => findEmptyOrErrorSessions(conversations),
    [conversations]
  );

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

  const topPad =
    Platform.OS === 'android'
      ? Math.max((RNStatusBar.currentHeight || 0) + 12, 36)
      : Math.max(insets.top + 8, 36);

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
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
          <Animated.View style={[styles.panel, { width: PANEL_WIDTH }, panelStyle]}>
            <VitoGlassSurface
              variant="sheet"
              borderRadius={v5Radii.sheet}
              style={[
                styles.panelGlass,
                {
                  paddingTop: topPad,
                  paddingBottom: Math.max(insets.bottom, 16),
                },
              ]}
            >
              <View style={styles.headerRow}>
                <View style={styles.headerTextCol}>
                  <Text style={[styles.headerTitle, { color: colors.ink }]}>Conversas</Text>
                  <Text style={[styles.headerSub, { color: colors.muted }]}>
                    {conversations.length}{' '}
                    {conversations.length === 1 ? 'conversa' : 'conversas'}
                  </Text>
                </View>
                <PressableScale
                  onPress={onClose}
                  accessibilityLabel="Fechar conversas"
                  accessibilityRole="button"
                >
                  <VitoGlassSurface variant="chip" borderRadius={21} style={styles.closeBtn}>
                    <ProtoUiIcon name="close" size={18} color={colors.ink} />
                  </VitoGlassSurface>
                </PressableScale>
              </View>

              <VitoGlassSurface variant="chip" borderRadius={21} style={styles.searchBox}>
                <ProtoUiIcon name="search" size={16} color={colors.muted} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Buscar conversas"
                  placeholderTextColor={colors.muted}
                  style={[styles.searchInput, { color: colors.ink }]}
                  returnKeyType="search"
                  autoCorrect={false}
                  accessibilityLabel="Buscar conversas"
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setSearchQuery('')}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Limpar busca"
                    accessibilityRole="button"
                  >
                    <ProtoUiIcon name="close" size={16} color={colors.muted} />
                  </TouchableOpacity>
                )}
              </VitoGlassSurface>

          {onOpenArtifacts && (
            <PressableScale
              onPress={() => {
                onClose();
                onOpenArtifacts();
              }}
              accessibilityLabel="Abrir Colaborações"
              accessibilityRole="button"
            >
              <VitoGlassSurface variant="chip" borderRadius={16} style={styles.artifactsBtn}>
                <ProtoUiIcon name="auto-awesome" size={18} color={colors.ink} />
                <View style={styles.artifactsTextCol}>
                  <Text style={[styles.artifactsTitle, { color: colors.ink }]}>Colaborações</Text>
                  <Text style={[styles.artifactsSub, { color: colors.muted }]} numberOfLines={1}>
                    Rede, negociações e artefatos
                  </Text>
                </View>
                <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
              </VitoGlassSurface>
            </PressableScale>
          )}

          {showPending && (
            <VitoGlassSurface
              variant="card"
              borderRadius={20}
              style={styles.suggestionCard}
            >
              <View style={styles.suggestionBody}>
                <Text style={[styles.suggestionText, { color: colors.ink }]}>
                  Sincronização pendente ({pendingCount})
                </Text>
                {onRetrySync && (
                  <View style={styles.suggestionActions}>
                    <PressableScale
                      style={[
                        styles.suggestionBtnPrimary,
                        { backgroundColor: colors.ink, borderColor: colors.ink },
                      ]}
                      onPress={onRetrySync}
                      accessibilityRole="button"
                      accessibilityLabel="Reenviar sincronização pendente"
                    >
                      <Text style={[styles.suggestionBtnPrimaryText, { color: colors.bg }]}>
                        Reenviar
                      </Text>
                    </PressableScale>
                  </View>
                )}
              </View>
            </VitoGlassSurface>
          )}

          {showCleanupBanner && (
            <VitoGlassSurface
              variant="card"
              borderRadius={20}
              style={styles.suggestionCard}
            >
              <View style={[styles.vitoBadge, { backgroundColor: colors.ink }]}>
                <Text style={[styles.vitoBadgeText, { color: colors.bg }]}>v</Text>
              </View>
              <View style={styles.suggestionBody}>
                <Text style={[styles.suggestionText, { color: colors.ink }]}>
                  <Text style={styles.suggestionBold}>
                    {emptyOrErrorSessions.length}{' '}
                    {emptyOrErrorSessions.length === 1
                      ? 'conversa vazia ou com erro.'
                      : 'conversas vazias ou com erro.'}
                  </Text>{' '}
                  Quer que eu limpe?
                </Text>
                <View style={styles.suggestionActions}>
                  <PressableScale
                    style={[
                      styles.suggestionBtnPrimary,
                      { backgroundColor: colors.ink, borderColor: colors.ink },
                    ]}
                    onPress={handleCleanEmptyConversations}
                    accessibilityRole="button"
                    accessibilityLabel="Limpar conversas vazias"
                  >
                    <Text style={[styles.suggestionBtnPrimaryText, { color: colors.bg }]}>
                      Limpar
                    </Text>
                  </PressableScale>
                  <PressableScale
                    style={[styles.suggestionBtnSecondary, { borderColor: colors.line }]}
                    onPress={() => setCleanupDismissed(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Agora não"
                  >
                    <Text style={[styles.suggestionBtnSecondaryText, { color: colors.ink }]}>
                      Agora não
                    </Text>
                  </PressableScale>
                </View>
              </View>
            </VitoGlassSurface>
          )}

          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            scrollEnabled={!rowSwiping}
          >
            {filteredConversations.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                  {searchQuery.trim()
                    ? 'Nenhuma conversa encontrada'
                    : 'Você ainda não tem conversas'}
                </Text>
                <Text style={[styles.emptySub, { color: colors.muted }]}>
                  {searchQuery.trim()
                    ? 'Tente buscar por outro termo ou assunto.'
                    : 'Suas trocas de mensagens com o Vito aparecerão listadas aqui.'}
                </Text>
              </View>
            ) : (
              <>
                {pinnedConversations.length > 0 && (
                  <View>
                    <Text
                      style={[styles.groupHeader, { color: colors.muted }]}
                      accessibilityRole="header"
                    >
                      Fixadas
                    </Text>
                    {pinnedConversations.map((conv) => (
                      <SwipeableConversationRow
                        key={conv.id}
                        conversation={conv}
                        canDelete={canDeleteRow}
                        onSelect={(id) => {
                          onSelectConversation(id);
                          onClose();
                        }}
                        onTogglePin={onTogglePin}
                        onDelete={onDeleteConversation}
                        onSwipeStateChange={setRowSwiping}
                      />
                    ))}
                  </View>
                )}

                {unpinnedGroups.map((group) => (
                  <View key={group.key}>
                    <Text
                      style={[styles.groupHeader, { color: colors.muted }]}
                      accessibilityRole="header"
                    >
                      {group.title}
                    </Text>
                    {group.sessions.map((conv) => (
                      <SwipeableConversationRow
                        key={conv.id}
                        conversation={conv}
                        canDelete={canDeleteRow}
                        onSelect={(id) => {
                          onSelectConversation(id);
                          onClose();
                        }}
                        onTogglePin={onTogglePin}
                        onDelete={onDeleteConversation}
                        onSwipeStateChange={setRowSwiping}
                      />
                    ))}
                  </View>
                ))}
              </>
            )}
          </ScrollView>

          <Text style={[styles.swipeHint, { color: colors.muted }]}>
            Deslize para fixar ou excluir
          </Text>

          <PressableScale
            style={[styles.newChatBtn, { backgroundColor: colors.ink }]}
            onPress={() => {
              onClose();
              onNewChat();
            }}
            accessibilityLabel="Iniciar nova conversa"
            accessibilityRole="button"
          >
            <Text style={[styles.newChatBtnText, { color: colors.bg }]}>+ Nova conversa</Text>
          </PressableScale>
            </VitoGlassSurface>
          </Animated.View>
        </GestureDetector>
      </View>
    </Modal>
  );
};
