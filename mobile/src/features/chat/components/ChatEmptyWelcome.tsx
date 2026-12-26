import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '../../../context/ThemeContext';
import { useMascotSkin } from '../../../context/MascotSkinContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { VitoGlassSurface } from '../../../components/glass';
import { useOptionalHomeDataContext } from '../../../navigation/HomeDataProvider';
import { hapticFeedback, springs } from '../../../theme/motion';
import { PressableScale, useReduceMotion } from '../../../theme/vitoMotion';
import { VitoMascot } from '../../../components/common/VitoMascot';
import { buildContextualIdeaCards } from '../utils/chatIdeasDeckMotion';
import { ChatIdeasDeck } from './ChatIdeasDeck';
import { AttentionStrip } from './blocks/AttentionStrip';
import type { UIBlockRecord } from './blocks/BlockRenderer';

const HERO_CYCLE_STATES = [
  'gentleman',
  'happy',
  'curious',
  'dance',
  'blink',
  'surprised',
  'sleeping',
  'idle',
] as const;
const HERO_AUTO_CYCLE_MS = 3200;
type HeroMascotState = (typeof HERO_CYCLE_STATES)[number];

export interface ChatEmptyWelcomeProps {
  welcomeGreeting?: string;
  userName?: string;
  loading?: boolean;
  onSelectIdea?: (prompt: string) => void;
  onOpenMascotStudio?: () => void;
  pendingActionsCount?: number;
  onOpenPendingActions?: () => void;
  attentionPulseText?: string;
  attentionBlocks?: UIBlockRecord[];
  attentionUpdatedAgo?: string;
  onAttentionBlockAction?: (blockId: string, action: 'approve' | 'dismiss' | 'select', optionId?: string) => void;
}

