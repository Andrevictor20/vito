import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  Extrapolation,
  type SharedValue,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import { hapticFeedback, springs } from '../../../theme/motion';
import { v5Radii } from '../../../theme/tokens';
import { PressableScale } from '../../../theme/vitoMotion';
import { getCardOffset, type IdeaCard } from '../utils/chatIdeasDeckMotion';

export const DeckDot: React.FC<{
  active: boolean;
  activeColor: string;
  inactiveColor: string;
  reduceMotion: boolean;
  onPress: () => void;
  index: number;
}> = ({ active, activeColor, inactiveColor, reduceMotion, onPress, index }) => {
  const w = useSharedValue(active ? 20 : 6);
  useEffect(() => {
    cancelAnimation(w);
    w.value = reduceMotion ? (active ? 20 : 6) : withSpring(active ? 20 : 6, springs.liquidTab);
    return () => cancelAnimation(w);
  }, [active, reduceMotion, w]);

  const dotStyle = useAnimatedStyle(() => ({
    width: w.value,
  }));

  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
      accessibilityLabel={`Ideia ${index + 1}`}
    >
      <Animated.View
        style={[
          cardStyles.dot,
          { backgroundColor: active ? activeColor : inactiveColor },
          dotStyle,
        ]}
      />
    </TouchableOpacity>
  );
};

export interface DeckCardItemProps {
  card: IdeaCard;
  index: number;
  total: number;
  isCurrent: boolean;
  isSide: boolean;
  disabled?: boolean;
  activeProgress: SharedValue<number>;
  accentHex: string;
  chipBg: string;
  icon: React.ReactNode;
  isDark: boolean;
  inkColor: string;
  mutedColor: string;
  bgColor: string;
  borderColor: string;
  tagBg: string;
  onUseIdea: (prompt: string) => void;
  onStepSide: (step: number) => void;
}

export const DeckCardItem: React.FC<DeckCardItemProps> = ({
  card,
  index,
  total,
  isCurrent,
  isSide,
  disabled,
  activeProgress,
  accentHex,
  chipBg,
  icon,
  isDark,
  inkColor,
  mutedColor,
  bgColor,
  borderColor,
  tagBg,
  onUseIdea,
  onStepSide,
}) => {
  const cardAnimStyle = useAnimatedStyle(() => {
    const raw = (((index - activeProgress.value) % total) + total) % total;
    const d = raw > total / 2 ? raw - total : raw;
    const absD = Math.abs(d);

    const tx = interpolate(d, [-2, -1, 0, 1, 2], [-78, -50, 0, 50, 78], Extrapolation.CLAMP);
    const ty = interpolate(absD, [0, 1, 2], [0, 8, 16], Extrapolation.CLAMP);
    const rot = interpolate(d, [-2, -1, 0, 1, 2], [-9.5, -6, 0, 6, 9.5], Extrapolation.CLAMP);
    const sc = interpolate(absD, [0, 1, 2], [1, 0.91, 0.84], Extrapolation.CLAMP);
    const op = interpolate(absD, [0, 1, 1.55, 2], [1, 0.94, 0, 0], Extrapolation.CLAMP);

    return {
      zIndex: absD < 0.45 ? 10 : absD < 1.35 ? 5 : 1,
      opacity: op,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { rotate: `${rot}deg` },
        { scale: sc },
      ],
    };
  }, [index, total]);

  const innerStyle = useAnimatedStyle(() => {
    const raw = (((index - activeProgress.value) % total) + total) % total;
    const d = raw > total / 2 ? raw - total : raw;
    const absD = Math.abs(d);
    return {
      opacity: interpolate(absD, [0, 0.55, 1], [1, 0.25, 0], Extrapolation.CLAMP),
    };
  }, [index, total]);

  const washColors: [string, string, string] = [
    withHexAlpha(accentHex, isDark ? 0.2 : 0.16),
    withHexAlpha(accentHex, isDark ? 0.06 : 0.04),
    withHexAlpha(accentHex, 0),
  ];

  return (
    <Animated.View
      style={[cardStyles.zc, cardAnimStyle]}
      pointerEvents={isCurrent || isSide ? 'box-none' : 'none'}
    >
      <View
        style={[
          cardStyles.zcSurface,
          { backgroundColor: bgColor, borderColor },
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={washColors}
          locations={[0, 0.55, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {isSide && !isCurrent ? (
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            onPress={() => {
              const raw = getCardOffset(index, Math.round(activeProgress.value), total);
              onStepSide(raw > 0 ? 1 : -1);
            }}
            activeOpacity={0.95}
            accessibilityLabel={`Ver ${card.title}`}
          />
        ) : null}

        <Animated.View
          style={[cardStyles.zcInner, innerStyle]}
          pointerEvents={isCurrent ? 'box-none' : 'none'}
        >
          <View style={cardStyles.zcTop} pointerEvents="none">
            <View style={[cardStyles.chip, { backgroundColor: chipBg }]}>
              {icon}
            </View>
            <View
              style={[
                cardStyles.tagPill,
                { backgroundColor: tagBg, borderColor },
              ]}
            >
              <Text style={[cardStyles.tagText, { color: inkColor }]} numberOfLines={1}>
                {card.tag}
              </Text>
            </View>
          </View>

          <View style={cardStyles.zcMiddle} pointerEvents="none">
            <Text style={[cardStyles.zcTitle, { color: inkColor }]} numberOfLines={2}>
              {card.title}
            </Text>
            <Text style={[cardStyles.zcSubtitle, { color: mutedColor }]} numberOfLines={2}>
              {card.subtitle}
            </Text>
          </View>

          <View style={cardStyles.zcBottom} pointerEvents="box-none">
            <PressableScale
              style={[cardStyles.useButton, { backgroundColor: inkColor }]}
              onPress={() => {
                void hapticFeedback.medium();
                onUseIdea(card.prompt);
              }}
              disabled={disabled || !isCurrent}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={`Usar ${card.title}`}
            >
              <Text style={[cardStyles.useButtonText, { color: bgColor }]}>Usar</Text>
              <ProtoUiIcon name="arrow-forward" size={14} color={bgColor} />
            </PressableScale>
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
};

const cardStyles = StyleSheet.create({
  zc: {
    position: 'absolute',
    width: 268,
    height: 220,
  },
  zcSurface: {
    flex: 1,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  zcInner: {
    flex: 1,
    padding: 18,
    justifyContent: 'space-between',
  },
  zcTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  chip: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagPill: {
    maxWidth: 164,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tagText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11.5,
  },
  zcMiddle: {
    flex: 1,
    justifyContent: 'flex-end',
    marginBottom: 12,
    gap: 4,
  },
  zcTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 18.5,
    fontWeight: '600',
    lineHeight: 22.5,
    letterSpacing: -0.35,
  },
  zcSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 17.5,
  },
  zcBottom: {
    alignItems: 'flex-start',
  },
  useButton: {
    height: 38,
    paddingHorizontal: 18,
    borderRadius: v5Radii.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  useButtonText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
    fontWeight: '500',
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
});
