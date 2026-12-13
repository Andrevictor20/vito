import React from 'react';
import { StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, FadeInDown } from 'react-native-reanimated';
import { CHAT_CARD_ANIMATION } from '../../utils/chatCardAnimation';

export interface SmoothCardEntranceProps {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  offsetY?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Entrada suave acelerada na UI thread (Reanimated 4) sem setTimeout ou flash.
 */
export const SmoothCardEntrance: React.FC<SmoothCardEntranceProps> = ({
  children,
  delay = 0,
  duration = Math.min(CHAT_CARD_ANIMATION.duration, 280),
  style,
}) => {
  const [x1, y1, x2, y2] = CHAT_CARD_ANIMATION.bezier;
  return (
    <Animated.View
      entering={FadeInDown.delay(delay)
        .duration(duration)
        .easing(Easing.bezier(x1, y1, x2, y2))}
      style={[styles.container, style]}
    >
      {children}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
});