export const ChatEmptyWelcome: React.FC<ChatEmptyWelcomeProps> = ({
  welcomeGreeting,
  loading = false,
  onSelectIdea,
  onOpenMascotStudio,
  pendingActionsCount = 0,
  onOpenPendingActions,
  attentionPulseText,
  attentionBlocks,
  attentionUpdatedAgo,
  onAttentionBlockAction,
}) => {
  const { colors } = useTheme();
  const { skin } = useMascotSkin();
  const home = useOptionalHomeDataContext();
  const reduceMotion = useReduceMotion();
  const [heroIndex, setHeroIndex] = useState(0);
  const heroAnim = useSharedValue(reduceMotion ? 1 : 0);
  const deckAnim = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    cancelAnimation(heroAnim);
    cancelAnimation(deckAnim);
    if (reduceMotion) {
      heroAnim.value = 1;
      deckAnim.value = 1;
      return;
    }
    heroAnim.value = 0;
    deckAnim.value = 0;
    heroAnim.value = withSpring(1, springs.entrance);
    deckAnim.value = withDelay(70, withSpring(1, springs.entrance));
    return () => {
      cancelAnimation(heroAnim);
      cancelAnimation(deckAnim);
    };
  }, [reduceMotion, heroAnim, deckAnim]);

  const contextualCards = useMemo(() => {
    const dayEvents = home?.dayEvents ?? [];
    const todos = home?.todos ?? [];
    const pendingTodos = todos.filter((t) => t.status !== 'completed');
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const overdueTodos = pendingTodos.filter((t) => {
      if (!t.due_date) return false;
      const ms = new Date(t.due_date.length === 10 ? `${t.due_date}T23:59:59` : t.due_date).getTime();
      return !Number.isNaN(ms) && ms < dayStart.getTime();
    });
    const nowMs = Date.now();
    const upcomingToday = dayEvents
      .filter((ev) => {
        const ms = new Date(ev.start_at).getTime();
        return !Number.isNaN(ms) && ms >= nowMs - 15 * 60_000;
      })
      .sort((a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime())[0] ?? dayEvents[0];
    const nextEventTime = upcomingToday?.start_at
      ? new Date(upcomingToday.start_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      : undefined;

    return buildContextualIdeaCards({
      dayEventsCount: dayEvents.length,
      nextEventTitle: upcomingToday?.title,
      nextEventTime,
      pendingTodosCount: pendingTodos.length,
      overdueTodosCount: overdueTodos.length,
      pendingActionsCount,
    });
  }, [home?.dayEvents, home?.todos, pendingActionsCount]);

  const heroAnimStyle = useAnimatedStyle(() => ({
    opacity: heroAnim.value,
    transform: [{ translateY: interpolate(heroAnim.value, [0, 1], [10, 0], Extrapolation.CLAMP) }],
  }));

  const deckAnimStyle = useAnimatedStyle(() => ({
    opacity: deckAnim.value,
    transform: [{ translateY: interpolate(deckAnim.value, [0, 1], [10, 0], Extrapolation.CLAMP) }],
  }));

  const currentHeroState: HeroMascotState = HERO_CYCLE_STATES[heroIndex];
  const mascotStateProp = loading ? 'thinking' : currentHeroState;

  useEffect(() => {
    if (loading || reduceMotion) return;
    const timer = setInterval(() => {
      setHeroIndex((prev) => {
        const offset = 1 + Math.floor(Math.random() * (HERO_CYCLE_STATES.length - 1));
        return (prev + offset) % HERO_CYCLE_STATES.length;
      });
    }, HERO_AUTO_CYCLE_MS);
    return () => clearInterval(timer);
  }, [loading, reduceMotion]);

  const handleCycleHero = () => {
    hapticFeedback.light();
    setHeroIndex((prev) => (prev + 1) % HERO_CYCLE_STATES.length);
  };

  const titleText = welcomeGreeting || 'Como posso ajudar hoje?';

  return (
    <View style={styles.cheroContainer}>
      <Animated.View style={[styles.heroBlock, heroAnimStyle]}>
        {pendingActionsCount > 0 && onOpenPendingActions && (
          <PressableScale
            onPress={onOpenPendingActions}
            accessibilityRole="button"
            accessibilityLabel={`${pendingActionsCount} ações aguardando você`}
            style={styles.pendingPillWrap}
          >
            <VitoGlassSurface variant="chip" borderRadius={999} style={styles.pendingPill}>
              <ProtoUiIcon name="auto-awesome" size={14} color={colors.blue} />
              <Text style={[styles.pendingPillText, { color: colors.blue }]}>
                {pendingActionsCount === 1
                  ? '1 ação aguardando você →'
                  : `${pendingActionsCount} ações aguardando você →`}
              </Text>
            </VitoGlassSurface>
          </PressableScale>
        )}

        <PressableScale
          style={styles.mascotWrapper}
          onPress={handleCycleHero}
          onLongPress={onOpenMascotStudio}
          accessibilityRole="button"
          accessibilityLabel="Interagir com o mascote Vito"
          testID="chero-rig"
        >
          <VitoMascot
            size={76}
            animated
            skin={skin}
            state={mascotStateProp}
            interactiveParts={false}
          />
        </PressableScale>

        {onOpenMascotStudio && (
          <PressableScale
            onPress={onOpenMascotStudio}
            accessibilityRole="button"
            accessibilityLabel="Personalizar meu Vito"
            style={styles.studioPillWrap}
          >
            <VitoGlassSurface variant="chip" borderRadius={999} style={styles.studioPill}>
              <ProtoUiIcon name="palette" size={12} color={colors.muted} />
              <Text style={[styles.studioPillText, { color: colors.muted }]}>
                Personalizar meu Vito
              </Text>
            </VitoGlassSurface>
          </PressableScale>
        )}

        <Text style={[styles.heroTitle, { color: colors.ink }]}>
          {titleText}
        </Text>

        <AttentionStrip
          pulseText={attentionPulseText}
          cards={attentionBlocks}
          updatedAgoLabel={attentionUpdatedAgo}
          onBlockAction={onAttentionBlockAction}
        />
      </Animated.View>

      {onSelectIdea && (
        <Animated.View style={[styles.deckWrap, deckAnimStyle]}>
          <ChatIdeasDeck
            cards={contextualCards}
            onUseIdea={onSelectIdea}
            disabled={loading}
          />
        </Animated.View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  cheroContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingTop: 12,
    paddingBottom: 4,
    width: '100%',
  },
  heroBlock: {
    alignItems: 'center',
    width: '100%',
  },
  mascotWrapper: {
    marginBottom: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontFamily: 'Geist',
    fontSize: 23,
    fontWeight: '500',
    letterSpacing: -0.58,
    textAlign: 'center',
    marginHorizontal: 12,
    marginTop: 6,
    lineHeight: 28,
  },
  deckWrap: {
    width: '100%',
    alignItems: 'center',
  },
  pendingPillWrap: {
    marginBottom: 12,
  },
  pendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  pendingPillText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
  studioPillWrap: {
    marginBottom: 8,
  },
  studioPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  studioPillText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 11.5,
    fontWeight: '500',
  },
});
