import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { useMascotSkin } from '../../../context/MascotSkinContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { MOTION_CURVES, hapticFeedback } from '../../../theme/motion';
import { useReduceMotion } from '../../../theme/vitoMotion';
import { VitoMascot } from '../../../components/common/VitoMascot';
import { ChatIdeasDeck } from './ChatIdeasDeck';

const HERO_CYCLE_STATES = ['gentleman', 'happy', 'curious', 'dance', 'idle'] as const;
type HeroMascotState = (typeof HERO_CYCLE_STATES)[number];

export interface ChatEmptyWelcomeProps {
  welcomeGreeting?: string;
  userName?: string;
  loading?: boolean;
  onSelectIdea?: (prompt: string) => void;
  onOpenMascotStudio?: () => void;
  pendingActionsCount?: number;
  onOpenPendingActions?: () => void;
}

export const ChatEmptyWelcome: React.FC<ChatEmptyWelcomeProps> = ({
  welcomeGreeting,
  loading = false,
  onSelectIdea,
  onOpenMascotStudio,
  pendingActionsCount = 0,
  onOpenPendingActions,
}) => {
  const { colors } = useTheme();
  const { skin } = useMascotSkin();
  const reduceMotion = useReduceMotion();
  const [heroIndex, setHeroIndex] = useState(0);
  const heroAnim = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const deckAnim = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      heroAnim.setValue(1);
      deckAnim.setValue(1);
      return;
    }
    heroAnim.setValue(0);
    deckAnim.setValue(0);
    Animated.stagger(70, [
      Animated.timing(heroAnim, {
        toValue: 1,
        duration: 620,
        easing: Easing.bezier(...MOTION_CURVES.q),
        useNativeDriver: true,
      }),
      Animated.timing(deckAnim, {
        toValue: 1,
        duration: 620,
        easing: Easing.bezier(...MOTION_CURVES.q),
        useNativeDriver: true,
      }),
    ]).start();
  }, [reduceMotion, heroAnim, deckAnim]);

  const currentHeroState: HeroMascotState = HERO_CYCLE_STATES[heroIndex];
  const mascotStateProp = loading ? 'thinking' : currentHeroState;

  const handleCycleHero = () => {
    hapticFeedback.light();
    setHeroIndex((prev) => (prev + 1) % HERO_CYCLE_STATES.length);
  };

  const titleText = welcomeGreeting || 'Como posso ajudar hoje?';

  return (
    <View style={styles.cheroContainer}>
      <Animated.View
        style={[
          styles.heroBlock,
          {
            opacity: heroAnim,
            transform: [
              {
                translateY: heroAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [10, 0],
                }),
              },
            ],
          },
        ]}
      >
        {pendingActionsCount > 0 && onOpenPendingActions && (
          <TouchableOpacity
            style={[
              styles.pendingPill,
              { backgroundColor: colors.blueBg, borderColor: colors.hairline },
            ]}
            onPress={onOpenPendingActions}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel={`${pendingActionsCount} ações aguardando você`}
          >
            <ProtoUiIcon name="auto-awesome" size={14} color={colors.blue} />
            <Text style={[styles.pendingPillText, { color: colors.blue }]}>
              {pendingActionsCount === 1
                ? '1 ação aguardando você →'
                : `${pendingActionsCount} ações aguardando você →`}
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.mascotWrapper}
          onPress={handleCycleHero}
          onLongPress={onOpenMascotStudio}
          activeOpacity={0.85}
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
        </TouchableOpacity>

        {onOpenMascotStudio && (
          <TouchableOpacity
            style={[
              styles.studioPill,
              { backgroundColor: colors.surf, borderColor: colors.hairline },
            ]}
            onPress={onOpenMascotStudio}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Personalizar meu Vito"
          >
            <ProtoUiIcon name="palette" size={12} color={colors.muted} />
            <Text style={[styles.studioPillText, { color: colors.muted }]}>
              Personalizar meu Vito
            </Text>
          </TouchableOpacity>
        )}

        <Text style={[styles.heroTitle, { color: colors.ink }]}>
          {titleText}
        </Text>
      </Animated.View>

      {onSelectIdea && (
        <Animated.View
          style={[
            styles.deckWrap,
            {
              opacity: deckAnim,
              transform: [
                {
                  translateY: deckAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [10, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <ChatIdeasDeck onUseIdea={onSelectIdea} disabled={loading} />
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
  pendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 12,
  },
  pendingPillText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
  studioPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 8,
  },
  studioPillText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 11.5,
    fontWeight: '500',
  },
});
