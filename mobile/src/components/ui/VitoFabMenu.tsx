import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { ProtoUiIcon, type ProtoUiIconName } from '../../icons/ProtoUiIcons';
import { hapticFeedback, motionTiming, springs } from '../../theme/motion';
import { useReduceMotion } from '../../theme/useReduceMotion';

export interface VitoFabAction {
  key: string;
  label: string;
  subtitle?: string;
  icon?: ProtoUiIconName;
  tileColor?: string;
  tileBg?: string;
  onPress: () => void;
}

export interface VitoFabMenuProps {
  actions: ReadonlyArray<VitoFabAction>;
  fabLabel?: string;
  openLabel?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * VitoFabMenu — FAB M3 Expressive DS v6 (`+` morfa em `×` a 135° com ações em cascata curta).
 */
export const VitoFabMenu: React.FC<VitoFabMenuProps> = ({
  actions,
  fabLabel,
  openLabel = 'Fechar',
  style,
  accessibilityLabel = 'Abrir ações rápidas',
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [open, setOpen] = useState(false);
  const progress = useSharedValue(0);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    hapticFeedback.light();
    progress.value = reduceMotion
      ? next ? 1 : 0
      : withSpring(next ? 1 : 0, springs.snappy);
  };

  const handleAction = (fn: () => void) => {
    setOpen(false);
    progress.value = reduceMotion ? 0 : withTiming(0, { duration: 140 });
    hapticFeedback.selection();
    fn();
  };

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.value * 135}deg` }],
  }));

  return (
    <View style={[styles.wrap, style]} pointerEvents="box-none">
      {open ? (
        <View style={styles.menu}>
          {actions.map((action, idx) => (
            <FabActionPill
              key={action.key}
              action={action}
              index={idx}
              total={actions.length}
              reduceMotion={reduceMotion}
              onPress={() => handleAction(action.onPress)}
            />
          ))}
        </View>
      ) : null}

      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={open ? 'Fechar ações rápidas' : accessibilityLabel}
        style={({ pressed }) => [
          fabLabel ? styles.fabExtended : styles.fab,
          open && fabLabel ? { borderRadius: 999 } : null,
          { backgroundColor: colors.primary, transform: [{ scale: pressed ? 0.95 : 1 }] },
        ]}
      >
        <Animated.Text style={[styles.plus, { color: colors.onPrimary }, iconStyle]}>+</Animated.Text>
        {fabLabel ? (
          <Text style={[styles.fabLabelText, { color: colors.onPrimary }]}>
            {open ? openLabel : fabLabel}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
};

interface FabActionPillProps {
  action: VitoFabAction;
  index: number;
  total: number;
  reduceMotion: boolean;
  onPress: () => void;
}

const FabActionPill: React.FC<FabActionPillProps> = ({ action, index, total, reduceMotion, onPress }) => {
  const { colors } = useTheme();
  const enter = useSharedValue(reduceMotion ? 1 : 0);

  React.useEffect(() => {
    if (reduceMotion) return;
    const delay = Math.min((total - 1 - index) * motionTiming.staggerMs, motionTiming.staggerCapMs);
    enter.value = withDelay(delay, withSpring(1, springs.pop));
  }, [enter, index, total, reduceMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: enter.value,
    transform: [{ translateY: (1 - enter.value) * 12 }, { scale: 0.94 + enter.value * 0.06 }],
  }));

  return (
    <Animated.View style={animStyle}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.pill,
          Boolean(action.subtitle || action.icon) && styles.pillRich,
          {
            backgroundColor: colors.surfaceContainerHigh,
            borderColor: colors.line,
            opacity: pressed ? 0.86 : 1,
          },
        ]}
      >
        {action.icon ? (
          <View style={[styles.pillTile, { backgroundColor: action.tileBg ?? colors.surfaceContainerHighest }]}>
            <ProtoUiIcon name={action.icon} size={17} color={action.tileColor ?? colors.ink} />
          </View>
        ) : null}
        <View style={styles.pillTexts}>
          <Text style={[styles.pillText, { color: colors.ink }]}>{action.label}</Text>
          {action.subtitle ? (
            <Text style={[styles.pillSubText, { color: colors.muted }]} numberOfLines={1}>
              {action.subtitle}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'flex-end',
    gap: 10,
  },
  menu: {
    alignItems: 'flex-end',
    gap: 8,
  },
  pill: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  pillRich: {
    minHeight: 52,
    paddingLeft: 10,
    paddingRight: 16,
    paddingVertical: 7,
  },
  pillTile: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillTexts: {
    justifyContent: 'center',
  },
  pillText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 14,
    fontWeight: '600',
  },
  pillSubText: {
    fontFamily: 'Inter_400Regular', fontSize: 12,
    marginTop: 1,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
  },
  fabExtended: {
    minHeight: 54,
    paddingHorizontal: 20,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
  },
  fabLabelText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    fontWeight: '600',
  },
  plus: {
    fontFamily: 'Inter_400Regular', fontSize: 28,
    lineHeight: 30,
    fontWeight: '400',
  },
});
