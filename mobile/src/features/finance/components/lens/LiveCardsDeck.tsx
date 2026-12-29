import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../../../../context/ThemeContext';
import { hapticFeedback, springs } from '../../../../theme/motion';
import { useReduceMotion } from '../../../../theme/useReduceMotion';
import { tabularNumbers } from '../../../../theme/tokens';
import type { FinanceAccount } from '../../types/finance';
import { getCardVisualTheme } from '../../utils/bankBrands';
import { fmtMoneyNum, getCardLast4 } from '../../utils/financeProtoFormat';
import { PayCardVisual } from './FinanceProtoPrimitives';

const PEEK_STEP = 44;

interface StackedCardSlotProps {
  card: FinanceAccount;
  stackDepth: number;
  totalVisible: number;
  isFront: boolean;
  isPrivacyHidden: boolean;
  reduceMotion: boolean;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  onBringFront: () => void;
  onInspectCard: () => void;
}

const StackedCardSlot: React.FC<StackedCardSlotProps> = ({
  card,
  stackDepth,
  totalVisible,
  isFront,
  isPrivacyHidden,
  reduceMotion,
  dragX,
  dragY,
  onBringFront,
  onInspectCard,
}) => {
  const depthY = useSharedValue(-stackDepth * PEEK_STEP);
  const depthScale = useSharedValue(1 - stackDepth * 0.045);

  useEffect(() => {
    const targetY = -stackDepth * PEEK_STEP;
    const targetScale = 1 - stackDepth * 0.045;
    if (reduceMotion) {
      depthY.value = targetY;
      depthScale.value = targetScale;
      return;
    }
    depthY.value = withSpring(targetY, springs.snappy);
    depthScale.value = withSpring(targetScale, springs.snappy);
  }, [stackDepth, reduceMotion, depthY, depthScale]);

  const animStyle = useAnimatedStyle(() => {
    const tx = isFront ? dragX.value : 0;
    const ty = depthY.value + (isFront ? dragY.value : 0);
    const rot = isFront ? (dragX.value * 0.03) : 0;
    return {
      zIndex: totalVisible - stackDepth + 1,
      opacity: stackDepth > 2 ? 0 : 1 - stackDepth * 0.06,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scale: depthScale.value },
        { rotate: `${rot}deg` },
      ],
    };
  });

  const handlePress = () => {
    if (isFront) onInspectCard();
    else onBringFront();
  };

  return (
    <Animated.View style={[isFront ? styles.frontSlot : styles.backSlot, animStyle]}>
      <PayCardVisual card={card} isPrivacyHidden={isPrivacyHidden} onPress={handlePress} />
    </Animated.View>
  );
};

export interface LiveCardsDeckProps {
  cards: FinanceAccount[];
  isPrivacyHidden: boolean;
  onSelectCard: (card: FinanceAccount) => void;
}

/**
 * LiveCardsDeck — pilha interativa estilo carteira:
 * arraste o cartão frontal ou toque no cartão atrás / nos seletores para trazê-lo para frente.
 */
export const LiveCardsDeck: React.FC<LiveCardsDeckProps> = ({
  cards,
  isPrivacyHidden,
  onSelectCard,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [frontIdx, setFrontIdx] = useState(0);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);

  const count = cards.length;
  const safeFront = count > 0 ? frontIdx % count : 0;

  const promoteNext = () => {
    if (count <= 1) return;
    hapticFeedback.selection();
    setFrontIdx((prev) => (prev + 1) % count);
  };

  const promoteIndex = (idx: number) => {
    if (idx === safeFront || count <= 1) return;
    hapticFeedback.selection();
    setFrontIdx(idx);
  };

  const panGesture = useMemo(() => {
    return Gesture.Pan()
      .activeOffsetX([-10, 10])
      .onUpdate((e) => {
        dragX.value = e.translationX;
        dragY.value = e.translationY * 0.25;
      })
      .onEnd((e) => {
        const swiped = Math.abs(e.translationX) > 64 || Math.abs(e.velocityX) > 420;
        if (swiped && count > 1) {
          scheduleOnRN(promoteNext);
        }
        dragX.value = withSpring(0, springs.snappy);
        dragY.value = withSpring(0, springs.snappy);
      });
  }, [count, dragX, dragY]);

  if (count === 0) return null;
  if (count === 1) {
    return (
      <PayCardVisual
        card={cards[0]}
        isPrivacyHidden={isPrivacyHidden}
        onPress={() => onSelectCard(cards[0])}
      />
    );
  }

  const ordered = cards.map((card, originalIndex) => {
    const depth = (originalIndex - safeFront + count) % count;
    return { card, originalIndex, depth };
  });

  const visibleBackCount = Math.min(2, count - 1);
  const topOffset = visibleBackCount * PEEK_STEP;

  return (
    <View style={styles.container}>
      <GestureDetector gesture={panGesture}>
        <View style={[styles.stackWrap, { paddingTop: topOffset }]}>
          {[...ordered]
            .sort((a, b) => b.depth - a.depth)
            .map(({ card, originalIndex, depth }) => (
              <StackedCardSlot
                key={card.id}
                card={card}
                stackDepth={depth}
                totalVisible={count}
                isFront={depth === 0}
                isPrivacyHidden={isPrivacyHidden}
                reduceMotion={reduceMotion}
                dragX={dragX}
                dragY={dragY}
                onBringFront={() => promoteIndex(originalIndex)}
                onInspectCard={() => onSelectCard(card)}
              />
            ))}
        </View>
      </GestureDetector>

      <View style={styles.switcherRow}>
        {cards.map((card, idx) => {
          const active = idx === safeFront;
          const theme = getCardVisualTheme(card.institution_name, card.name);
          const bill = Math.abs(card.balance || 0);
          return (
            <Pressable
              key={card.id}
              onPress={() => promoteIndex(idx)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Destacar cartão ${card.institution_name || card.name} final ${getCardLast4(card)}`}
              style={[
                styles.chipBtn,
                active
                  ? { backgroundColor: colors.ink, borderColor: 'transparent' }
                  : { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line },
              ]}
            >
              <View style={[styles.chipDot, { backgroundColor: theme.accentColor }]} />
              <Text style={[styles.chipLabel, { color: active ? colors.bg : colors.ink }]} numberOfLines={1}>
                {card.institution_name || theme.bankName}
              </Text>
              <Text style={[styles.chipMeta, tabularNumbers, { color: active ? colors.bg : colors.muted }]}>
                {fmtMoneyNum(bill, isPrivacyHidden)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.deckHint, { color: colors.muted }]}>
        Arraste ou toque no cartão de trás para alternar · toque no da frente para detalhes
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 10 },
  stackWrap: { position: 'relative' },
  frontSlot: { position: 'relative', width: '100%' },
  backSlot: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  switcherRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  chipMeta: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500', opacity: 0.85 },
  deckHint: { fontFamily: 'Inter_500Medium', fontSize: 12, textAlign: 'center' },
});
